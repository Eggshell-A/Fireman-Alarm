import {vacationWindow} from './vacation';
import type {AlarmConfig,DateKey,FinalScheduleResolution,ManualOverride,UserProfile} from '../types';
import type {FinalScheduleResolver} from './finalSchedule';
import type {OperationSnapshot} from './modification';
import {isActive,affectedDates,resolveScheduleDays} from './finalSchedule';
import {alarmDescription,detectDoubleRota,matchedRotaLabels,operationLabels} from './calendarView';
import {addDays,atHongKong,DUTY_START} from '../clock';
import {hongKongToday} from './calendarView';
import {operationRuleIssues} from './cycle';
import {specialDutyMinutes,activeTimeOffs,formatDuration,isRotaSwapOrigin,countedTimeOffMinutes,timeOffPurpose,workInterval} from './work';
import type {WorkItem} from '../types';
import {getEffectiveAlarmOccurrences} from '../alarmRuntime/occurrences';
import type {RuntimeRecord} from '../alarmRuntime/types';

export interface DutyOccurrence {date:DateKey;time:string;instant:number;special:boolean}
export interface AlarmOccurrence {date:DateKey;time:string;instant:number;alarm:AlarmConfig;special:boolean}
export interface DoubleRotaGroup {dates:DateKey[];start:DateKey;end:DateKey}
export interface ImportantEvent {date:DateKey;labels:string[];end?:DateKey}
export interface MonthlySummary {dutyCount:number;offCount:number;rotaCount:number;doubleRotaCount:number;cdCount:number;swapCount:number}
export interface DashboardModel {
 today:DateKey;tomorrow:DateKey;supported:boolean;sourceEnd?:DateKey;
 todayState?:FinalScheduleResolution;tomorrowState?:FinalScheduleResolution;
 todayReasons:string[];tomorrowReasons:string[];currentDutyStatus?:DutyOccurrence;
 nextFutureDuty?:DutyOccurrence;upcomingDuty?:DutyOccurrence;
 nextActualWork?:{instant:number;items:WorkItem[];scheduleDate:DateKey};
 countdown?:{minutes:number;target:DutyOccurrence};countdownEnabled:boolean;
 nextImportantEvent?:ImportantEvent;nextRota?:ReturnType<typeof nextRotaOccurrence>;nextDoubleRota?:DoubleRotaGroup;
 nextAlarm?:AlarmOccurrence;globallyPaused:boolean;alarmWarning?:string;monthly?:ScheduleStatistics;
 legacyWarnings:{id:string;date:DateKey;message:string}[];
}
export function dutyOccurrence(r:FinalScheduleResolution):DutyOccurrence{
 const special=r.appliedOverrides.find(o=>o.type==='special-duty');
 const time=special?.type==='special-duty'?special.startTime??DUTY_START:DUTY_START;
 return {date:r.date,time,instant:atHongKong(r.date,time),special:!!special};
}
/** Only actual Final Off dates with a retained rota entitlement or a CR destination count. */
export function countsAsOffDay(r:FinalScheduleResolution){return r.finalDutyState==='Off'&&!r.effectiveWorkItems.length;}
export function actualRotaOff(r:FinalScheduleResolution){return countsAsOffDay(r)&&!isRotaSwapOrigin(r)&&(r.rotaMatch.length>0||r.appliedOverrides.some(o=>o.type==='rota-swap'&&o.newRotaOffDate===r.date));}
export function getNextActualWork(days:FinalScheduleResolution[],now:number){
 // A post-midnight Vacation fragment still belongs to the original roster day.
 // Keep its source row when de-duplicating repeated continuous shifts.
 const owners=new Map<string,{item:WorkItem;scheduleDate:DateKey}>();
 for(const day of days)for(const item of day.effectiveWorkItems){
  if(!owners.has(item.id)||day.date===item.date)owners.set(item.id,{item,scheduleDate:day.date});
 }
 let instant=Infinity;
 const items:WorkItem[]=[];
 for(const {item} of owners.values()){
  const {start}=workInterval(item);
  if(start<=now||start>instant)continue;
  if(start<instant){instant=start;items.length=0;}
  items.push(item);
 }
 if(!items.length)return;
 items.sort((a,b)=>a.id.localeCompare(b.id));
 return {instant,scheduleDate:owners.get(items[0].id)!.scheduleDate,items};
}
export function doubleRotaGroups(days:FinalScheduleResolution[]):DoubleRotaGroup[]{
 const pairs=detectDoubleRota(days),seen=new Set<DateKey>(),groups:DoubleRotaGroup[]=[];
 for(const start of [...pairs.keys()].sort()){
  if(seen.has(start))continue;const stack=[start],dates:DateKey[]=[];
  while(stack.length){const date=stack.pop()!;if(seen.has(date))continue;seen.add(date);dates.push(date);stack.push(...(pairs.get(date)??[]));}
  dates.sort();groups.push({dates,start:dates[0],end:dates[dates.length-1]});
 }return groups;
}
export function statusReasons(r:FinalScheduleResolution|undefined,p:UserProfile,groups:DoubleRotaGroup[]):string[]{
 if(!r)return ['暫未有已確認輪值資料'];
 const reasons:string[]=[];
 if(r.reasons.some(reason=>reason.startsWith('rota:')))reasons.push(`原 Rota ${matchedRotaLabels(r,p).join(' / ')} 休假`);
 else reasons.push(`${r.appliedOverrides.some(o=>o.type!=='alarm-off')?'原本':''}${r.originalDutyState==='Duty'?'正常輪值':'正常休息'}`);
 for(const op of r.appliedOverrides){if(op.type!=='dsoa'&&r.reasons.includes(`${op.type}:${op.id}`))reasons.push(op.type==='alarm-off'?'Alarm Off · 只抑制鬧鐘':`${operationLabels[op.type]} → ${r.finalDutyState==='Duty'?'當值':'休假'}`);}
 if(r.effectiveWorkItems.some(w=>w.kind==='dsoa'))reasons.push('DSOA · 額外當值');
 if(groups.some(g=>g.dates.includes(r.date)))reasons.push('Double Rota · 雙 Rota');
 return reasons;
}
export function effectiveOperations(days:FinalScheduleResolution[],ops:ManualOverride[]){
 const byDate=new Map(days.map(r=>[r.date,r]));
 const validTimeOff=new Map(days.flatMap(activeTimeOffs).map(o=>[o.id,o]));
 return ops.flatMap<ManualOverride>(o=>{
  if(!isActive(o)||o.replacedBy)return [];
  if(o.type==='time-off')return validTimeOff.get(o.id)??[];
  return affectedDates(o).every(d=>byDate.get(d)?.appliedOverrides.some(a=>a.id===o.id))?[o]:[];
 });
}
export function countsAsDutyDay(day:FinalScheduleResolution){
 return day.effectiveWorkItems.some(work=>work.kind==='normalDuty')&&
  !day.effectiveWorkItems.some(work=>work.kind==='specialDuty');
}

