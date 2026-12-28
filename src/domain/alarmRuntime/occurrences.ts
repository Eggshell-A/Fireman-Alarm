import {specialAlarmBeforeStart} from '../alarms';
import type {AlarmConfig,DateKey,FinalScheduleResolution,WorkAlarm} from '../types';
import {addDays,atHongKong} from '../clock';
import type {EffectiveAlarmOccurrence,AlarmWorkType,RuntimeRecord} from './types';

function workAlarms(work:WorkAlarm|undefined,normal:AlarmConfig[]):{alarm:AlarmConfig;day:'same-day'|'next-day'}[]{
 if(!work||work.mode==='unconfigured')return [];
 const day=work.day??'same-day';
 return (work.mode==='custom'?[work.config]:normal.filter(a=>work.alarmIds.includes(a.id))).map(alarm=>({alarm,day}));
}
/** One selector for every runtime consumer; eligibility comes from FinalScheduleResolution. */
export function getEffectiveAlarmOccurrences(days:FinalScheduleResolution[],normal:AlarmConfig[],globallyPaused=false):EffectiveAlarmOccurrence[]{
 if(globallyPaused)return [];
 const out:EffectiveAlarmOccurrence[]=[];
 for(const r of days){
  if(r.alarmSuppressed)continue;
  for(const work of r.effectiveWorkItems){
   const op=r.appliedOverrides.find(o=>o.id===work.sourceOperationId);
   const early=r.appliedOverrides.find(v=>v.type==='vacation'&&v.period==='early'&&v.workItemId===(work.vacationTargetId??work.id));
   const evening=early?.type==='vacation'&&work.date===r.date&&work.startTime==='21:00'?early:undefined;
   if(op?.type==='special-duty'&&!evening&&(op.date!==r.date&&op.endDate||work.vacationTargetId&&(work.date!==op.date||work.startTime!==(op.startTime??'09:00'))))continue;
   const reason:AlarmWorkType=work.kind==='specialDuty'?'Special Duty':work.kind==='dsoa'?'DSOA':r.appliedOverrides.some(o=>o.type==='change-duty'&&o.targetDate===r.date)?'CD':r.appliedOverrides.some(o=>o.type==='rota-swap'&&o.originalRotaOffDate===r.date)?'CR':'Normal Duty';
   if(work.kind==='normalDuty'&&work.vacationTargetId&&!evening&&(work.date!==r.date||work.startTime!=='09:00'))continue;
   const selected=evening?(evening.eveningAlarm?.enabled?[{alarm:evening.eveningAlarm,day:'same-day' as const}]:[]):work.kind==='normalDuty'?normal.filter(a=>a.enabled).map(alarm=>({alarm,day:'same-day' as const})):workAlarms(op?.type==='special-duty'?op.alarm:op?.type==='dsoa'?op.alarm:undefined,normal);
   for(const {alarm,day} of selected){
    if(!evening&&op?.type==='special-duty'&&!specialAlarmBeforeStart(op,alarm.time))continue;
    const triggerDate=day==='next-day'?addDays(r.date,1):r.date;
    const triggerDateTime=atHongKong(triggerDate,alarm.time);
    out.push({occurrenceId:`${work.id}|${alarm.id}|${triggerDateTime}`,sourceAlarmId:alarm.id,workItemId:work.id,scheduleDate:r.date,triggerDate,triggerDateTime,alarmLabel:alarm.name,alarmType:work.kind==='normalDuty'?'normal':work.kind==='specialDuty'?'special':'dsoa',workType:reason,workStartTime:work.startTime,workEndTime:work.endTime,workEndNextDay:work.endNextDay,sound:alarm.ringtone,vibration:alarm.vibration,verificationStatus:r.verificationStatus??'verified',snoozeMinutes:5,maxSnoozes:1,sourceOperationId:work.sourceOperationId});
   }
  }
 }
 return out.sort((a,b)=>a.triggerDateTime-b.triggerDateTime||a.occurrenceId.localeCompare(b.occurrenceId));
}
export function nextEffectiveAlarm(occurrences:EffectiveAlarmOccurrence[],records:RuntimeRecord[],now:number){
 const byId=new Map(records.map(r=>[r.id,r]));
 return occurrences.map(o=>({occurrence:o,at:byId.get(o.occurrenceId)?.status==='snoozed'?byId.get(o.occurrenceId)!.snoozeDueAt!:o.triggerDateTime})).filter(x=>x.at>=now&&!['stopped','missed','ringing'].includes(byId.get(x.occurrence.occurrenceId)?.status??'')).sort((a,b)=>a.at-b.at)[0];
}
export function scheduleDateForAlarm(date:DateKey,day:'same-day'|'next-day'){return day==='next-day'?addDays(date,1):date;}
