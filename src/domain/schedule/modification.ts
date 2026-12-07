import type {AlarmConfig,DateKey,DomainConflict,FinalScheduleResolution,HistoryEntry,ManualOverride,UserProfile} from '../types';
import {validateAlarm} from '../alarms';
import {affectedDates,isActive} from './finalSchedule';
import {dailyClaimMinutes,timeOffPurpose,timeOffWarnings,timelineWarnings,workInterval,type WorkWarning} from './work';
import {addDays} from '../clock';
import type {FinalScheduleResolver} from './finalSchedule';
import type {WorkItem} from '../types';
export interface OperationSnapshot {profile:UserProfile;overrides:ManualOverride[];history:HistoryEntry[];alarms:AlarmConfig[]}
export function snapshotToken(s:OperationSnapshot){return JSON.stringify([s.profile,s.overrides,s.history,s.alarms]);}
export interface ModificationPlan {ok:true;globallyPaused:boolean;operation:ManualOverride;replaceIds:string[];token:string;alarms:AlarmConfig[];removed:ManualOverride[];invalidated:ManualOverride[];warnings:WorkWarning[];workContext?:{previous?:WorkItem;next?:WorkItem;gapBeforeMinutes?:number;gapAfterMinutes?:number};rows:{date:DateKey;before:FinalScheduleResolution;after:FinalScheduleResolution}[];dutyDelta:number}
export type PlanResult=ModificationPlan|{ok:false;conflicts:DomainConflict[]};
export function planModification(resolver:FinalScheduleResolver,s:OperationSnapshot,input:ManualOverride,replaceIds:string[]=[]):PlanResult{
 const operation={...input,status:'active' as const};
 const conflict=(reason:string,current:ManualOverride|null=null):PlanResult=>({ok:false,conflicts:[{dates:affectedDates(operation),oldModification:operation,currentModification:current,reason,options:['keep-current','choose-other-date']}]});
 const unique=[...new Set(replaceIds)];
 const collisions=resolver.conflicts(operation,s.profile,s.overrides).flatMap(c=>c.currentModification?[c.currentModification.id]:[]);
 const editsTimeOff=(id:string)=>operation.type==='time-off'&&unique.length===1&&s.overrides.some(o=>
  o.id===id&&isActive(o)&&o.type==='time-off'&&o.date===operation.date&&o.parentWorkItemId===operation.parentWorkItemId);
 const editsVacation=(id:string)=>operation.type==='vacation'&&unique.length===1&&s.overrides.some(o=>
  o.id===id&&isActive(o)&&o.type==='vacation'&&o.date===operation.date);
 if(unique.some(id=>!collisions.includes(id)&&!editsTimeOff(id)&&!editsVacation(id)))return conflict('取代目標已變更或並非此操作的衝突；請重新預覽');
 const removed=s.overrides.filter(o=>unique.includes(o.id)&&isActive(o));
 const remaining=s.overrides.filter(o=>!unique.includes(o.id));
 const preliminary=resolver.conflicts(operation,s.profile,remaining);
 const hard=preliminary.filter(c=>!(operation.type==='rota-swap'||operation.type==='change-duty')||c.currentModification?.type!=='dsoa');
 const conflicts=hard;
 if(conflicts.length)return {ok:false,conflicts};
 try{
  if(operation.type==='rota-swap'&&operation.counterpartyRota&&!/^[1-9][A-D]?$/.test(operation.counterpartyRota))return conflict('對方 Rota 格式須為 1–9 或數字加 A–D');
  if(operation.type==='special-duty'){
   if(operation.alarm.mode==='unconfigured'&&!operation.endDate)return conflict('Special Duty 必須明確設定當日鬧鐘');
   if(operation.alarm.mode==='custom'){validateAlarm(operation.alarm.config);if(!operation.alarm.config.enabled)return conflict('Special Duty 自訂鬧鐘須啟用');}
   else if(operation.alarm.mode==='existing-alarm'){if(operation.alarm.alarmIds.length!==1)return conflict('請選擇一個現有上班鬧鐘');const alarmId=operation.alarm.alarmIds[0];const alarm=s.alarms.find(a=>a.id===alarmId);if(!alarm)return conflict('所選鬧鐘已不存在，請重新選擇');validateAlarm(alarm);}
   if(operation.endDate&&operation.alarm.mode!=='unconfigured'){const selection=operation.alarm;const alarm=selection.mode==='custom'?selection.config:s.alarms.find(a=>a.id===selection.alarmIds[0]);if(alarm&&alarm.time>=(operation.startTime??'09:00'))return conflict('鬧鐘必須早於活動開始時間');}
  }
  if(operation.type==='dsoa'&&operation.alarm){if(operation.alarm.mode==='custom')validateAlarm(operation.alarm.config);else if(operation.alarm.mode==='existing-alarm'&&operation.alarm.alarmIds.some(id=>!s.alarms.some(a=>a.id===id)))return conflict('DSOA 引用的鬧鐘不存在');}
  if(operation.type==='vacation'&&operation.eveningAlarm){
   validateAlarm(operation.eveningAlarm);
   if(operation.period!=='early'||operation.eveningAlarm.time<'09:00'||operation.eveningAlarm.time>'21:00')
    return conflict('晚更鬧鐘須在早半 Vacation 當日 09:00 至 21:00 之間');
  }
  if(operation.type==='alarm-off'&&!resolver.resolve(operation.date,s.profile,remaining).effectiveWorkItems.length)return conflict('Alarm Off 只適用於有實際工作的日期');
  const invalidated:ManualOverride[]=[];
  const prior=[...remaining,operation];
  for(const other of remaining.filter(isActive)){
   if(other.type==='vacation'&&resolver.conflicts(other,s.profile,prior.filter(o=>o.id!==other.id),false).some(c=>!c.currentModification))invalidated.push(other);
  }
  const changedShiftDates=[...affectedDates(operation),...removed.flatMap(affectedDates)];
  for(const other of remaining.filter(isActive)){
   if(other.type!=='dsoa'||(operation.type!=='change-duty'&&operation.type!=='rota-swap')||!changedShiftDates.includes(other.date))continue;
   const retainsLegacyXr=operation.type==='rota-swap'&&other.date===operation.originalRotaOffDate&&
    removed.some(old=>old.type==='rota-swap'&&old.originalRotaOffDate===other.date);
   if(!retainsLegacyXr&&resolver.conflicts(other,s.profile,prior.filter(o=>o.id!==other.id)).length)invalidated.push(other);
  }
  for(const other of remaining.filter((o):o is Extract<ManualOverride,{type:'time-off'}>=>isActive(o)&&o.type==='time-off')){
   if(invalidated.some(o=>o.id===other.parentWorkItemId)){invalidated.push(other);continue;}
   const active=prior.filter(o=>!invalidated.some(x=>x.id===o.id)&&o.type!=='time-off');
   const parent=resolver.resolve(other.date,s.profile,active).effectiveWorkItems.find(w=>w.id===other.parentWorkItemId);
   if(!parent){invalidated.push(other);continue;}
   try{timeOffWarnings(other,[],[parent]);}catch{invalidated.push(other);}
  }
  const next=[...remaining.filter(o=>!invalidated.some(x=>x.id===o.id)),operation];
  for(const other of remaining.filter(o=>isActive(o)&&!invalidated.some(x=>x.id===o.id))){
   const problems=resolver.conflicts(other,s.profile,next.filter(o=>o.id!==other.id),false);if(problems.length)return {ok:false,conflicts:problems};
  }
  const dates=[...new Set([...affectedDates(operation),...removed.flatMap(affectedDates),...invalidated.flatMap(affectedDates)])].sort();
  const rows=dates.map(date=>({date,before:resolver.resolve(date,s.profile,s.overrides),after:resolver.resolve(date,s.profile,next)}));
  const warnings:WorkWarning[]=[];
  let workContext:ModificationPlan['workContext'];
  if(operation.type==='time-off'){
   const resolution=rows.find(r=>r.date===operation.date)?.after;
   const parent=resolution?.effectiveWorkItems??[];
   operation.creditedMinutes=undefined;
   if(operation.dailyRange){
    const work=parent.find(w=>w.id===operation.parentWorkItemId);
    const activity=resolution?.appliedOverrides.find(o=>o.id===work?.sourceOperationId);
    if(timeOffPurpose(operation)!=='earn'||activity?.type!=='special-duty'||activity.pattern!=='daily')return conflict('跨日按班次申領只適用於每日固定時段的 Special Duty');
    const minutes=dailyClaimMinutes(operation,activity);
    if(minutes===0)return conflict('所選範圍內沒有此活動的當值時數');
    operation.creditedMinutes=minutes;
   }
   warnings.push(...timeOffWarnings(operation,next.filter(o=>o.id!==operation.id),parent));
  }
  if(['change-duty','rota-swap','special-duty','dsoa'].includes(operation.type)){
   const around=[...new Set(dates.flatMap(d=>[addDays(d,-2),addDays(d,-1),d,addDays(d,1),addDays(d,2)]))].sort();
   const items=around.flatMap(d=>resolver.resolve(d,s.profile,next).effectiveWorkItems);
   warnings.push(...timelineWarnings(items).filter(w=>w.workIds.some(id=>rows.some(r=>r.after.effectiveWorkItems.some(x=>x.id===id)))));
   if(operation.type==='dsoa'||operation.type==='special-duty'){const item=items.find(w=>w.id===operation.id);if(item){const ordered=items.filter(w=>w.id!==item.id).sort((a,b)=>workInterval(a).start-workInterval(b).start);const p=ordered.filter(w=>workInterval(w).start<=workInterval(item).start).at(-1),n=ordered.find(w=>workInterval(w).start>workInterval(item).start);workContext={previous:p,next:n,gapBeforeMinutes:p?Math.round((workInterval(item).start-workInterval(p).end)/60000):undefined,gapAfterMinutes:n?Math.round((workInterval(n).start-workInterval(item).end)/60000):undefined};}}
  }
  return {ok:true,globallyPaused:s.profile.globalAlarmState?.globallyPaused===true,operation,replaceIds:unique,removed,invalidated,warnings,workContext,rows,token:snapshotToken(s),alarms:s.alarms,dutyDelta:rows.reduce((n,r)=>n+Number(r.after.finalDutyState==='Duty')-Number(r.before.finalDutyState==='Duty'),0)};
 }catch(e){return conflict((e as Error).message);}
}