export function countsSpecialDuty(op:Extract<ManualOverride,{type:'special-duty'}>,byDate:ReadonlyMap<string,FinalScheduleResolution>){
 return affectedDates(op).some(date=>byDate.get(date)?.effectiveWorkItems.some(work=>work.kind==='specialDuty'&&work.sourceOperationId===op.id));
}
export interface ScheduleStatistics extends MonthlySummary {specialDutyCount:number;specialDutyDays:number;specialDutyMinutes:number;alarmOffCount:number;dsoaCount:number;dsoaMinutes:number;timeOffCount:number;timeOffMinutes:number;claimTimeOffCount:number;claimTimeOffMinutes:number;vacationCount:number;vacationHours:number;sickLeaveCount:number}
/** All selectors receive the full confirmed schedule, so cross-range operations remain one event. */
export function rangeScheduleSummary(days:FinalScheduleResolution[],ops:ManualOverride[],start:string,end:string,groups=doubleRotaGroups(days)):ScheduleStatistics{
 const within=(date:string)=>date>=start&&date<=end,subset=days.filter(d=>within(d.date));
 const byDate=new Map(days.map(d=>[d.date,d]));const active=effectiveOperations(days,ops);
 const timeOff=active.filter((o):o is Extract<ManualOverride,{type:'time-off'}>=>o.type==='time-off'&&within(o.date));
 const vacations=active.filter((o):o is Extract<ManualOverride,{type:'vacation'}>=>o.type==='vacation'&&within(o.date));
 const specials=active.filter((o):o is Extract<ManualOverride,{type:'special-duty'}>=>o.type==='special-duty'&&within(o.date)&&countsSpecialDuty(o,byDate));
 const earned=timeOff.filter(o=>timeOffPurpose(o)==='earn');
 const used=timeOff.filter(o=>timeOffPurpose(o)==='use');
 const minutes=(records:typeof timeOff)=>records.reduce((total,record)=>total+countedTimeOffMinutes(record),0);
 return {dutyCount:subset.filter(countsAsDutyDay).length,offCount:subset.filter(countsAsOffDay).length,
 rotaCount:subset.filter(actualRotaOff).length,doubleRotaCount:groups.filter(g=>within(g.start)).length,
 cdCount:active.filter(o=>o.type==='change-duty'&&within(o.sourceDate)&&byDate.get(o.sourceDate)?.finalDutyState==='Off').length,
 swapCount:active.filter(o=>o.type==='rota-swap'&&within(o.newRotaOffDate)&&byDate.get(o.newRotaOffDate)?.finalDutyState==='Off').length,
 specialDutyCount:specials.length,
 specialDutyDays:specials.reduce((sum,o)=>sum+(o.recordUnit==='days'?affectedDates(o).length:0),0),
 specialDutyMinutes:specials.reduce((sum,o)=>sum+(o.recordUnit==='days'?0:specialDutyMinutes(o)),0),
 alarmOffCount:subset.filter(d=>d.alarmSuppressed&&d.appliedOverrides.some(o=>o.type==='alarm-off'&&active.some(a=>a.id===o.id))).length,
 dsoaCount:active.filter(o=>o.type==='dsoa'&&within(o.date)).length,
 dsoaMinutes:active.filter((o):o is Extract<ManualOverride,{type:'dsoa'}>=>o.type==='dsoa'&&within(o.date)).reduce((n,o)=>n+Math.round((atHongKong(o.endNextDay?addDays(o.date,1):o.date,o.endTime)-atHongKong(o.date,o.startTime))/60000),0),
 timeOffCount:used.length,timeOffMinutes:minutes(used),
 claimTimeOffCount:earned.length,claimTimeOffMinutes:minutes(earned),vacationCount:vacations.length,vacationHours:vacations.reduce((sum,o)=>sum+vacationWindow(o).minutes/60,0),sickLeaveCount:active.filter(o=>o.type==='sick-leave'&&within(o.date)).length};
}
export function monthlyScheduleSummary(days:FinalScheduleResolution[],ops:ManualOverride[],month:string,groups=doubleRotaGroups(days)):ScheduleStatistics{
 return rangeScheduleSummary(days,ops,`${month}-01`,`${month}-31`,groups);
}
export function nextRotaOccurrence(days:FinalScheduleResolution[],profile:UserProfile,today:DateKey,groups=doubleRotaGroups(days)){
 const r=days.filter(d=>d.date>=today&&actualRotaOff(d)).sort((a,b)=>a.date.localeCompare(b.date))[0];if(!r)return;
 const slots=new Set(r.rotaMatch);for(const o of r.appliedOverrides)if(o.type==='rota-swap'&&o.newRotaOffDate===r.date)slots.add(o.rotaSlot);
 const codes=[...slots].map(slot=>slot==='primary'?profile.rota.primary:`${profile.rota.secondary.number}${profile.rota.secondary.suffix}`);
 return {date:r.date,labels:[`Rota ${codes.join(' / ')}`],codes,daysAway:Math.round((atHongKong(r.date,'00:00')-atHongKong(today,'00:00'))/86400000),doubleRota:groups.some(g=>g.dates.includes(r.date))};
}
export function nextAlarmEligibility(days:FinalScheduleResolution[],alarms:AlarmConfig[],now:number,globallyPaused=false,records:RuntimeRecord[]=[]):AlarmOccurrence|undefined{
 const statuses=new Map(records.map(r=>[r.id,r]));const candidates=getEffectiveAlarmOccurrences(days,alarms,globallyPaused).filter(o=>!['stopped','missed','ringing'].includes(statuses.get(o.occurrenceId)?.status??'')).map(o=>{const at=statuses.get(o.occurrenceId)?.status==='snoozed'?statuses.get(o.occurrenceId)!.snoozeDueAt!:o.triggerDateTime;return {date:o.scheduleDate,time:new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',hour:'2-digit',minute:'2-digit',hour12:false}).format(at),instant:at,alarm:{id:o.sourceAlarmId,name:o.alarmLabel,time:o.triggerDateTime.toString(),enabled:true,ringtone:o.sound,vibration:o.vibration,snoozeMinutes:5 as const,maxSnoozes:1 as const},special:o.alarmType!=='normal'};}).filter(a=>a.instant>=now);
 return candidates.sort((a,b)=>a.instant-b.instant||a.alarm.id.localeCompare(b.alarm.id))[0];
}
export function importantEvents(days:FinalScheduleResolution[],ops:ManualOverride[],groups:DoubleRotaGroup[],today:DateKey){
 const map=new Map<DateKey,ImportantEvent>();const add=(date:DateKey,label:string,end?:DateKey)=>{if(date<today)return;const e=map.get(date)??{date,labels:[]};if(!e.labels.includes(label))e.labels.push(label);if(end)e.end=end;map.set(date,e);};
 for(const r of days){if(r.finalDutyState==='Duty')add(r.date,'Duty · 當值');if(actualRotaOff(r))add(r.date,'Rota · 實際休假');}
 for(const g of groups){const date=g.dates.find(d=>d>=today);if(date)add(date,'DR · 雙 Rota',g.end);}
 for(const op of effectiveOperations(days,ops)){if(op.type==='alarm-off')continue;for(const date of affectedDates(op))add(date,operationLabels[op.type]);}
 return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function buildDashboard(resolver:FinalScheduleResolver,s:OperationSnapshot,knownDates:readonly DateKey[],now:number,records:RuntimeRecord[]=[],view?:{days:FinalScheduleResolution[];web:boolean}):DashboardModel{
 const today=hongKongToday(new Date(now)),tomorrow=addDays(today,1),supported=knownDates.includes(today),sourceEnd=[...knownDates].sort().at(-1);
 const globallyPaused=s.profile.globalAlarmState?.globallyPaused===true;
 const empty:DashboardModel={globallyPaused,today,tomorrow,supported,sourceEnd,todayReasons:[],tomorrowReasons:[],countdownEnabled:!view?.web&&s.profile.countdownEnabled!==false,legacyWarnings:[]};
 if(!supported)return empty;
 // One bounded batch; no inferred dates outside the provider's confirmed source.
 const days=view?.days??resolveScheduleDays(resolver,knownDates,s.profile,s.overrides).sort((a,b)=>a.date.localeCompare(b.date));
 const groups=doubleRotaGroups(days),todayState=days.find(d=>d.date===today)!,tomorrowState=days.find(d=>d.date===tomorrow);
 const duties=days.filter(d=>d.finalDutyState==='Duty').map(dutyOccurrence);
 const nextActualWork=getNextActualWork(days,now);
 const currentDutyStatus=duties.find(d=>d.date===today),nextFutureDuty=duties.find(d=>d.date>today);
 const upcomingDuty=duties.find(d=>d.instant>now),countdownWork=empty.countdownEnabled?nextActualWork?.items[0]:undefined,countdownTarget=countdownWork?{date:countdownWork.date,time:countdownWork.startTime,instant:nextActualWork!.instant,special:countdownWork.kind!=='normalDuty'}:undefined,remaining=countdownTarget?countdownTarget.instant-now:0;
 const yesterday=addDays(today,-1),nextAlarm=view?undefined:nextAlarmEligibility(days.filter(d=>d.date>=yesterday),s.alarms,now,globallyPaused,records);
 let alarmWarning:string|undefined=globallyPaused?'全部鬧鐘已暫停':undefined;
 if(!view&&upcomingDuty&&!globallyPaused){const r=days.find(d=>d.date===upcomingDuty.date)!;if(r.alarmSuppressed)alarmWarning='下一次 Duty 已設定 Alarm Off';else if(!r.specialDutyAlarm&&!s.alarms.some(a=>a.enabled))alarmWarning='下一次 Duty 沒有啟用中的上班鬧鐘';else if(r.specialDutyAlarm&&!alarmDescription(r,s.alarms).alarms.length)alarmWarning='下一次 Special Duty 尚未有可用鬧鐘設定';}
 const legacyWarnings=s.overrides.filter(isActive).flatMap(o=>operationRuleIssues(o).map(message=>({id:o.id,date:affectedDates(o)[0],message})));
 for(const day of days){
  for(const op of day.appliedOverrides){
   if(op.type!=='time-off')continue;
   const saved=s.overrides.find(o=>o.id===op.id);
   if(saved?.type!=='time-off')continue;
   if(!activeTimeOffs(day).some(o=>o.id===op.id)){
    legacyWarnings.push({id:op.id,date:op.date,message:'Time-off 找不到有效工作時段，未列入統計'});
   }else if(op.dailyRange&&saved.creditedMinutes!==op.creditedMinutes){
    legacyWarnings.push({id:op.id,date:op.date,message:`Claim Time-off 原記錄 ${formatDuration(countedTimeOffMinutes(saved))}，按有效當值計算為 ${formatDuration(countedTimeOffMinutes(op))}`});
   }
  }
 }
 return {...empty,todayState,tomorrowState,todayReasons:statusReasons(todayState,s.profile,groups),tomorrowReasons:statusReasons(tomorrowState,s.profile,groups),currentDutyStatus,nextFutureDuty,upcomingDuty,nextActualWork,
 countdown:countdownTarget&&empty.countdownEnabled&&remaining>0&&remaining<=12*3600000?{minutes:Math.ceil(remaining/60000),target:countdownTarget}:undefined,
 nextImportantEvent:view?undefined:importantEvents(days,s.overrides,groups,today)[0],nextRota:nextRotaOccurrence(days,s.profile,today,groups),nextDoubleRota:groups.find(g=>g.end>=today),nextAlarm,alarmWarning,
 monthly:monthlyScheduleSummary(days,s.overrides,today.slice(0,7),groups),legacyWarnings};
}
export function getWidgetSummary(model:DashboardModel){return {globallyPaused:model.globallyPaused,today:model.today,supported:model.supported,todayState:model.todayState?.finalDutyState,tomorrowState:model.tomorrowState?.finalDutyState,currentDuty:model.currentDutyStatus,nextDuty:model.upcomingDuty,nextAlarm:model.nextAlarm,doubleRotaAlert:model.nextDoubleRota};}
