import {transferWorkReferences} from './workReferences';
import type {AlarmConfig,DateKey,DomainConflict,FinalScheduleResolution,HistoryEntry,ManualOverride,UserProfile} from '../types';
import {validateAlarm,specialAlarmBeforeStart} from '../alarms';
import {affectedDates,isActive} from './finalSchedule';
import {dailyClaimMinutes,formatDuration,timeOffWarnings,timelineWarnings,workInterval,type WorkWarning} from './work';
import {addDays} from '../clock';
import type {FinalScheduleResolver} from './finalSchedule';
import type {TimeOff,WorkItem} from '../types';
export interface OperationSnapshot {profile:UserProfile;overrides:ManualOverride[];history:HistoryEntry[];alarms:AlarmConfig[]}
export function snapshotToken(s:OperationSnapshot){return JSON.stringify([s.profile,s.overrides,s.history,s.alarms]);}
export interface ModificationPlan {ok:true;globallyPaused:boolean;operation:ManualOverride;replaceIds:string[];token:string;alarms:AlarmConfig[];removed:ManualOverride[];invalidated:ManualOverride[];adjustedClaims:TimeOff[];warnings:WorkWarning[];workContext?:{previous?:WorkItem;next?:WorkItem;gapBeforeMinutes?:number;gapAfterMinutes?:number};rows:{date:DateKey;before:FinalScheduleResolution;after:FinalScheduleResolution}[];dutyDelta:number}
export type PlanResult=ModificationPlan|{ok:false;conflicts:DomainConflict[]};
export function dailyClaimChanges(resolver:FinalScheduleResolver,s:OperationSnapshot,next:ManualOverride[]){
 const adjustedClaims:TimeOff[]=[],warnings:WorkWarning[]=[];
 for(const claim of s.overrides){
  if(claim.type!=='time-off'||!claim.dailyRange||!isActive(claim)||!next.some(o=>o.id===claim.id&&isActive(o)))continue;
  const before=dailyClaimMinutes(claim,resolver,s.profile,s.overrides);
  const current=next.find(o=>o.id===claim.id);
  if(current?.type!=='time-off')continue;
  const after=dailyClaimMinutes(current,resolver,s.profile,next);
  if(before===after)continue;
  warnings.push({type:'daily-credit',message:`${claim.date} Claim Time-off 由 ${formatDuration(before)} 改為 ${formatDuration(after)}`,workIds:[claim.parentWorkItemId]});
  // Never rewrite an already discrepant historical entry as a side effect of another edit.
  if(claim.creditedMinutes===before)adjustedClaims.push({...current,creditedMinutes:after});
 }
 return {adjustedClaims,warnings};
}
export function planModification(resolver:FinalScheduleResolver,s:OperationSnapshot,input:ManualOverride,replaceIds:string[]=[],{preserveExistingAlarm=false}={}):PlanResult{
 const operation={...input,status:'active' as const};
 const conflict=(reason:string,current:ManualOverride|null=null):PlanResult=>({ok:false,conflicts:[{dates:affectedDates(operation),oldModification:operation,currentModification:current,reason,options:['keep-current','choose-other-date']}]});
 const unique=[...new Set(replaceIds)];
 const collisions=resolver.conflicts(operation,s.profile,s.overrides).flatMap(c=>c.currentModification?[c.currentModification.id]:[]);
 const editsTimeOff=(id:string)=>operation.type==='time-off'&&unique.length===1&&s.overrides.some(o=>
  o.id===id&&isActive(o)&&o.type==='time-off'&&o.date===operation.date&&o.parentWorkItemId===operation.parentWorkItemId);
 const editsVacation=(id:string)=>operation.type==='vacation'&&unique.length===1&&s.overrides.some(o=>
  o.id===id&&isActive(o)&&o.type==='vacation'&&o.date===operation.date&&o.workItemId===operation.workItemId);
 if(unique.some(id=>!collisions.includes(id)&&!editsTimeOff(id)&&!editsVacation(id)))return conflict('取代目標已變更或並非此操作的衝突；請重新預覽');
 const removed=s.overrides.filter(o=>unique.includes(o.id)&&isActive(o));
 const retainedOps=s.overrides.filter(o=>!unique.includes(o.id));
 const remaining=transferWorkReferences(retainedOps,removed.length===1?removed[0]:undefined,operation);
 const preliminary=resolver.conflicts(operation,s.profile,remaining);
 const hard=preliminary.filter(c=>!(operation.type==='rota-swap'||operation.type==='change-duty')||c.currentModification?.type!=='dsoa');
 const conflicts=hard;
 if(conflicts.length)return {ok:false,conflicts};
 try{
  if(operation.type==='rota-swap'&&operation.counterpartyRota&&!/^[1-9][A-D]?$/.test(operation.counterpartyRota))return conflict('對方 Rota 格式須為 1–9 或數字加 A–D');
  // Hidden fields must not block editing an older shift. This exception can only
  // carry forward its exact prior choice, never add or change an alarm.
  const priorWork=preserveExistingAlarm&&removed.length===1?removed[0]:undefined;
  const retained=(operation.type==='special-duty'||operation.type==='dsoa')&&
   priorWork?.type===operation.type&&operation.date===priorWork.date&&
   JSON.stringify(operation.alarm)===JSON.stringify(priorWork.alarm);
  if(!retained&&(operation.type==='special-duty'||operation.type==='dsoa')){
   if(operation.type==='special-duty'&&operation.alarm.mode==='unconfigured'&&!operation.endDate)return conflict('Special Duty 必須明確設定當日鬧鐘');
   const choice=operation.alarm;
   let alarm:AlarmConfig|undefined;
   if(choice?.mode==='existing-alarm'){
    if(choice.alarmIds.length!==1)return conflict('請選擇一個現有上班鬧鐘');
    alarm=s.alarms.find(a=>a.id===choice.alarmIds[0]);
    if(!alarm)return conflict('所選鬧鐘已不存在，請重新選擇');
   }else if(choice?.mode==='custom'){
    alarm=choice.config;
    if(!alarm.enabled)return conflict('自訂鬧鐘須啟用');
   }
   if(alarm){
    validateAlarm(alarm);
    if(operation.type==='special-duty'&&!specialAlarmBeforeStart(operation,alarm.time))return conflict('鬧鐘必須早於活動開始時間');
   }
  }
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
   const active=prior.filter(o=>!invalidated.some(x=>x.id===o.id)&&o.type!=='time-off');
   if(!resolver.supportsTimeOff(other,s.profile,active)&&resolver.supportsTimeOff(other,s.profile,s.overrides))invalidated.push(other);
  }
  const next=[...remaining.filter(o=>!invalidated.some(x=>x.id===o.id)),operation];
  for(const other of remaining.filter(o=>isActive(o)&&!invalidated.some(x=>x.id===o.id))){
   const problems=resolver.conflicts(other,s.profile,next.filter(o=>o.id!==other.id),false);if(problems.length)return {ok:false,conflicts:problems};
  }
  const {adjustedClaims,warnings}=dailyClaimChanges(resolver,s,next);
  const dates=[...new Set([...affectedDates(operation),...removed.flatMap(affectedDates),...invalidated.flatMap(affectedDates),...adjustedClaims.map(o=>o.date)])].sort();
  const rows=dates.map(date=>({date,before:resolver.resolve(date,s.profile,s.overrides),after:resolver.resolve(date,s.profile,next)}));
  let workContext:ModificationPlan['workContext'];
  if(operation.type==='time-off'){
   const resolution=rows.find(r=>r.date===operation.date)?.after;
   const parent=resolution?.effectiveWorkItems??[];
   operation.creditedMinutes=operation.dailyRange?dailyClaimMinutes(operation,resolver,s.profile,next):undefined;
   warnings.push(...timeOffWarnings(operation,next,parent,resolver,s.profile));
  }
  if(['change-duty','rota-swap','special-duty','dsoa'].includes(operation.type)){
   const around=[...new Set(dates.flatMap(d=>[addDays(d,-2),addDays(d,-1),d,addDays(d,1),addDays(d,2)]))].sort();
   const items=around.flatMap(d=>resolver.resolve(d,s.profile,next).effectiveWorkItems);
   warnings.push(...timelineWarnings(items).filter(w=>w.workIds.some(id=>rows.some(r=>r.after.effectiveWorkItems.some(x=>x.id===id)))));
   if(operation.type==='dsoa'||operation.type==='special-duty'){const item=items.find(w=>w.id===operation.id);if(item){const ordered=items.filter(w=>w.id!==item.id).sort((a,b)=>workInterval(a).start-workInterval(b).start);const p=ordered.filter(w=>workInterval(w).start<=workInterval(item).start).at(-1),n=ordered.find(w=>workInterval(w).start>workInterval(item).start);workContext={previous:p,next:n,gapBeforeMinutes:p?Math.round((workInterval(item).start-workInterval(p).end)/60000):undefined,gapAfterMinutes:n?Math.round((workInterval(n).start-workInterval(item).end)/60000):undefined};}}
  }
  return {ok:true,globallyPaused:s.profile.globalAlarmState?.globallyPaused===true,operation,replaceIds:unique,removed,invalidated,adjustedClaims,warnings,workContext,rows,token:snapshotToken(s),alarms:s.alarms,dutyDelta:rows.reduce((n,r)=>n+Number(r.after.finalDutyState==='Duty')-Number(r.before.finalDutyState==='Duty'),0)};
 }catch(e){return conflict((e as Error).message);}
}
