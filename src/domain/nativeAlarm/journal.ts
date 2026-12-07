import type {AlarmLogEntry,EffectiveAlarmOccurrence} from '../alarmRuntime/types';
import type {NativePlatform} from './health';
export type NativeEventKind='triggered'|'snoozed'|'stopped'|'missed'|'authorization'|'scheduling-error';
export interface NativeAlarmEvent {eventId:string;occurrenceId:string;kind:NativeEventKind;at:number;platform:NativePlatform;test?:boolean;detail?:string;occurrenceSnapshot?:EffectiveAlarmOccurrence}
export function mergeNativeJournal(existing:AlarmLogEntry[],events:NativeAlarmEvent[],occurrences:EffectiveAlarmOccurrence[]):AlarmLogEntry[]{
 const byId=new Map(existing.map(x=>[x.id,x]));const source=new Map(occurrences.map(x=>[x.occurrenceId,x]));
 for(const event of [...events].sort((a,b)=>a.at-b.at||a.eventId.localeCompare(b.eventId))){
  if(event.test||event.kind==='authorization'||event.kind==='scheduling-error')continue;
  const old=byId.get(event.occurrenceId),occurrence=old?.occurrence??event.occurrenceSnapshot??source.get(event.occurrenceId);if(!occurrence)continue;
  const runtimeSource=old?.runtimeSource??(event.platform==='ios'?'native-ios':'native-android');
  const entry:AlarmLogEntry={id:event.occurrenceId,occurrence,scheduledTrigger:occurrence.triggerDateTime,actualTriggerAt:old?.actualTriggerAt,snoozeDueAt:old?.snoozeDueAt,stoppedAt:old?.stoppedAt,snoozed:old?.snoozed??false,missed:old?.missed??false,status:old?.status??'ringing',updatedAt:Math.max(old?.updatedAt??0,event.at),runtimeSource};
  if(event.kind==='triggered'&&entry.actualTriggerAt===undefined)entry.actualTriggerAt=event.at;
  if(event.kind==='snoozed'){entry.snoozed=true;entry.status='snoozed';entry.snoozeDueAt=event.at+300000;}
  if(event.kind==='stopped'){entry.status='stopped';entry.stoppedAt=event.at;}
  if(event.kind==='missed'&&!entry.actualTriggerAt){entry.status='missed';entry.missed=true;}
  byId.set(event.occurrenceId,entry);
 }
 return [...byId.values()].sort((a,b)=>b.scheduledTrigger-a.scheduledTrigger);
}
