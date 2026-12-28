import type {EffectiveAlarmOccurrence} from '../alarmRuntime/types';
import type {DateKey} from '../types';

export interface NativePlannedAlarm {
 occurrenceId:string;nativeId:string;sourceAlarmId:string;workItemId:string;scheduleDate:DateKey;
 triggerInstant:number;hongKongDateTime:string;label:string;workType:EffectiveAlarmOccurrence['workType'];
 soundKey:string;vibration:boolean;snoozeMinutes:5;maxSnoozes:1;verificationStatus:EffectiveAlarmOccurrence['verificationStatus'];
 display:{workStartTime:string;workEndTime:string;workEndNextDay:boolean};occurrenceVersion:string;metadataVersion:string;occurrenceSnapshot:EffectiveAlarmOccurrence;test?:boolean;catchUp?:boolean;
}
/** Native readback retains the first delivery's ID and trigger, even after a snooze. */
export interface NativeScheduledAlarm extends NativePlannedAlarm {
 snoozedOnce?:boolean;secondDueAt?:number;secondNativeId?:string;
}
export interface NativeAlarmPlan {generatedAt:number;coverageThrough:DateKey;alarms:NativePlannedAlarm[]}
export interface NativePlanRecord {id:'desired';plan:NativeAlarmPlan;syncedAt:number}

function hash(input:string,seed:number){let h=seed>>>0;for(const byte of new TextEncoder().encode(input)){h^=byte;h=Math.imul(h,16777619);}return(h>>>0).toString(16).padStart(8,'0');}
/** Stable UUID-shaped ID for AlarmKit/PendingIntent mapping. No random identity on resync. */
export function nativeAlarmId(occurrenceId:string){const a=[0x811c9dc5,0x9e3779b9,0x85ebca6b,0xc2b2ae35].map(seed=>hash(occurrenceId,seed)).join('');return `${a.slice(0,8)}-${a.slice(8,12)}-5${a.slice(13,16)}-a${a.slice(17,20)}-${a.slice(20,32)}`;}
function hkParts(instant:number){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant);const p=(key:string)=>parts.find(x=>x.type===key)!.value;return {date:`${p('year')}-${p('month')}-${p('day')}` as DateKey,time:`${p('hour')}:${p('minute')}`};}
function hkDateTime(instant:number){const {date,time}=hkParts(instant);return `${date}T${time}:00+08:00`;}
export function toNativePlannedAlarm(o:EffectiveAlarmOccurrence):NativePlannedAlarm{
 const execution=[o.triggerDateTime,o.sound.id,o.vibration,o.snoozeMinutes,o.maxSnoozes,o.alarmLabel,o.workType,o.workStartTime,o.workEndTime,o.workEndNextDay].join('|');
 const metadata=[o.verificationStatus].join('|');
 return {occurrenceId:o.occurrenceId,nativeId:nativeAlarmId(o.occurrenceId),sourceAlarmId:o.sourceAlarmId,workItemId:o.workItemId,scheduleDate:o.scheduleDate,triggerInstant:o.triggerDateTime,hongKongDateTime:hkDateTime(o.triggerDateTime),label:o.alarmLabel,workType:o.workType,soundKey:o.sound.id,vibration:o.vibration,snoozeMinutes:5,maxSnoozes:1,verificationStatus:o.verificationStatus,display:{workStartTime:o.workStartTime,workEndTime:o.workEndTime,workEndNextDay:o.workEndNextDay},occurrenceVersion:hash(execution,0x811c9dc5),metadataVersion:hash(metadata,0x9e3779b9),occurrenceSnapshot:o,test:o.test};
}
/** Bounded rolling horizon; 32 leaves room under older iOS notification capacity. */
export function buildNativeAlarmPlan(occurrences:EffectiveAlarmOccurrence[],now:number,{days=14,maxCount=32}:{days?:number;maxCount?:number}={}):NativeAlarmPlan{
 const end=now+days*86400000;const alarms=occurrences.filter(o=>o.triggerDateTime>now&&o.triggerDateTime<=end).sort((a,b)=>a.triggerDateTime-b.triggerDateTime||a.occurrenceId.localeCompare(b.occurrenceId)).slice(0,maxCount).map(toNativePlannedAlarm);
 const through=hkParts(end).date;
 return {generatedAt:now,coverageThrough:alarms.length===maxCount?alarms.at(-1)!.scheduleDate:through,alarms};
}
export interface NativePlanDiff {add:NativePlannedAlarm[];update:NativePlannedAlarm[];metadata:NativePlannedAlarm[];cancel:string[]}
export function diffNativePlan(desired:NativePlannedAlarm[],actual:NativePlannedAlarm[]):NativePlanDiff{
 const current=new Map(actual.map(a=>[a.nativeId,a]));const wanted=new Set(desired.map(a=>a.nativeId));const diff:NativePlanDiff={add:[],update:[],metadata:[],cancel:[]};
 for(const alarm of desired){const old=current.get(alarm.nativeId);if(!old)diff.add.push(alarm);else if(old.occurrenceVersion!==alarm.occurrenceVersion)diff.update.push(alarm);else if(old.metadataVersion!==alarm.metadataVersion)diff.metadata.push(alarm);}
 for(const old of actual)if(!wanted.has(old.nativeId))diff.cancel.push(old.nativeId);return diff;
}

/** Keep a snooze owned by the device. Never add its past first delivery to the rolling plan. */
export function reconcileNativePlan(plan:NativeAlarmPlan,actual:NativeScheduledAlarm[],eligible:Set<string>){
 const scheduled:NativeScheduledAlarm[]=[];
 const managed:NativeScheduledAlarm[]=[];
 const snoozeTimes:number[]=[];
 for(const alarm of actual){
  if(alarm.test)continue;
  if(alarm.snoozedOnce&&alarm.secondDueAt!==undefined&&alarm.secondDueAt>plan.generatedAt){
   scheduled.push(alarm);
   if(eligible.has(alarm.occurrenceId))snoozeTimes.push(alarm.secondDueAt);
   else managed.push(alarm); // Cancel the original ID. The bridge removes both deliveries.
  }else if(!alarm.catchUp&&alarm.triggerInstant>plan.generatedAt){
   scheduled.push(alarm);
   managed.push(alarm);
  }
 }
 return {scheduled,snoozeTimes,diff:diffNativePlan(plan.alarms,managed)};
}
