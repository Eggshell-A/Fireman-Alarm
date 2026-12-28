import {remainingWork,vacationWindow,wholeShiftVacation} from './vacation';
import {addDays} from '../clock';
import {parseDateKey} from '../validation/date';
import {cycleFor,operationRuleIssues} from './cycle';
import {resolvedDsoaSource,interval,dailyClaimMinutes,timeOffOverlap,timeOffPurpose,sameTimeOffWork,specialDutyWork,validateTimeOffAgainstWork,workInterval} from './work';
import type {DateKey,ManualOverride,UserProfile,FinalScheduleResolution,DutyState,DomainConflict,WorkItem,TimeOff,Vacation,SickLeave,SpecialDuty} from '../types';
import type {BaseScheduleResolver} from './baseSchedule';
export const isActive=(op:ManualOverride)=>op.status==='active';
function specialDutyLastDay(op:SpecialDuty){
 if(!op.endDate)return op.date;
 parseDateKey(op.endDate);
 if(op.endDate<op.date)throw new Error('結束日期不可早於開始日期');
 return op.pattern!=='daily'&&op.endTime==='00:00'&&op.endDate>op.date?addDays(op.endDate,-1):op.endDate;
}
export function affectedDates(op:ManualOverride):DateKey[]{
 if(op.type==='change-duty')return [op.sourceDate,op.targetDate];
 if(op.type==='rota-swap')return [op.originalRotaOffDate,op.newRotaOffDate];
 if(op.type!=='special-duty')return [op.date];
 const last=specialDutyLastDay(op),dates:DateKey[]=[];
 for(let d=op.date;d<=last;d=addDays(d,1))dates.push(d);
 return dates;
}
function appliesOn(op:ManualOverride,date:DateKey){
 if(op.type==='special-duty')return date<=specialDutyLastDay(op)&&date>=op.date;
 return affectedDates(op).includes(date);
}
export function dutyEffect(op:ManualOverride,date:DateKey):DutyState|undefined {
 if((op.type!=='change-duty'&&op.type!=='rota-swap')||!appliesOn(op,date))return;
 if(op.type==='change-duty')return date===op.sourceDate?'Off':'Duty';
 if(op.type==='rota-swap')return date===op.originalRotaOffDate?'Duty':'Off';

}
export class FinalScheduleResolver {
 constructor(private readonly base:BaseScheduleResolver){}
 resolve(date:string,profile:UserProfile,overrides:readonly ManualOverride[]=[]):FinalScheduleResolution {
  const b=this.base.resolve(date,profile.team);
  const rotaMatch:FinalScheduleResolution['rotaMatch']=[];
  if(b.originalState==='Duty'){
   if(b.rota.sourceCells.some(c=>c.primary===profile.rota.primary))rotaMatch.push('primary');
   if(b.rota.sourceCells.some(c=>c.secondary===`${profile.rota.secondary.number}${profile.rota.secondary.suffix}`))rotaMatch.push('secondary');
  }
  const systemState=rotaMatch.length?'Off':b.originalState;
  const appliedOverrides=overrides.filter(op=>isActive(op)&&appliesOn(op,b.date)).map(op=>
   op.type==='time-off'&&op.dailyRange?{...op,creditedMinutes:dailyClaimMinutes(op,this,profile,overrides)}:op);
  const duties=appliedOverrides.filter(op=>dutyEffect(op,b.date)!==undefined);
  if(duties.length>1)throw new Error('同日多個 Duty 修改未解決，不能產生最終排班');
  const normalState=duties.length?dutyEffect(duties[0],b.date)!:systemState;
  const reasons=[b.reason,...rotaMatch.map(slot=>`rota:${slot}`),...appliedOverrides.map(op=>`${op.type}:${op.id}`)];
  const special=appliedOverrides.find(op=>op.type==='special-duty');
  const work:WorkItem[]=[];
  if(special||normalState==='Duty'){
   if(special?.type==='special-duty')work.push(specialDutyWork(special,b.date));
   if(normalState==='Duty')work.push({id:`normal:${b.date}:${profile.team}`,kind:'normalDuty',date:b.date,startTime:'09:00',endTime:'09:00',endNextDay:true});
  }
  for(const op of appliedOverrides)if(op.type==='dsoa')work.push({id:op.id,kind:'dsoa',date:b.date,startTime:op.startTime,endTime:op.endTime,endNextDay:op.endNextDay,sourceOperationId:op.id});
  const vacations=overrides.filter((op):op is Vacation=>op.type==='vacation'&&isActive(op));
  const onSickLeave=appliedOverrides.some(op=>op.type==='sick-leave');
  const specialEnd=special?.type==='special-duty'&&special.pattern!=='daily'?special.endDate:undefined;
  const sickDays=special&&specialEnd?overrides.filter((op):op is SickLeave=>op.type==='sick-leave'&&isActive(op)&&op.date>=special.date&&op.date<=specialEnd):[];
  const effectiveWorkItems=work.flatMap(item=>{
   if(onSickLeave&&item.kind!=='dsoa')return [];
   const interruptions=vacations.filter(v=>v.workItemId===item.id);
   if(item.kind==='specialDuty'&&item.endDate){
    for(const sick of sickDays)interruptions.push({...sick,type:'vacation',period:'full',workItemId:item.id});
   }
   return remainingWork(item,b.date,interruptions);
  });
  const finalState=effectiveWorkItems.some(item=>item.kind!=='dsoa')?'Duty':'Off';
  return {...b,phase:'final',team:profile.team,originalDutyState:b.originalState,rota:{...b.rota,status:'evaluated'},rotaMatch,systemState,systemDefaultState:systemState,manual:{status:'evaluated'},appliedOverrides,finalState,finalDutyState:finalState,alarmSuppressed:appliedOverrides.some(op=>op.type==='alarm-off'),effectiveWorkItems,reasons,specialDutyAlarm:special?.alarm,trace:[...b.trace.filter(t=>t.stage!=='pending'),{stage:'final',message:reasons.join('; ')}]};
 }
 supportsTimeOff(op:TimeOff,profile:UserProfile,overrides:readonly ManualOverride[]){
  if(op.dailyRange)return dailyClaimMinutes(op,this,profile,overrides)>0;
  const parent=this.resolve(op.date,profile,overrides.filter(o=>o.type!=='time-off')).effectiveWorkItems.find(w=>w.id===op.parentWorkItemId);
  if(!parent)return false;
  try{validateTimeOffAgainstWork(op,parent);return true;}catch{return false;}
 }
 crTargetIssues(source:DateKey,target:DateKey,profile:UserProfile,existing:readonly ManualOverride[]):string[]{
  const issues:string[]=[];
  if(source===target)issues.push('CR 兩個日期必須不同');
  if(cycleFor(source).index!==cycleFor(target).index)issues.push('CR 必須在同一 cycle 內');
  try{const r=this.resolve(target,profile,existing);
   if(r.base.dutyTeam!==profile.team)issues.push('CR 目標必須是原本屬於自己 Watch 的當值日');
   if(r.finalDutyState!=='Duty')issues.push('CR 目標目前必須為 Final Duty，不能選擇 Rota Off 或其他休假日');
   if(r.rotaMatch.length)issues.push('CR 目標不能是原本的 Rota Off');
   const crDsoa=r.appliedOverrides.find(o=>o.type==='dsoa'&&o.source==='CR');
   if(r.appliedOverrides.some(o=>o.type!=='alarm-off'&&o.id!==crDsoa?.id&&!(o.type==='time-off'&&o.parentWorkItemId===crDsoa?.id)))issues.push('CR 目標已有排班修改，請先處理衝突');
  }catch(e){issues.push((e as Error).message);}return issues;
 }
 conflicts(op:ManualOverride,profile:UserProfile,existing:readonly ManualOverride[],enforceNewRules=true):DomainConflict[]{
  const conflicts:DomainConflict[]=[];
  const add=(reason:string,other:ManualOverride|null=null,dates=affectedDates(op))=>conflicts.push({dates,oldModification:op,currentModification:other,reason,options:['keep-current','undo-dependent-first','choose-other-date']});
  const dates=affectedDates(op);
  if(new Set(dates).size!==dates.length)add('同一操作的兩個日期必須不同');
  const active=existing.filter(isActive);
  for(const other of active){const overlap=affectedDates(other).filter(d=>dates.includes(d));if(!overlap.length)continue;
   if(op.type==='alarm-off'&&other.type==='alarm-off')add('已有有效 Alarm Off',other,overlap);
   else if(op.type==='sick-leave'&&other.type==='sick-leave')add('當日已記錄 Sick Leave',other,overlap);
   else if(op.type==='vacation'&&other.type==='vacation'&&op.workItemId===other.workItemId)add('此工作已有 Vacation',other,overlap);
   else if(op.type==='dsoa'&&other.type==='dsoa')add('同日最多一筆 DSOA',other,overlap);
   else if(op.type==='special-duty'&&other.type==='special-duty')add('同日已有 Special Duty',other,overlap);
   else if(op.type==='special-duty'||other.type==='special-duty'){
    const change=op.type==='special-duty'?other:op;
    const offDates=overlap.filter(date=>dutyEffect(change,date)==='Off');
    if(offDates.length)add('Special Duty 與這些日期的換更休假安排有衝突',other,offDates);
   }else if(dutyEffect(op,overlap[0])!==undefined&&dutyEffect(other,overlap[0])!==undefined)add('同日已有 Duty 修改，不能重複或覆蓋',other,overlap);
  }
  try {
   if(enforceNewRules)for(const issue of operationRuleIssues(op))add(issue);
   const get=(date:DateKey)=>this.resolve(date,profile,active.filter(o=>!affectedDates(o).some(d=>dates.includes(d))));
   if(op.type==='change-duty'){
    const source=get(op.sourceDate),target=get(op.targetDate);
    if(op.counterpartyTeam===profile.team||target.base.dutyTeam!==op.counterpartyTeam)add('CD 必須換至另外一隊的當值日');
    if(source.systemState!=='Duty'||target.systemState!=='Off')add('CD 要求原日 System Duty、換去日 System Off');
   }else if(op.type==='rota-swap'){
    const source=get(op.originalRotaOffDate),target=get(op.newRotaOffDate);
    if(!source.rotaMatch.includes(op.rotaSlot)||target.systemState!=='Duty')add('CR 原日須命中指定 Rota，目標須為本隊正常 System Duty');
    if(enforceNewRules)for(const reason of this.crTargetIssues(op.originalRotaOffDate,op.newRotaOffDate,profile,active))add(reason);
   }else if(op.type==='special-duty'){
    workInterval(specialDutyWork(op));
    if(!op.dutyType?.trim())add('Special Duty 必須填寫類型');
   }else if(op.type==='dsoa'){
    const r=this.resolve(op.date,profile,active);
    const source=resolvedDsoaSource(r,this.base);
    // Older releases allowed 正 R DSOA on XR. Keep saved records valid during unrelated edits.
    const existingXrDsoa=!enforceNewRules&&op.source==='正 R'&&r.appliedOverrides.some(other=>
     other.type==='rota-swap'&&other.originalRotaOffDate===r.date&&r.rotaMatch.includes(other.rotaSlot));
    if((!source||source!==op.source)&&!existingXrDsoa)add('DSOA 只適用於正 R、First Off、Second Off 或 CR 換到的休假日。XR 不適用。');
    interval(op.date,op.startTime,op.endTime,op.endNextDay);
   }else if(op.type==='sick-leave'){
    const day=this.resolve(op.date,profile,active.filter(x=>x.type!=='sick-leave'));
    if(!day.effectiveWorkItems.some(w=>w.kind==='normalDuty'||w.kind==='specialDuty'))
     add('Sick Leave 只適用於有 Duty 或 Special Duty 的日期');
   }else if(op.type==='vacation'){
    const day=this.resolve(op.date,profile,active.filter(x=>x.type!=='vacation'));
    const parent=day.effectiveWorkItems.find(w=>w.id===op.workItemId&&w.kind!=='dsoa');
    const leave=vacationWindow(op);
    if(!parent)add('Vacation 只適用於當日的 Duty 或 Special Duty');
    else{
     const work=workInterval(parent);
     if(op.period==='custom'&&(leave.start<work.start||leave.end>work.end))
      add('自訂 Vacation 必須在所選工作的當值時段內，並且不超過 24 小時');
     else if(!wholeShiftVacation(parent,op)&&(leave.start>=work.end||leave.end<=work.start))add('所選 Vacation 時段與當值沒有重疊');
     if(op.eveningAlarm&&work.end<=leave.end)add('這段 Special Duty 在 21:00 後沒有當值');
    }
   }else if(op.type==='time-off'){
    // A pre-existing orphan is retained for review. It cannot veto unrelated changes.
    if(!enforceNewRules&&!this.supportsTimeOff(op,profile,active))return conflicts;
    if(op.dailyRange){
     if(!this.supportsTimeOff(op,profile,active))add('所選範圍內沒有每日固定時段的 Special Duty 當值時數');
    }else{
     const r=this.resolve(op.date,profile,active.filter(x=>x.type!=='time-off'));
     const parent=r.effectiveWorkItems.find(w=>w.id===op.parentWorkItemId);
     if(!parent)add('Time-off 的 parent work item 不存在');
     else validateTimeOffAgainstWork(op,parent);
    }
    for(const other of active){
     if(other.type!=='time-off'||other.id===op.id||!sameTimeOffWork(other,op)||timeOffPurpose(other)!==timeOffPurpose(op))continue;
     if(timeOffOverlap(op,other,this,profile,active))add('同一工作項目的 Time-off 時段不可重疊',other);
    }
   }else get(op.date);
  }catch(error){add((error as Error).message);}
  return conflicts;
 }
}

// Normal days need only local operations. Daily credits may consult several
// sessions and continuous work can be split by leave on another day.
export function resolveScheduleDays(resolver:FinalScheduleResolver,dates:readonly DateKey[],profile:UserProfile,ops:readonly ManualOverride[]){
 const byDate=new Map<DateKey,ManualOverride[]>();
 const active=ops.filter(isActive);
 for(const op of active){
  for(const date of affectedDates(op)){
   const items=byDate.get(date);
   if(items)items.push(op);else byDate.set(date,[op]);
  }
 }
 return dates.map(date=>{
  const local=byDate.get(date)??[];
  const linked=local.some(o=>(o.type==='time-off'&&o.dailyRange)||
   (o.type==='special-duty'&&o.pattern!=='daily'&&o.endDate&&o.endDate!==o.date));
  return resolver.resolve(date,profile,linked?active:local);
 });
}
