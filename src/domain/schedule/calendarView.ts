import {customEventEnd,isCustomEvent,type CustomEventNote} from './customEvents';
import {getEffectiveAlarmOccurrences} from '../alarmRuntime/occurrences';
import type {AlarmConfig,DateKey,FinalScheduleResolution,ManualOverride,Note,UserProfile} from '../types';
import type {FinalScheduleResolver} from './finalSchedule';
import {vacationDetails,vacationPeriods} from './vacation';
import {allowsDsoaSource,isRotaSwapOrigin} from './work';
import {parseDateKey} from '../validation/date';
export const operationLabels:Record<ManualOverride['type'],string>={'change-duty':'CD','rota-swap':'CR','special-duty':'Special','dsoa':'DSOA','time-off':'Time-off','alarm-off':'Alarm Off',vacation:'Vacation','sick-leave':'Sick Leave'};
export function hongKongToday(now=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);return parseDateKey(['year','month','day'].map(k=>parts.find(p=>p.type===k)!.value).join('-'));}
export function moveMonth(year:number,month:number,delta:number){const d=new Date(Date.UTC(year,month-1+delta,1));return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1};}
export function swipeMonthDelta(dx:number,dy:number,elapsed:number){return elapsed<=900&&Math.abs(dx)>=70&&Math.abs(dx)>Math.abs(dy)*1.6?(dx<0?1:-1):0;}
export function detectDoubleRota(days:FinalScheduleResolution[]){
 const duties=days.filter(d=>d.originalDutyState==='Duty').sort((a,b)=>a.date.localeCompare(b.date));const matches=new Map<DateKey,DateKey[]>();
 for(let i=0;i<duties.length-1;i++){
  const a=duties[i],b=duties[i+1];
  const pair=(a.rotaMatch.includes('primary')&&b.rotaMatch.includes('secondary'))||(a.rotaMatch.includes('secondary')&&b.rotaMatch.includes('primary'));
  if(pair&&a.systemState==='Off'&&b.systemState==='Off'&&a.finalDutyState==='Off'&&b.finalDutyState==='Off'&&!a.effectiveWorkItems.length&&!b.effectiveWorkItems.length&&!isRotaSwapOrigin(a)&&!isRotaSwapOrigin(b)){
   matches.set(a.date,[...(matches.get(a.date)??[]),b.date]);matches.set(b.date,[...(matches.get(b.date)??[]),a.date]);
  }
 }return matches;
}
export type DayAction={kind:ManualOverride['type'];label:string;slot?:'primary'|'secondary';operationId?:string;timeOffPurpose?:'earn'|'use';parentWorkItemId?:string};
export function dayActions(r:FinalScheduleResolution):DayAction[]{
 const actions:DayAction[]=[];const duty=r.appliedOverrides.find(o=>o.type==='change-duty'||o.type==='rota-swap');
 if(!duty){
  if(r.systemState==='Duty')actions.push({kind:'change-duty',label:'Change Duty'});
  if(r.rotaMatch.length)for(const slot of r.rotaMatch)actions.push({kind:'rota-swap',label:`CR · Rota ${slot==='primary'?'1':'2'}`,slot});
 }else if(duty.type==='change-duty'&&duty.sourceDate===r.date)actions.push({kind:duty.type,label:'修改／取代 CD'});
 else if(duty.type==='rota-swap'&&duty.originalRotaOffDate===r.date)actions.push({kind:duty.type,label:'修改／取代 CR',slot:duty.rotaSlot});
 const special=r.appliedOverrides.find(o=>o.type==='special-duty');
 if(special||r.finalDutyState==='Duty'||!duty&&r.originalDutyState==='Off'&&r.systemState==='Off'){
  actions.push({kind:'special-duty',label:special?'管理／取代 Special Duty':'Special Duty',operationId:special?.id});
 }
 if(allowsDsoaSource(r))actions.push({kind:'dsoa',label:r.appliedOverrides.some(o=>o.type==='dsoa')?'管理／取代 DSOA':'新增 DSOA'});
 const vacations=r.appliedOverrides.filter(o=>o.type==='vacation');
 const targets=r.effectiveWorkItems.filter(w=>w.kind!=='dsoa'&&!vacations.some(v=>v.workItemId===(w.vacationTargetId??w.id)));
 if(targets.length)actions.push({kind:'vacation',label:'Vacation'});
 for(const vacation of vacations)actions.push({kind:'vacation',label:`修改 Vacation · ${vacationDetails(vacation).badge}`,operationId:vacation.id});
 if(r.effectiveWorkItems.some(w=>w.kind!=='dsoa'))actions.push({kind:'sick-leave',label:'Sick Leave'});
 if(r.effectiveWorkItems.length)actions.push(
  {kind:'time-off',label:'Claim Time-off（賺取）',timeOffPurpose:'earn'},
  {kind:'time-off',label:'使用 Time-off（扣減）',timeOffPurpose:'use'}
 );
 if(r.effectiveWorkItems.length&&!r.alarmSuppressed)actions.push({kind:'alarm-off',label:'Alarm Off'});
 return actions;
}
export function matchedRotaLabels(r:FinalScheduleResolution,p:UserProfile){return r.rotaMatch.map(slot=>slot==='primary'?p.rota.primary:`${p.rota.secondary.number}${p.rota.secondary.suffix}`);}
export function alarmDescription(r:FinalScheduleResolution,alarms:AlarmConfig[],globallyPaused=false){
 if(globallyPaused)return {message:'全部鬧鐘已暫停；個別鬧鐘設定保持不變',alarms:[] as AlarmConfig[]};
 if(r.alarmSuppressed)return {message:'Alarm Off：當日鬧鐘資格被抑制',alarms:[] as AlarmConfig[]};
 if(r.appliedOverrides.some(o=>o.type==='vacation')){
  const planned=getEffectiveAlarmOccurrences([r],alarms);
  const configurations=[...alarms,...r.appliedOverrides.flatMap(op=>op.type==='vacation'&&op.eveningAlarm?[op.eveningAlarm]:
   (op.type==='special-duty'||op.type==='dsoa')&&op.alarm?.mode==='custom'?[op.alarm.config]:[])];
  return {message:planned.length?'當日鬧鐘':'沒有當日鬧鐘',alarms:planned.flatMap(o=>configurations.filter(a=>a.id===o.sourceAlarmId).slice(0,1))};
 }
 const dsoa=r.appliedOverrides.filter((o):o is Extract<ManualOverride,{type:'dsoa'}>=>o.type==='dsoa');
 const dsoaAlarms=dsoa.flatMap(o=>o.alarm?.mode==='custom'?[o.alarm.config]:o.alarm?.mode==='existing-alarm'?alarms.filter(a=>o.alarm?.mode==='existing-alarm'&&o.alarm.alarmIds.includes(a.id)):[]);
 if(r.finalDutyState!=='Duty')return {message:dsoaAlarms.length?'DSOA 鬧鐘資格':'Final Off：沒有一般上班鬧鐘資格',alarms:dsoaAlarms};
 const normalAlarms=r.effectiveWorkItems.some(w=>w.kind==='normalDuty')?alarms.filter(a=>a.enabled):[];
 const multi=r.appliedOverrides.find(o=>o.type==='special-duty'&&o.endDate&&o.date!==r.date);
 if(multi)return {message:'此活動的鬧鐘於開始日期設定；其他當值鬧鐘照常計算',alarms:[...normalAlarms,...dsoaAlarms]};
 const special=r.specialDutyAlarm;
 if(special){
  if(special.mode==='unconfigured')return {message:r.appliedOverrides.some(o=>o.type==='special-duty'&&o.endDate)?'此活動沒有設定鬧鐘':'舊 Special Duty 尚未設定鬧鐘；DSOA 鬧鐘仍可用',alarms:[...normalAlarms,...dsoaAlarms]};
  if(special.mode==='custom')return {message:'當日鬧鐘資格',alarms:[special.config,...normalAlarms,...dsoaAlarms]};
  const selected=alarms.filter(a=>special.alarmIds.includes(a.id));return {message:selected.length?'當日鬧鐘資格':'引用的鬧鐘不存在，請重新設定',alarms:[...selected,...normalAlarms,...dsoaAlarms]};
 }
 return {message:'一般 Duty／DSOA 鬧鐘資格',alarms:[...normalAlarms,...dsoaAlarms]};
}
export function reasonLabels(r:FinalScheduleResolution,p:UserProfile){return [`${r.base.dutyTeam} 隊原始當值；你的原始狀態 ${r.originalDutyState}`,r.rotaMatch.length?`命中 Rota ${matchedRotaLabels(r,p).join(' / ')}，System Off`:`沒有命中個人 Rota；System ${r.systemState}`,...r.appliedOverrides.map(o=>`${operationLabels[o.type]} · ${o.id}${o.type==='alarm-off'?'：只抑制鬧鐘，不改 Duty':''}`),`Final ${r.finalDutyState==='Off'&&r.effectiveWorkItems.some(w=>w.kind==='dsoa')?'DSOA':r.finalDutyState}`];}
export interface CalendarDay {date:DateKey;day:number;weekday:number;redDate:boolean;resolution?:FinalScheduleResolution;notes:Note[];customEvents?:CustomEventNote[];badges:string[];rotaCodes:string[];doubleRotaWith:DateKey[]}
export function buildMonthView(resolver:FinalScheduleResolver,profile:UserProfile,overrides:ManualOverride[],notes:Note[],year:number,month:number,knownDates:readonly DateKey[]){
 if(!Number.isInteger(year)||year<1000||year>9999||!Number.isInteger(month)||month<1||month>12)throw new Error('年份／月份無效');
 const prefix=`${year}-${String(month).padStart(2,'0')}`;const count=new Date(Date.UTC(year,month,0)).getUTCDate();
 const notesByDate=new Map<string,Note[]>();for(const note of notes)if(!isCustomEvent(note))notesByDate.set(note.date,[...(notesByDate.get(note.date)??[]),note]);
 const customEvents=notes.filter(isCustomEvent);
 let unsupported=false;try{resolver.resolve(`${prefix}-01`,profile,overrides);}catch(e){if(!knownDates.some(d=>d.startsWith(`${year}-`)))unsupported=true;else throw e;}
 const relevantDates=knownDates.some(d=>d.startsWith(`${year}-`))?knownDates:Array.from({length:new Date(Date.UTC(year+1,0,1)).getTime()/86400000-new Date(Date.UTC(year,0,1)).getTime()/86400000},(_,i)=>parseDateKey(new Date(Date.UTC(year,0,i+1)).toISOString().slice(0,10)));
 const adjacent=Array.from({length:6},(_,i)=>[parseDateKey(new Date(Date.UTC(year,0,i-5)).toISOString().slice(0,10)),parseDateKey(new Date(Date.UTC(year+1,0,i+1)).toISOString().slice(0,10))]).flat();
 const resolved=unsupported?[]:[...new Set([...relevantDates,...adjacent])].sort().map(date=>resolver.resolve(date,profile,overrides));
 const byDate=new Map(resolved.map(r=>[r.date,r]));const dr=detectDoubleRota(resolved);
 const days:CalendarDay[]=Array.from({length:count},(_,i)=>{
  const date=parseDateKey(`${prefix}-${String(i+1).padStart(2,'0')}`),weekday=new Date(`${date}T00:00:00Z`).getUTCDay(),r=byDate.get(date);
  const swappedAway=r&&isRotaSwapOrigin(r);
  const badges=r?[
   ...(swappedAway?['XR']:matchedRotaLabels(r,profile).map(label=>`R ${label}`)),
   ...(r.appliedOverrides.some(op=>op.type==='rota-swap'&&op.newRotaOffDate===date)?['CR']:[]),
   ...(dr.has(date)?['DR']:[]),
   ...r.appliedOverrides.filter(o=>o.type!=='alarm-off'&&o.type!=='rota-swap').map(o=>{
    if(o.type==='vacation')return vacationDetails(o).badge;
    if(o.type==='sick-leave')return 'S';
    return operationLabels[o.type];
   })
  ]:[];
  const rotaCodes=r?[...new Set(r.rota.sourceCells.map(cell=>`${r.base.dutyTeam}${cell.primary}_${cell.secondary.toLowerCase()}`))]:[];
  const custom=customEvents.filter(event=>event.date<=date&&customEventEnd(event)>=date);
  if(custom.length)badges.push('自訂');
  return {date,day:i+1,weekday,customEvents:custom,redDate:weekday===0||weekday===6||!!r?.isPublicHoliday,resolution:r,notes:notesByDate.get(date)??[],badges,rotaCodes,doubleRotaWith:dr.get(date)??[]};
 });return {year,month,unsupported,days,leading:days[0].weekday};
}
