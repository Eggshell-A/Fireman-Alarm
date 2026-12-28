import {getEffectiveAlarmOccurrences} from '../../domain/alarmRuntime/occurrences';
import {addDays,DAY_MS} from '../../domain/clock';
import {hongKongToday} from '../../domain/schedule/calendarView';
import type {FinalScheduleResolver} from '../../domain/schedule/finalSchedule';
import type {OperationSnapshot} from '../../domain/schedule/modification';

export const webPushDays=28;
const deliveryGrace=10*60_000;
export interface WebPushJob {id:string;at:number;date:string;retainOnly?:true}

export function buildWebPushSchedule(resolver:FinalScheduleResolver,snapshot:Pick<OperationSnapshot,'profile'|'overrides'|'alarms'>,now=Date.now()){
 const today=hongKongToday(new Date(now));
 // Just after midnight, a next-day alarm still in grace can belong to two days ago.
 const days=Array.from({length:webPushDays+3},(_,index)=>
  resolver.resolve(addDays(today,index-2),snapshot.profile,snapshot.overrides));
 const occurrences=getEffectiveAlarmOccurrences(days,snapshot.alarms,snapshot.profile.globalAlarmState?.globallyPaused===true);
 const jobs=new Map<string,WebPushJob>();
 for(const alarm of occurrences){
  const at=alarm.triggerDateTime;
  if(at<=now-deliveryGrace||at>=now+webPushDays*DAY_MS)continue;
  const date=alarm.scheduleDate;
  const id=`duty-${date}-${at}`;
  // A refresh may retain work already queued but must never create a past alarm.
  jobs.set(id,at<=now?{id,at,date,retainOnly:true}:{id,at,date});
 }
 return [...jobs.values()];
}
