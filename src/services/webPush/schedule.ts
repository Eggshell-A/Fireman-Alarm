import {getEffectiveAlarmOccurrences} from '../../domain/alarmRuntime/occurrences';
import {addDays,DAY_MS} from '../../domain/clock';
import {hongKongToday} from '../../domain/schedule/calendarView';
import type {FinalScheduleResolver} from '../../domain/schedule/finalSchedule';
import type {OperationSnapshot} from '../../domain/schedule/modification';

export const webPushDays=28;
export interface WebPushJob {id:string;at:number;date:string}

export function buildWebPushSchedule(resolver:FinalScheduleResolver,snapshot:Pick<OperationSnapshot,'profile'|'overrides'|'alarms'>,now=Date.now()){
 const today=hongKongToday(new Date(now));
 const days=Array.from({length:webPushDays+2},(_,index)=>
  resolver.resolve(addDays(today,index-1),snapshot.profile,snapshot.overrides));
 const occurrences=getEffectiveAlarmOccurrences(days,snapshot.alarms,snapshot.profile.globalAlarmState?.globallyPaused===true);
 const jobs=new Map<string,WebPushJob>();
 for(const alarm of occurrences){
  const at=alarm.triggerDateTime;
  if(at<=now||at>=now+webPushDays*DAY_MS)continue;
  const date=alarm.scheduleDate;
  const id=`duty-${date}-${at}`;
  jobs.set(id,{id,at,date});
 }
 return [...jobs.values()];
}
