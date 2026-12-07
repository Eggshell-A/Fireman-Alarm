import {dueDecision} from '../alarmRuntime/lifecycle';
import type {AlarmLogEntry} from '../alarmRuntime/types';
import type {NativePlannedAlarm} from './plan';
export function nativeDeliveryGaps(previous:NativePlannedAlarm[],currentlyEligible:Set<string>,logs:AlarmLogEntry[],stillScheduled:Set<string>,now:number){
 const evidence=new Set(logs.map(x=>x.id));const catchUp:NativePlannedAlarm[]=[],missed:NativePlannedAlarm[]=[];
 for(const alarm of previous){if(alarm.test||alarm.catchUp||!currentlyEligible.has(alarm.occurrenceId)||evidence.has(alarm.occurrenceId)||stillScheduled.has(alarm.nativeId)||alarm.triggerInstant>now||alarm.triggerInstant<now-2*86400000)continue;
  if(dueDecision(alarm.triggerInstant,now)==='ring')catchUp.push(alarm);else missed.push(alarm);
 }
 return {catchUp,missed};
}
