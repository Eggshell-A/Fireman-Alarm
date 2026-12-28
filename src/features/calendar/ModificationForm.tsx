import {useAlarmAvailability} from '../../app/alarmAvailability';
import {vacationDetails,vacationPeriods,vacationWindow} from '../../domain/schedule/vacation';
import {datesForYear} from '../../domain/schedule/projection';
import {baseScheduleResolver,finalScheduleResolver} from '../../services/schedule';
import {dsoaAfterRotaSwapNotice,isRotaSwapOff,defaultClaimTimeOff,defaultDsoaPreset,resolvedDsoaSource,dsoaPresets,interval,formatDuration,specialDutyMinutes,timeOffSpan,timeOffLabel,timeOffPurpose,countedTimeOffMinutes,workInterval} from '../../domain/schedule/work';
import {actualRotaOff} from '../../domain/schedule/dashboard';
import {addDays} from '../../domain/clock';
import {getEffectiveAlarmOccurrences} from '../../domain/alarmRuntime/occurrences';
import {historyDateSummary} from '../../domain/history';
import {cycleFor} from '../../domain/schedule/cycle';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {AlarmConfig,DateKey,DomainConflict,FinalScheduleResolution,ManualOverride,RotaCode,Team,Vacation} from '../../domain/types';
import type {CalendarSnapshot} from '../../services/calendar';
import type {DayAction} from '../../domain/schedule/calendarView';
import {operationLabels} from '../../domain/schedule/calendarView';
import type {ModificationPlan,PlanResult} from '../../domain/schedule/modification';
import {SoundPreview} from '../alarm/SoundPreview';
import {builtinSounds,initialWorkAlarmMode} from '../../domain/alarms';
import {parseDateKey} from '../../domain/validation/date';
export function Sheet({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close();},[]);
 return <dialog ref={ref} className="calendar-sheet" aria-label={title} onCancel={e=>{e.preventDefault();onClose();}}><div className="sheet-heading"><h2>{title}</h2><button aria-label="關閉對話框" onClick={onClose}>關閉</button></div>{children}</dialog>;
}
export function ConflictPanel({conflicts,onKeep,onReplace}:{conflicts:DomainConflict[];onKeep:()=>void;onReplace?:(ids:string[])=>void}){
 const ids=[...new Set(conflicts.flatMap(c=>c.currentModification?[c.currentModification.id]:[]))];
 return <section className="conflict-panel" role="alert">
  <h3>未能儲存修改</h3>
  <ul>{conflicts.map((conflict,i)=><li key={i}>
   {conflict.dates.length>0&&<strong>{historyDateSummary(conflict.dates)} · </strong>}{conflict.reason}
   {conflict.currentModification&&`（${operationLabels[conflict.currentModification.type]}）`}
  </li>)}</ul>
  <div className="actions">
   <button onClick={onKeep}>保留現有紀錄</button>
   {onReplace&&ids.length>0&&<button onClick={()=>onReplace(ids)}>預覽取代</button>}
  </div>
 </section>;
}
const previewAlarmTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function previewPeriod(op:ManualOverride){
 switch(op.type){
  case 'change-duty':return `${op.sourceDate} → ${op.targetDate} · ${op.counterpartyTeam}隊 ${op.counterpartyName??''}`.trim();
  case 'rota-swap':return [`${op.originalRotaOffDate} → ${op.newRotaOffDate}`,`Rota ${op.rotaSlot==='primary'?'1':'2'}`,op.counterpartyNameOrId,op.counterpartyRota].filter(Boolean).join(' · ');
  case 'special-duty':{
   const range=op.endDate&&op.endDate!==op.date?`${op.date} 至 ${op.endDate}`:op.date;
   const times=op.pattern==='daily'||!op.endDate||op.endDate===op.date?
    `${range} · ${op.pattern==='daily'?'每日 ':''}${op.startTime??'09:00'}–${op.endNextDay?'翌日 ':''}${op.endTime??'09:00'}`:
    `${op.date} ${op.startTime} 至 ${op.endDate} ${op.endTime}`;
   return `${times} · ${formatDuration(specialDutyMinutes(op))}`;
  }
  case 'dsoa':return `${op.date} · ${op.startTime}–${op.endNextDay?'翌日 ':''}${op.endTime} · ${formatDuration(interval(op.date,op.startTime,op.endTime,op.endNextDay).minutes)}`;
  case 'time-off':return `${op.date} · ${timeOffSpan(op)}`;
  case 'vacation':{
   const period=vacationDetails(op);
   return `${op.date} · ${period.label} · ${period.start}–${period.overnight?'翌日 ':''}${period.end}`;
  }
  default:return op.date;
 }
}
function previewDuty(r:FinalScheduleResolution){
 const kinds=[...new Set(r.effectiveWorkItems.map(w=>w.kind==='normalDuty'?'Duty':w.kind==='specialDuty'?'Special Duty':'DSOA'))];
 return kinds.join(' + ')||'Duty Off';
}
export function ModificationPreview({plan}:{plan:ModificationPlan}){
 const {paused}=useAlarmAvailability();
 const op=plan.operation;
 const label=op.type==='time-off'?timeOffLabel(op):op.type==='special-duty'?op.dutyType:operationLabels[op.type];
 const alarmTimes=(r:FinalScheduleResolution)=>paused?'':getEffectiveAlarmOccurrences([r],plan.alarms,plan.globallyPaused)
  .map(alarm=>`${alarm.triggerDate!==r.date?'翌日 ':''}${previewAlarmTime.format(alarm.triggerDateTime)}`).join('、')||'無';
 const changes=plan.rows.flatMap(({date,before,after})=>{
  const previousDuty=previewDuty(before),nextDuty=previewDuty(after);
  const previousAlarms=alarmTimes(before),nextAlarms=alarmTimes(after);
  const details=[
   previousDuty!==nextDuty?`${previousDuty} → ${nextDuty}`:undefined,
   previousAlarms!==nextAlarms?`鬧鐘 ${previousAlarms} → ${nextAlarms}`:undefined
  ].filter(Boolean);
  return details.length?[{date,details}]:[];
 });
 const warnings=[...new Set(plan.warnings.map(w=>w.message))];
 const changesList=<ul>{changes.map(({date,details})=><li key={date}>{date} · {details.join(' · ')}</li>)}</ul>;
 const warningsList=<ul>{warnings.map(warning=><li key={warning}>{warning}</li>)}</ul>;
 return <section className="modification-preview">
  <h3>確認修改</h3>
  <p><strong>{label}</strong><br/>{previewPeriod(op)}</p>
  {!paused&&(op.type==='dsoa'||op.type==='special-duty')&&<p>活動鬧鐘　{plan.globallyPaused?'全部已暫停':
   getEffectiveAlarmOccurrences(plan.rows.map(r=>r.after),plan.alarms).filter(a=>a.sourceOperationId===op.id)
    .map(a=>`${a.triggerDate!==op.date?'翌日 ':''}${previewAlarmTime.format(a.triggerDateTime)}`).join('、')||'無'}</p>}
  {op.type==='time-off'&&<p><strong>{timeOffPurpose(op)==='earn'?'賺取':'扣減'} {formatDuration(countedTimeOffMinutes(op))}</strong>{op.dailyRange?' · 按每日當值時數計算':''}</p>}
  {op.type==='special-duty'&&op.recordUnit&&<p>統計按{op.recordUnit==='days'?'天數':'時數'}記錄</p>}
  {op.type==='dsoa'&&plan.rows.some(row=>row.date===op.date&&isRotaSwapOff(row.after))&&<p className="warning">{dsoaAfterRotaSwapNotice}</p>}
  {op.type==='dsoa'&&plan.rows.some(r=>actualRotaOff(r.before)&&!actualRotaOff(r.after))&&<p>當日不再計入 Rota 休假。</p>}
  {!paused&&op.type==='alarm-off'&&<p>關閉當日鬧鐘。</p>}
  {op.type==='sick-leave'&&<p>一般 Duty 和 Special Duty 改為休假，DSOA 照常。</p>}
  {changes.length>0&&(changes.length<=2?changesList:<details><summary>查看 {changes.length} 天的排班{!paused&&'及鬧鐘'}變更</summary>{changesList}</details>)}
  {plan.removed.length>0&&<p className="warning">取代 {plan.removed.length} 筆原有紀錄。</p>}
  {plan.invalidated.length>0&&<p className="warning">{plan.invalidated.length} 筆相關紀錄會失效。</p>}
  {warnings.length>0&&<div className="warning">{warnings.length<=2?warningsList:<details><summary>查看 {warnings.length} 項提醒</summary>{warningsList}</details>}</div>}
 </section>;
}
export function ModificationForm({date,action,snapshot,onClose,onAction,onPreview,onCommit}:{date:DateKey;action:DayAction;snapshot:CalendarSnapshot;onClose:()=>void;onAction?:(action:DayAction)=>void;onPreview:(op:ManualOverride,ids?:string[])=>Promise<PlanResult>;onCommit:(plan:ModificationPlan,claimAfterSave:boolean)=>Promise<{ok:boolean;conflicts?:DomainConflict[]}>}){
 const {paused}=useAlarmAvailability();
 const resolution=finalScheduleResolver.resolve(date,snapshot.profile,snapshot.overrides);
 const existing=resolution.appliedOverrides.find(o=>{
  if(o.type!==action.kind)return false;
  if(action.operationId)return o.id===action.operationId;
  if(o.type==='change-duty')return o.sourceDate===date;
  if(o.type==='rota-swap')return o.originalRotaOffDate===date;
  return o.type==='dsoa'||o.type==='alarm-off'||o.type==='sick-leave';
 });
 const [vacationPeriod,setVacationPeriod]=useState<Vacation['period']>(existing?.type==='vacation'?existing.period:'full');
 const [vacationStart,setVacationStart]=useState(existing?.type==='vacation'?existing.startTime??'09:00':'09:00');
 const [vacationEnd,setVacationEnd]=useState(existing?.type==='vacation'?existing.endTime??'17:00':'17:00');
 const [vacationOvernight,setVacationOvernight]=useState(existing?.type==='vacation'?existing.endNextDay??false:false);
 const [eveningEnabled,setEveningEnabled]=useState(existing?.type==='vacation'&&Boolean(existing.eveningAlarm));
 const [eveningTime,setEveningTime]=useState(existing?.type==='vacation'?existing.eveningAlarm?.time??'21:00':'21:00');
 const vacationTargets=action.kind==='vacation'?finalScheduleResolver.resolve(date,snapshot.profile,snapshot.overrides.filter(o=>o.type!=='vacation'))
  .effectiveWorkItems.filter(w=>w.kind!=='dsoa'&&(existing?.type==='vacation'?w.id===existing.workItemId:
   !resolution.appliedOverrides.some(o=>o.type==='vacation'&&o.workItemId===w.id))):[];
 const [vacationWorkId,setVacationWorkId]=useState(existing?.type==='vacation'?existing.workItemId:vacationTargets.find(w=>w.kind==='normalDuty')?.id??vacationTargets[0]?.id??'');
 const vacationWork=vacationTargets.find(w=>w.id===vacationWorkId);
 const eveningAvailable=vacationPeriod==='early'&&Boolean(vacationWork&&workInterval(vacationWork).end>vacationWindow({id:'draft',status:'active',type:'vacation',date,workItemId:vacationWork.id,period:'early'}).end);
 const [target,setTarget]=useState(existing?.type==='change-duty'?existing.targetDate:existing?.type==='rota-swap'?existing.newRotaOffDate:''),[team,setTeam]=useState<Team>(existing?.type==='change-duty'?existing.counterpartyTeam:(['A','B','C'] as Team[]).find(t=>t!==snapshot.profile.team)!),[name,setName]=useState(existing?.type==='change-duty'?existing.counterpartyName??'':existing?.type==='rota-swap'?existing.counterpartyNameOrId??'':''),[counterRota,setCounterRota]=useState(existing?.type==='rota-swap'?existing.counterpartyRota??'':''),[dutyType,setDutyType]=useState(existing?.type==='special-duty'?existing.dutyType??'':'訓練'),[note,setNote]=useState(existing?.type==='special-duty'?existing.note??'':'');
 const [specialEndDate,setSpecialEndDate]=useState<string>(existing?.type==='special-duty'?(existing.endDate??(existing.endNextDay?addDays(existing.date,1):existing.date)):addDays(date,1));
 const [pattern,setPattern]=useState(existing?.type==='special-duty'?existing.pattern??'continuous':'continuous');
 const [dailyOvernight,setDailyOvernight]=useState(existing?.type==='special-duty'&&existing.pattern==='daily'?existing.endNextDay??false:false);
 const [startTime,setStartTime]=useState(existing?.type==='special-duty'?existing.startTime??'09:00':'09:00');
 const dsoaSource=resolvedDsoaSource(resolution,baseScheduleResolver);
 const preset=dsoaSource?defaultDsoaPreset(dsoaSource):undefined;
 const [dsoaPreset,setDsoaPreset]=useState(existing?.type==='dsoa'?'custom':preset?.label??'custom');
 const [endTime,setEndTime]=useState(existing?.type==='dsoa'||existing?.type==='special-duty'?existing.endTime??'09:00':action.kind==='special-duty'?'09:00':preset?.endTime??'21:00');
 const [endNextDay,setEndNextDay]=useState(existing?.type==='dsoa'?existing.endNextDay:preset?.endNextDay??false);
 const [dsoaStart,setDsoaStart]=useState(existing?.type==='dsoa'?existing.startTime:preset?.startTime??'09:00');
 const claimableWork=resolution.effectiveWorkItems;
 function dailyActivity(work:typeof claimableWork[number]|undefined){
  if(!work?.sourceOperationId)return;
  const activity=resolution.appliedOverrides.find(o=>o.id===work.sourceOperationId);
  return activity?.type==='special-duty'&&activity.pattern==='daily'&&activity.endDate&&activity.endDate>activity.date?activity:undefined;
 }
 const firstWork=claimableWork.find(w=>w.id===action.parentWorkItemId)??claimableWork[0];
 const [parentId,setParentId]=useState(existing?.type==='time-off'?existing.parentWorkItemId:firstWork?.id??'');
 const [claim,setClaim]=useState(()=>existing?.type==='time-off'?existing:firstWork?timeDraft(firstWork,action.timeOffPurpose??'use'):{startTime:'',endTime:'',startNextDay:false,endNextDay:false,endDate:undefined});
 const selectedWork=claimableWork.find(w=>w.id===parentId);
 const daily=dailyActivity(selectedWork);
 const [dailyRange,setDailyRange]=useState(existing?.type==='time-off'?existing.dailyRange??false:action.timeOffPurpose==='earn'&&Boolean(dailyActivity(firstWork)));
 function endOfDailyActivity(){
  return daily?.endDate&&daily.endNextDay?addDays(daily.endDate,1):daily?.endDate;
 }
 const [purpose,setPurpose]=useState(existing?.type==='time-off'?timeOffPurpose(existing):action.timeOffPurpose??'use');
 function timeDraft(work:NonNullable<typeof firstWork>,kind:typeof purpose){
  const draft=defaultClaimTimeOff(work,date,true);
  const activity=dailyActivity(work);
  if(kind==='earn'&&activity?.endDate)return {...draft,endDate:activity.endNextDay?addDays(activity.endDate,1):activity.endDate,endNextDay:false};
  return draft;
 }
 const [recordUnit,setRecordUnit]=useState<'days'|'hours'>(existing?.type==='special-duty'?existing.recordUnit??'days':'days');
 const specialStartDate=existing?.type==='special-duty'?existing.date:date;
 const spansDates=specialEndDate>specialStartDate;
 const oldAlarm=existing?.type==='special-duty'||existing?.type==='dsoa'?existing.alarm:undefined;
 const [alarmMode,setAlarmMode]=useState<'none'|'existing-alarm'|'custom'>(initialWorkAlarmMode(oldAlarm)),[alarmId,setAlarmId]=useState(oldAlarm?.mode==='existing-alarm'?oldAlarm.alarmIds[0]??'':''),[time,setTime]=useState(oldAlarm?.mode==='custom'?oldAlarm.config.time:'06:15'),[sound,setSound]=useState(oldAlarm?.mode==='custom'?oldAlarm.config.ringtone.id:'chime'),[vibration,setVibration]=useState(oldAlarm?.mode==='custom'?oldAlarm.config.vibration:true);
 const [alarmDay,setAlarmDay]=useState<'same-day'|'next-day'>(oldAlarm?.mode!=='unconfigured'?oldAlarm?.day??'same-day':'same-day');
 const [claimAfterSave,setClaimAfterSave]=useState(false);
 const [plan,setPlan]=useState<ModificationPlan>(),[conflicts,setConflicts]=useState<DomainConflict[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 function operation():ManualOverride{
  const common={id:'preview-operation',status:'active' as const};
  if(action.kind==='sick-leave')return {...common,type:'sick-leave',date};
  if(action.kind==='vacation'){
   const eveningAlarm:AlarmConfig|undefined=paused?
    (eveningAvailable&&existing?.type==='vacation'?existing.eveningAlarm:undefined):eveningAvailable&&eveningEnabled?
    {id:`vacation-evening:${vacationWorkId}`,name:'晚更鬧鐘',time:eveningTime,enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1}:undefined;
   return {...common,type:'vacation',date,workItemId:vacationWorkId,period:vacationPeriod,...(vacationPeriod==='custom'?{startTime:vacationStart,endTime:vacationEnd,endNextDay:vacationOvernight}:{}),eveningAlarm};
  }
  if(action.kind==='change-duty')return {...common,type:action.kind,sourceDate:date,targetDate:parseDateKey(target),counterpartyTeam:team,counterpartyName:name.trim()||undefined};
  if(action.kind==='rota-swap')return {...common,type:action.kind,originalRotaOffDate:date,newRotaOffDate:parseDateKey(target),rotaSlot:action.slot!,counterpartyNameOrId:name.trim()||undefined,counterpartyRota:(counterRota.trim().toUpperCase()||undefined) as RotaCode|undefined};
  if(action.kind==='special-duty'){
   const config:AlarmConfig={id:'special-custom',name:`特殊當值 ${date}`,time,enabled:true,ringtone:{kind:'builtin',id:sound},vibration,snoozeMinutes:5,maxSnoozes:1};
   return {...common,type:action.kind,date:existing?.type==='special-duty'?existing.date:date,endDate:parseDateKey(specialEndDate),dutyType:dutyType.trim(),pattern,recordUnit:spansDates?recordUnit:undefined,note,startTime,endTime,endNextDay:pattern==='daily'&&dailyOvernight,alarm:paused?(oldAlarm??{mode:'unconfigured'}):alarmMode==='none'?{mode:'unconfigured'}:alarmMode==='custom'?{mode:'custom',config,day:'same-day'}:{mode:'existing-alarm',alarmIds:alarmId?[alarmId]:[],day:'same-day'}};
  }
  if(action.kind==='dsoa'){
   if(!dsoaSource)throw new Error('此日期不符合 DSOA 來源條件');
   const config:AlarmConfig={id:'dsoa-custom',name:`DSOA ${date}`,time,enabled:true,ringtone:{kind:'builtin',id:sound},vibration,snoozeMinutes:5,maxSnoozes:1};
   return {...common,type:'dsoa',date,source:dsoaSource,startTime:dsoaStart,endTime,endNextDay,...(paused?(oldAlarm?{alarm:oldAlarm}:{}):alarmMode==='none'?{}:{alarm:alarmMode==='custom'?{mode:'custom' as const,config,day:alarmDay}:{mode:'existing-alarm' as const,alarmIds:alarmId?[alarmId]:[],day:alarmDay}})};
  }
  if(action.kind==='time-off')return {...common,type:'time-off',purpose,dailyRange:purpose==='earn'&&Boolean(daily)&&dailyRange,date,parentWorkItemId:parentId,startTime:claim.startTime,endTime:claim.endTime,startNextDay:claim.startNextDay,endNextDay:claim.endNextDay,endDate:claim.endDate?parseDateKey(claim.endDate):undefined};
  return {...common,type:'alarm-off',date};
 }
 async function preview(ids:string[]=[]){setBusy(true);setError('');try{const result=await onPreview(operation(),ids.length?ids:existing?[existing.id]:[]);if(result.ok){setPlan(result);setConflicts([]);}else{setConflicts(result.conflicts);setPlan(undefined);}}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function save(){if(!plan)return;setBusy(true);try{const result=await onCommit(plan,claimAfterSave);if(result.ok){if(!claimAfterSave)onClose();}else{setPlan(undefined);setConflicts(result.conflicts??[]);}}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const cdChoices=[addDays(date,-1),addDays(date,1)].flatMap(d=>{try{return [{date:d,team:finalScheduleResolver.resolve(d,snapshot.profile).base.dutyTeam}];}catch{return [];}});
 const cycle=cycleFor(date);
 const cycleStart=cycle.start<'1900-01-01'?parseDateKey('1900-01-01'):cycle.start;
 const cycleEnd=cycle.end>'2100-12-31'?parseDateKey('2100-12-31'):cycle.end;
 const crChoicesByMonth=useMemo(()=>{
  const groups=new Map<string,{date:DateKey;label:string}[]>();
  if(action.kind!=='rota-swap')return groups;
  const overrides=snapshot.overrides.filter(op=>op.id!==existing?.id);
  const years=new Set([Number(cycleStart.slice(0,4)),Number(cycleEnd.slice(0,4))]);
  for(const candidate of [...years].flatMap(datesForYear)){
   if(candidate<cycleStart||candidate>cycleEnd||finalScheduleResolver.crTargetIssues(date,candidate,snapshot.profile,overrides).length)continue;
   const month=candidate.slice(0,7);
   const weekday='日一二三四五六'[new Date(`${candidate}T00:00:00Z`).getUTCDay()];
   const codes=baseScheduleResolver.resolve(candidate,snapshot.profile.team).rota.sourceCells.map(cell=>`${cell.primary} / ${cell.secondary}`).join('、');
   const choice={date:candidate,label:`${candidate} · 星期${weekday} · Rota ${codes}`};
   const choices=groups.get(month);
   if(choices)choices.push(choice);
   else groups.set(month,[choice]);
  }
  return groups;
 },[action.kind,cycleStart,cycleEnd,date,existing?.id,snapshot.overrides,snapshot.profile]);
 const slotLabel=action.slot==='primary'?snapshot.profile.rota.primary:`${snapshot.profile.rota.secondary.number}${snapshot.profile.rota.secondary.suffix}`;
 return <Sheet title={action.label} onClose={()=>{if(!busy)onClose();}}><fieldset disabled={busy}>{plan?<><ModificationPreview plan={plan}/>{claimAfterSave&&<p>儲存後設定 Claim Time-off。</p>}<div className="actions"><button onClick={()=>setPlan(undefined)}>返回修改</button><button className="primary" onClick={()=>void save()}>確認儲存{plan.replaceIds.length?'並取代':''}</button></div></>:<><p>原日期：<b>{existing?.type==='special-duty'?existing.date:date}</b></p>
 {action.kind==='change-duty'&&<><label>新的 Duty 日期<select value={target} onChange={e=>{setTarget(e.target.value);const choice=cdChoices.find(c=>c.date===e.target.value);if(choice)setTeam(choice.team);}}><option value="">選擇相鄰更份</option>{cdChoices.map(c=><option key={c.date} value={c.date}>{c.date} · {c.team}隊</option>)}</select></label><p>只可選前一天或後一天的其他隊別更份。未確認年份的日期不提供。</p><label>對方姓名（選填）<input value={name} onChange={e=>setName(e.target.value)}/></label></>}
 {action.kind==='rota-swap'&&<>
  <p>已選取你的 Rota {slotLabel}（Rota {action.slot==='primary'?'1':'2'}）。</p>
  <label>新的休假日期<select value={target} disabled={!crChoicesByMonth.size} onChange={e=>{setTarget(e.target.value);setCounterRota('');}}>
   <option value="">{crChoicesByMonth.size?'選擇可用的當值日':'同一 Cycle 沒有可交換的當值日'}</option>
   {[...crChoicesByMonth].map(([month,choices])=><optgroup key={month} label={`${month.slice(0,4)}年${Number(month.slice(5))}月`}>
    {choices.map(choice=><option key={choice.date} value={choice.date}>{choice.label}</option>)}
   </optgroup>)}
  </select></label>
  <label>對方姓名／編號（選填）<input value={name} onChange={e=>setName(e.target.value)}/></label>
  <label>對方 Rota<select value={counterRota} onChange={e=>setCounterRota(e.target.value)}><option value="">留空</option>{target&&finalScheduleResolver.resolve(target,snapshot.profile).rota.sourceCells.flatMap(c=>[c.primary,c.secondary]).filter((v,i,a)=>a.indexOf(v)===i).map(code=><option key={code} value={code}>{code}</option>)}</select></label>
  <p className="muted">請自行確認對方該日可交換。清單只列同一 Cycle（{cycleStart} 至 {cycleEnd}）內可選的本隊當值日。</p>
  {(cycleStart!==cycle.start||cycleEnd!==cycle.end)&&<p>僅能選擇 1900 至 2100 年內的日期。</p>}
 </>}
 {action.kind==='special-duty'&&<>
 <label>結束日期<input type="date" min={specialStartDate} value={specialEndDate} onChange={e=>{
  const end=e.target.value;
  setSpecialEndDate(end);
  if(end)setPattern(end>addDays(specialStartDate,1)?'daily':'continuous');
 }}/></label>
 <label>Duty 開始時間<input type="time" value={startTime} onChange={e=>setStartTime(e.target.value)}/></label>
 <label>結束時間<input type="time" value={endTime} onChange={e=>setEndTime(e.target.value)}/></label>
 <label>工作時間模式<select value={pattern} onChange={e=>setPattern(e.target.value as typeof pattern)}>
  <option value="continuous">連續計算</option><option value="daily">每日固定時段</option>
 </select></label>
 {pattern==='daily'&&<label className="check"><input type="checkbox" checked={dailyOvernight} onChange={e=>setDailyOvernight(e.target.checked)}/>每日翌日下班</label>}<label>Special Duty 名稱<input value={dutyType} onChange={e=>setDutyType(e.target.value)}/></label>{existing?.type==='special-duty'&&onAction&&<button type="button" onClick={()=>{
 const work=claimableWork.find(w=>w.sourceOperationId===existing.id);
 if(work)onAction({kind:'time-off',label:'Claim Time-off（賺取）',timeOffPurpose:'earn',parentWorkItemId:work.id});
 }}>Claim Time-off（賺取）</button>}{!existing&&<label className="check"><input type="checkbox" checked={claimAfterSave} onChange={e=>setClaimAfterSave(e.target.checked)}/>Claim Time-off（賺取，儲存後設定時段）</label>}{spansDates&&<label>跨日活動記錄方式<select value={recordUnit} onChange={e=>setRecordUnit(e.target.value as typeof recordUnit)}><option value="days">天數（涵蓋的日曆日期）</option><option value="hours">時數（實際時長）</option></select></label>}<label>備註（選填）<input value={note} onChange={e=>setNote(e.target.value)}/></label>
 {!paused&&<details className="special-duty-alarm"><summary>鬧鐘設定 · {alarmMode==='none'?'不設定':'已設定'}</summary><label>活動鬧鐘<select value={alarmMode} onChange={e=>setAlarmMode(e.target.value as typeof alarmMode)}><option value="none">不設定</option><option value="custom">自訂 Special Duty Alarm</option><option value="existing-alarm">明確選用現有鬧鐘設定</option></select></label>{alarmMode==='none'?null:alarmMode==='existing-alarm'?<><label>選擇一個鬧鐘<select value={alarmId} onChange={e=>setAlarmId(e.target.value)}><option value="">請選擇</option>{snapshot.alarms.map(a=><option key={a.id} value={a.id}>{a.time} · {a.name}{a.enabled?'':'（普通鬧鐘已關閉）'}</option>)}</select></label><p>此處明確選用其時間／聲音／震動設定；一般鬧鐘的啟用開關不控制此 Special Duty。</p></>:<><label>Special Alarm 時間<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label><label>Special Alarm 聲音<select value={sound} onChange={e=>setSound(e.target.value)}>{builtinSounds.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><label className="check"><input type="checkbox" checked={vibration} onChange={e=>setVibration(e.target.checked)}/>Special Alarm 震動</label></>}{alarmMode!=='none'&&<SoundPreview soundId={alarmMode==='custom'?sound:snapshot.alarms.find(alarm=>alarm.id===alarmId&&alarm.ringtone.kind==='builtin')?.ringtone.id}/>}
 <p>貪睡：5 分鐘，只可使用一次。Special Duty 不自動套用一般鬧鐘。</p></details>}</>}
 {action.kind==='dsoa'&&<>{isRotaSwapOff(resolution)&&<p className="warning">{dsoaAfterRotaSwapNotice}</p>}<p>來源：{dsoaSource??'不符合條件'}{dsoaSource!=='CR'&&<> · 原始 {resolution.originalDutyState} · Rota {resolution.rotaMatch.join(' / ')||'無'}</>}</p><label>DSOA 時段<select value={dsoaPreset} onChange={e=>{setDsoaPreset(e.target.value);const p=dsoaSource&&dsoaPresets(dsoaSource).find(x=>x.label===e.target.value);if(p){setDsoaStart(p.startTime);setEndTime(p.endTime);setEndNextDay(p.endNextDay);}}}><option value="custom">自訂時間</option>{dsoaSource&&dsoaPresets(dsoaSource).map(p=><option key={p.label}>{p.label}</option>)}</select></label><label>開始<input type="time" step={60} value={dsoaStart} onChange={e=>{setDsoaPreset('custom');setDsoaStart(e.target.value);}}/></label><label>結束<input type="time" step={60} value={endTime} onChange={e=>{setDsoaPreset('custom');setEndTime(e.target.value);}}/></label><label className="check"><input type="checkbox" checked={endNextDay} onChange={e=>{setDsoaPreset('custom');setEndNextDay(e.target.checked);}}/>翌日結束</label>
 {!paused&&<><label>DSOA Alarm<select value={alarmMode} onChange={e=>setAlarmMode(e.target.value as typeof alarmMode)}><option value="none">不設定</option><option value="existing-alarm">引用現有鬧鐘</option><option value="custom">自訂鬧鐘</option></select></label>{alarmMode==='existing-alarm'&&<label>現有鬧鐘<select value={alarmId} onChange={e=>setAlarmId(e.target.value)}><option value="">選擇鬧鐘</option>{snapshot.alarms.map(a=><option key={a.id} value={a.id}>{a.time} · {a.name}</option>)}</select></label>}{alarmMode==='custom'&&<><label>時間<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label><label>聲音<select value={sound} onChange={e=>setSound(e.target.value)}>{builtinSounds.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><label className="check"><input type="checkbox" checked={vibration} onChange={e=>setVibration(e.target.checked)}/>震動</label></>}</>}</>}
 {!paused&&action.kind==='dsoa'&&alarmMode!=='none'&&<SoundPreview soundId={alarmMode==='custom'?sound:snapshot.alarms.find(alarm=>alarm.id===alarmId&&alarm.ringtone.kind==='builtin')?.ringtone.id}/>}
 {!paused&&(action.kind==='special-duty'||action.kind==='dsoa')&&alarmMode!=='none'&&<>{action.kind==='dsoa'&&<label>鬧鐘日期<select value={alarmDay} onChange={e=>setAlarmDay(e.target.value as 'same-day'|'next-day')}><option value="same-day">當日</option><option value="next-day">翌日</option></select></label>}</>}
 {action.kind==='time-off'&&<><label>用途<select value={purpose} onChange={e=>{const kind=e.target.value as typeof purpose;setPurpose(kind);const work=claimableWork.find(w=>w.id===parentId);if(work&&existing?.type!=='time-off'){setClaim(timeDraft(work,kind));setDailyRange(kind==='earn'&&Boolean(dailyActivity(work)));}}}><option value="earn">Claim Time-off · 賺取</option><option value="use">Time-off · 扣減（使用短假）</option></select></label><label>所屬工作項目<select value={parentId} onChange={e=>{const work=claimableWork.find(w=>w.id===e.target.value);setParentId(e.target.value);if(work){setClaim(timeDraft(work,purpose));setDailyRange(purpose==='earn'&&Boolean(dailyActivity(work)));}}}><option value="">選擇工作項目</option>{claimableWork.map(w=><option key={w.id} value={w.id}>{w.kind} · {w.startTime}–{w.endNextDay?'翌日':''}{w.endTime}</option>)}</select></label><label>開始<input type="time" step={60} value={claim.startTime} onChange={e=>setClaim({...claim,startTime:e.target.value})}/></label><label className="check"><input type="checkbox" checked={claim.startNextDay} onChange={e=>setClaim({...claim,startNextDay:e.target.checked})}/>翌日開始</label><label>結束<input type="time" step={60} value={claim.endTime} onChange={e=>setClaim({...claim,endTime:e.target.value})}/></label>{purpose==='earn'?
 <>{daily&&<label className="check"><input type="checkbox" checked={dailyRange} onChange={e=>{
  const enabled=e.target.checked;setDailyRange(enabled);
  if(selectedWork)setClaim(enabled?{...defaultClaimTimeOff(selectedWork,date),endDate:endOfDailyActivity(),endNextDay:false}:defaultClaimTimeOff(selectedWork,date));
 }}/>跨日申領，只計每日當值時數</label>}{selectedWork?.kind==='specialDuty'&&selectedWork.endDate&&selectedWork.endDate>selectedWork.date&&
  <button type="button" onClick={()=>setClaim(defaultClaimTimeOff(selectedWork,date,true))}>填入至活動結束</button>}
 <label>申領結束日期<input type="date" min={date} value={claim.endDate??(claim.endNextDay?addDays(date,1):date)} onChange={e=>setClaim({...claim,endDate:e.target.value as DateKey,endNextDay:false})}/></label></>:
 <>{selectedWork?.endDate&&selectedWork.endDate>selectedWork.date?
  <label>扣減結束日期<input type="date" min={date} max={selectedWork.endDate} value={claim.endDate??(claim.endNextDay?addDays(date,1):date)} onChange={e=>setClaim({...claim,endDate:e.target.value as DateKey,endNextDay:false})}/></label>:
  <label className="check"><input type="checkbox" checked={claim.endNextDay} onChange={e=>setClaim({...claim,endDate:undefined,endNextDay:e.target.checked})}/>翌日結束</label>}
  <p className="muted">扣減時段須完全在所選工作時段內，可使用整段當值時間。</p></>}</>}
 {action.kind==='vacation'&&<>
  <label>休假工作<select value={vacationWorkId} onChange={e=>setVacationWorkId(e.target.value)}>
   {vacationTargets.map(w=><option key={w.id} value={w.id}>{w.kind==='normalDuty'?'一般 Duty':snapshot.overrides.find((o):o is Extract<ManualOverride,{type:'special-duty'}>=>o.id===w.sourceOperationId&&o.type==='special-duty')?.dutyType??'Special Duty'}</option>)}
  </select></label>
  <label>Vacation 時段<select value={vacationPeriod} onChange={e=>setVacationPeriod(e.target.value as Vacation['period'])}>
   {Object.entries(vacationPeriods).map(([value,period])=><option key={value} value={value}>{period.label} · {period.start}–{period.overnight?'翌日 ':''}{period.end}</option>)}<option value="custom">自訂時段</option>
  </select></label>
  {vacationPeriod==='custom'&&<>
   <label>Vacation 開始<input type="time" value={vacationStart} onChange={e=>setVacationStart(e.target.value)}/></label>
   <label>Vacation 結束<input type="time" value={vacationEnd} onChange={e=>setVacationEnd(e.target.value)}/></label>
   <label className="check"><input type="checkbox" checked={vacationOvernight} onChange={e=>setVacationOvernight(e.target.checked)}/>翌日結束</label>
   <p className="muted">最長 24 小時，並須在所選工作的當值時段內。</p>
  </>}
  {!paused&&eveningAvailable&&<>
   <label className="check"><input type="checkbox" checked={eveningEnabled} onChange={e=>setEveningEnabled(e.target.checked)}/>設定晚更鬧鐘</label>
   {eveningEnabled&&<label>晚更鬧鐘時間<input type="time" value={eveningTime} min="09:00" max="21:00" onChange={e=>setEveningTime(e.target.value)}/></label>}
  </>}
 </>}
 {action.kind==='sick-leave'&&<p>確認後，當日的一般 Duty 和 Special Duty 會改為 Duty Off{!paused&&'，並取消相關鬧鐘'}。DSOA 照常安排。</p>}
 {action.kind==='alarm-off'&&<p className="warning">這不會把當日改成休假，只會停用該日所有上班鬧鐘資格，包括 Special Duty 鬧鐘。</p>}
 <button className="primary" onClick={()=>void preview()}>預覽修改</button>{conflicts.length>0&&<ConflictPanel conflicts={conflicts} onKeep={onClose} onReplace={ids=>void preview(ids)}/>}</>}
 </fieldset>{busy&&<p role="status">正在驗證與儲存…</p>}{error&&<p className="warning" role="alert">{error}</p>}</Sheet>;
}
