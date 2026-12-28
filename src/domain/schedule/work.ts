import type {DateKey,DsoaSource,FinalScheduleResolution,ManualOverride,TimeOff,UserProfile,WorkItem} from '../types';
import {addDays,atHongKong} from '../clock';
import {validateTime} from '../alarms';
import type {BaseScheduleResolver} from './baseSchedule';
import type {FinalScheduleResolver} from './finalSchedule';
export const HOUR=60000;
export function formatDuration(minutes:number){return `${Math.floor(minutes/60)} 小時${minutes%60?` ${minutes%60} 分鐘`:''}`;}
export function interval(date:DateKey,startTime:string,endTime:string,endNextDay:boolean){validateTime(startTime);validateTime(endTime);const start=atHongKong(date,startTime),end=atHongKong(endNextDay?addDays(date,1):date,endTime);if(end<=start||end-start>24*60*HOUR)throw new Error('時段須大於 0 且不超過 24 小時，結束可為同日或翌日');return {start,end,minutes:(end-start)/HOUR};}
export function workInterval(w:WorkItem){if(!w.endDate)return interval(w.date,w.startTime,w.endTime,w.endNextDay);const start=atHongKong(w.date,w.startTime),end=atHongKong(w.endDate,w.endTime);if(end<=start)throw new Error('結束時間必須晚於開始時間');return {start,end,minutes:(end-start)/HOUR};}
export function specialDutyWork(op:Extract<ManualOverride,{type:'special-duty'}>,day=op.date):WorkItem{
 const daily=op.pattern==='daily';
 return {id:daily&&day!==op.date?`${op.id}:${day}`:op.id,kind:'specialDuty',date:daily?day:op.date,
  endDate:daily?undefined:op.endDate,startTime:op.startTime??'09:00',endTime:op.endTime??op.startTime??'09:00',
  endNextDay:op.endNextDay??true,sourceOperationId:op.id};
}
export function specialDutyMinutes(op:Extract<ManualOverride,{type:'special-duty'}>){
 const minutes=workInterval(specialDutyWork(op)).minutes;
 if(op.pattern!=='daily'||!op.endDate)return minutes;
 return minutes*(1+(atHongKong(op.endDate,'00:00')-atHongKong(op.date,'00:00'))/86400000);
}
export const dsoaAfterRotaSwapNotice='只限特殊情況或許可後';
export function isRotaSwapOrigin(r:FinalScheduleResolution){
 return r.appliedOverrides.some(op=>op.type==='rota-swap'&&op.originalRotaOffDate===r.date);
}
export function isRotaSwapOff(r:FinalScheduleResolution){
 return r.finalDutyState==='Off'&&r.appliedOverrides.some(op=>op.type==='rota-swap'&&op.newRotaOffDate===r.date);
}
export function allowsDsoaSource(r:FinalScheduleResolution){
 return isRotaSwapOff(r)||r.systemState==='Off'&&!r.appliedOverrides.some(op=>op.type==='change-duty'||op.type==='rota-swap');
}
export function resolvedDsoaSource(r:FinalScheduleResolution,base:BaseScheduleResolver):DsoaSource|undefined {
 if(isRotaSwapOff(r))return 'CR';
 if(allowsDsoaSource(r))return classifyDsoaSource(r.date,r.team,base,r.rotaMatch,r.systemState);
}
export function classifyDsoaSource(date:DateKey,profileTeam:string,base:BaseScheduleResolver,rotaMatch:readonly string[],systemState:string):DsoaSource|undefined {
 if(rotaMatch.length&&systemState==='Off')return '正 R';
 const current=base.resolve(date,profileTeam);if(current.originalState!=='Off')return;
 if(base.resolve(addDays(date,-1),profileTeam).originalState==='Duty')return 'First Off';
 if(base.resolve(addDays(date,-2),profileTeam).originalState==='Duty')return 'Second Off';
}
export function dsoaPresets(source:DsoaSource){return source==='正 R'||source==='CR'?[{label:'09:00–21:00',startTime:'09:00',endTime:'21:00',endNextDay:false},{label:'09:00–翌日09:00',startTime:'09:00',endTime:'09:00',endNextDay:true},{label:'21:00–翌日09:00',startTime:'21:00',endTime:'09:00',endNextDay:true}]:source==='First Off'?[{label:'21:00–翌日09:00',startTime:'21:00',endTime:'09:00',endNextDay:true}]:[{label:'09:00–21:00',startTime:'09:00',endTime:'21:00',endNextDay:false}];}
export function defaultClaimTimeOff(work:WorkItem,date:DateKey,fullContinuous=false){
 const bounds=workInterval(work);
 const midnight=atHongKong(date,'00:00'),tomorrow=atHongKong(addDays(date,1),'00:00');
 const withinDay=work.endDate&&work.endDate>work.date;
 const start=withinDay?Math.max(bounds.start,midnight):bounds.start;
 const end=withinDay&&!fullContinuous?Math.min(bounds.end,tomorrow):bounds.end;
 const format=(instant:number)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(instant);
 return {startTime:format(start),endTime:format(end),startNextDay:start>=tomorrow,endNextDay:end>=tomorrow,endDate:fullContinuous&&withinDay?work.endDate:undefined};
}
export function defaultDsoaPreset(source:DsoaSource){
 const presets=dsoaPresets(source);
 return source==='正 R'||source==='CR'?presets.find(p=>p.endNextDay&&p.startTime===p.endTime)!:presets[0];
}
export function activeTimeOffs(r:FinalScheduleResolution){
 return r.appliedOverrides.filter((o):o is TimeOff=>{
  if(o.type!=='time-off')return false;
  if(o.dailyRange)return (o.creditedMinutes??0)>0;
  const parent=r.effectiveWorkItems.find(w=>w.id===o.parentWorkItemId);
  if(!parent)return false;
  try{validateTimeOffAgainstWork(o,parent);return true;}catch{return false;}
 });
}
export function timeOffPurpose(record:TimeOff){return record.purpose??'use';}
export function timeOffLabel(record:TimeOff){return timeOffPurpose(record)==='earn'?'Claim Time-off':'Time-off';}
export function timeOffInterval(o:TimeOff){
 const startDate=o.startNextDay?addDays(o.date,1):o.date;
 if(!o.endDate&&timeOffPurpose(o)==='earn')return interval(startDate,o.startTime,o.endTime,o.endNextDay&&!o.startNextDay);
 const endDate=o.endDate??(o.endNextDay?addDays(o.date,1):o.date);
 const start=atHongKong(startDate,o.startTime),end=atHongKong(endDate,o.endTime);
 if(end<=start)throw new Error('結束時間必須晚於開始時間');
 return {start,end,minutes:(end-start)/HOUR};
}
export function countedTimeOffMinutes(record:TimeOff){
 return record.dailyRange&&record.creditedMinutes!==undefined?record.creditedMinutes:timeOffInterval(record).minutes;
}
// A range represents separate credited sessions. Gaps between them remain available for overtime.
export function timeOffPeriods(record:TimeOff,resolver:FinalScheduleResolver,profile:UserProfile,overrides:readonly ManualOverride[]){
 const claim=timeOffInterval(record);
 if(!record.dailyRange)return [claim];
 const parentId=record.parentWorkItemId.replace(/:after:\d+$/,'');
 const activity=overrides.find(o=>o.type==='special-duty'&&o.status==='active'&&o.pattern==='daily'&&
  o.date<=record.date&&record.date<=(o.endDate??o.date)&&specialDutyWork(o,record.date).id===parentId);
 if(activity?.type!=='special-duty'||timeOffPurpose(record)!=='earn')return [];
 // Work resolution is independent of Time-off, so do not recursively calculate other claims.
 const schedule=overrides.filter(o=>o.type!=='time-off');
 const periods:ReturnType<typeof timeOffInterval>[]=[];
 for(let d=record.date;d<=(activity.endDate??activity.date)&&atHongKong(d,'00:00')<claim.end;d=addDays(d,1)){
  for(const work of resolver.resolve(d,profile,schedule).effectiveWorkItems){
   if(work.sourceOperationId!==activity.id)continue;
   const shift=workInterval(work);
   const start=Math.max(shift.start,claim.start),end=Math.min(shift.end,claim.end);
   if(start<end)periods.push({start,end,minutes:(end-start)/HOUR});
  }
 }
 return periods;
}
export function dailyClaimMinutes(record:TimeOff,resolver:FinalScheduleResolver,profile:UserProfile,overrides:readonly ManualOverride[]){
 return timeOffPeriods(record,resolver,profile,overrides).reduce((n,period)=>n+period.minutes,0);
}
export function timeOffOverlap(a:TimeOff,b:TimeOff,resolver:FinalScheduleResolver,profile:UserProfile,overrides:readonly ManualOverride[]){
 const left=timeOffPeriods(a,resolver,profile,overrides),right=timeOffPeriods(b,resolver,profile,overrides);
 return left.some(x=>right.some(y=>x.start<y.end&&y.start<x.end));
}
export function sameTimeOffWork(a:TimeOff,b:TimeOff){
 if(a.parentWorkItemId===b.parentWorkItemId)return true;
 if(!a.dailyRange&&!b.dailyRange)return false;
 const series=(id:string)=>id.replace(/:after:\d+$/,'').replace(/:\d{4}-\d{2}-\d{2}$/,'');
 return series(a.parentWorkItemId)===series(b.parentWorkItemId);
}
export function validateTimeOffAgainstWork(record:TimeOff,work:WorkItem){
 const claim=timeOffInterval(record);
 if(timeOffPurpose(record)==='use'){
  const bounds=workInterval(work);
  if(claim.start<bounds.start||claim.end>bounds.end)
   throw new Error('使用 Time-off 必須完全位於所選工作時段內');
 }
 return claim;
}
export function timeOffSpan(o:TimeOff){
 return `${o.startNextDay?'翌日 ':''}${o.startTime}–${o.endDate?`${o.endDate} `:o.endNextDay?'翌日 ':''}${o.endTime}`;
}
export function mealStatus(work:WorkItem,offs:TimeOff[]){if(work.kind==='specialDuty')return {applicable:false,eligible:true,fragments:[] as number[]};const bounds=workInterval(work);if(bounds.minutes<720)return {applicable:false,eligible:true,fragments:[bounds.minutes]};let cursor=bounds.start;const fragments:number[]=[];for(const off of offs.filter(o=>o.parentWorkItemId===work.id&&timeOffPurpose(o)==='use').sort((a,b)=>timeOffInterval(a).start-timeOffInterval(b).start)){const x=timeOffInterval(off);fragments.push(Math.max(0,(x.start-cursor)/HOUR));cursor=Math.max(cursor,x.end);}fragments.push(Math.max(0,(bounds.end-cursor)/HOUR));return {applicable:true,eligible:fragments.some(n=>n>=720),fragments};}
export interface WorkWarning {type:'overlap'|'rest'|'dsoa-time-off'|'time-off-overlap'|'meal'|'daily-credit';message:string;workIds:string[];minutes?:number}
export function timelineWarnings(items:WorkItem[]):WorkWarning[]{const sorted=[...new Map(items.map(item=>[item.id,item])).values()].sort((a,b)=>workInterval(a).start-workInterval(b).start||a.id.localeCompare(b.id));const out:WorkWarning[]=[];let lastEnd=-Infinity,lastWork:WorkItem|undefined;for(const current of sorted){const x=workInterval(current);if(lastWork){const gap=Math.max(0,Math.round((x.start-lastEnd)/HOUR));if(x.start<lastEnd)out.push({type:'overlap',message:`工作時段重疊：${lastWork.date} ${lastWork.startTime}–${lastWork.endTime} 與 ${current.date} ${current.startTime}–${current.endTime}`,workIds:[lastWork.id,current.id]});if(gap<720)out.push({type:'rest',message:`休息不足 12 小時：只休息 ${Math.floor(gap/60)} 小時 ${gap%60} 分鐘`,workIds:[lastWork.id,current.id],minutes:gap});}if(x.end>lastEnd){lastEnd=x.end;lastWork=current;}}return out;}
export function workWarningsAround(resolver:FinalScheduleResolver,profile:import('../types').UserProfile,ops:ManualOverride[],date:DateKey){const dates=[-2,-1,0,1,2].map(n=>addDays(date,n));const days=dates.map(d=>resolver.resolve(d,profile,ops));const current=days[2].effectiveWorkItems;return timelineWarnings(days.flatMap(d=>d.effectiveWorkItems)).filter(w=>w.workIds.some(id=>current.some(x=>x.id===id)));}
export function timeOffWarnings(candidate:TimeOff,existing:ManualOverride[],items:WorkItem[],resolver:FinalScheduleResolver,profile:UserProfile):WorkWarning[]{
 const parent=items.find(w=>w.id===candidate.parentWorkItemId);
 if(!parent&&!candidate.dailyRange)throw new Error('Time-off 的 parent work item 已不存在');
 if(parent)validateTimeOffAgainstWork(candidate,parent);
 const out:WorkWarning[]=[];
 if(parent?.kind==='dsoa'&&timeOffPurpose(candidate)==='use')out.push({type:'dsoa-time-off',message:'DSOA 原則上不應使用 Time-off。',workIds:[parent.id]});
 for(const other of existing){
  if(other.type!=='time-off'||other.id===candidate.id||other.status!=='active'||timeOffPurpose(other)!==timeOffPurpose(candidate))continue;
  if(!timeOffOverlap(candidate,other,resolver,profile,existing))continue;
  if(sameTimeOffWork(other,candidate))throw new Error('同一工作項目的 Time-off 時段不可重疊');
  out.push({type:'time-off-overlap',message:'不同工作項目的 Time-off 時段重疊',workIds:[candidate.parentWorkItemId,other.parentWorkItemId]});
 }
 if(!parent)return out;
 const current=existing.filter((o):o is TimeOff=>o.type==='time-off'&&o.status==='active'&&o.id!==candidate.id&&o.parentWorkItemId===parent.id);
 const before=mealStatus(parent,current),after=mealStatus(parent,[...current,candidate]);
 if(before.eligible&&!after.eligible)out.push({type:'meal',message:'今日沒有飯數',workIds:[parent.id]});
 return out;
}
