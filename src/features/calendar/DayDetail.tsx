import {statLabel} from '../../domain/schedule/display';
import {useAlarmAvailability} from '../../app/alarmAvailability';
import {customEventDisplay,type CustomEventNote} from '../../domain/schedule/customEvents';
import {vacationDetails} from '../../domain/schedule/vacation';
import {HistoryList} from '../records/HistoryList';
import {canUndoHistory,historyDateSummary} from '../../domain/history';
import {affectedDates} from '../../domain/schedule/finalSchedule';
import {operationRuleIssues} from '../../domain/schedule/cycle';
import {useEffect,useRef,useState} from 'react';
import type {DomainConflict,HistoryEntry,ManualOverride,Note,OperationResult} from '../../domain/types';
import type {CalendarSnapshot} from '../../services/calendar';
import {dayActions,matchedRotaLabels,operationLabels,reasonLabels,type CalendarDay,type DayAction} from '../../domain/schedule/calendarView';
import {builtinSounds} from '../../domain/alarms';
import {useConfirmation} from '../settings/components';
import {ConflictPanel} from './ModificationForm';
import {activeTimeOffs,formatDuration,mealStatus,timeOffLabel,timeOffSpan,countedTimeOffMinutes,workInterval,workWarningsAround} from '../../domain/schedule/work';
import {finalScheduleResolver,holidayProvider} from '../../services/schedule';
import {getEffectiveAlarmOccurrences} from '../../domain/alarmRuntime/occurrences';
import type {RuntimeView} from '../../services/alarmRuntime/engine';
const alarmTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',hour:'2-digit',minute:'2-digit',hour12:false});
const alarmStatuses={missed:'已錯過',stopped:'已停止',snoozed:'稍後再響',ringing:'響鬧中'} as const;
export function DayDetail({day,snapshot,runtimeView,onBack,onAction,onCustom,onDisableAlarm,onCancelAlarm,onCancelVacation,onPreviewCancelVacation,onUndo,onPreviewUndo,onRenameSpecial,onSaveNote,onDeleteNote}:{day:CalendarDay;snapshot:CalendarSnapshot;runtimeView?:RuntimeView;onBack:()=>void;onAction:(action:DayAction)=>void;onCustom?:(event?:CustomEventNote)=>void;onDisableAlarm:()=>Promise<DomainConflict[]|undefined>;onPreviewCancelVacation?:(id:string)=>Promise<OperationResult>;onCancelVacation?:(id:string)=>Promise<DomainConflict[]|undefined>;onCancelAlarm:(op:ManualOverride)=>Promise<DomainConflict[]|undefined>;onUndo:(h:HistoryEntry)=>Promise<DomainConflict[]|undefined>;onPreviewUndo?:(h:HistoryEntry)=>Promise<OperationResult>;onRenameSpecial?:(id:string,name:string)=>Promise<void>;onSaveNote:(content:string,id?:string,kind?:Note['kind'])=>Promise<void>;onDeleteNote:(id:string)=>Promise<void>}){
 const title=useRef<HTMLHeadingElement>(null);useEffect(()=>{title.current?.focus();},[day.date]);
 const [note,setNote]=useState(''),[noteId,setNoteId]=useState<string>(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[conflicts,setConflicts]=useState<DomainConflict[]>([]);const {confirm,dialog}=useConfirmation();
 const [rename,setRename]=useState<{id:string;name:string}>();
 const r=day.resolution;
 const {paused}=useAlarmAvailability();
 const activeOffs=r?activeTimeOffs(r):[];
 const alarmsPaused=snapshot.profile.globalAlarmState?.globallyPaused===true;
 const hasWork=Boolean(r?.effectiveWorkItems.length);
 const canToggleAlarm=hasWork||r?.alarmSuppressed;
 const occurrences=r&&!paused?getEffectiveAlarmOccurrences([r],snapshot.alarms,alarmsPaused):[];const history=snapshot.history.filter(h=>h.affectedDates.includes(day.date)).sort((a,b)=>(b.sequence??0)-(a.sequence??0));
 async function run(fn:()=>Promise<void|DomainConflict[]>){setBusy(true);setError('');setConflicts([]);try{const c=await fn();if(c)setConflicts(c);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function removeOperation(operation:ManualOverride,label:string,detail?:string){
  void run(async()=>{
   const entry=history.find(h=>h.operationId===operation.id&&h.operationType===operation.type&&canUndoHistory(h,snapshot.overrides));
   if(!entry)throw new Error('找不到這項修改的歷史紀錄，請重新載入後再試。');
   const result=await onPreviewUndo?.(entry);
   if(result&&!result.ok)return result.conflicts;
   const preview=result?.preview;
   const scope=historyDateSummary(preview?.affectedDates??affectedDates(operation));
   const message=[
    `刪除 ${scope} 的「${label}」？`,detail,
    preview?.restoredIds.length?`會恢復 ${preview.restoredIds.length} 筆相關紀錄。`:undefined,
    preview?.invalidatedIds.length?`會令 ${preview.invalidatedIds.length} 筆相關紀錄失效。`:undefined,
    ...new Set(preview?.warnings)
   ].filter(Boolean).join(' ');
   if(await confirm(message,`刪除 ${label}`))return onUndo(entry);
  });
 }
 const shiftChanges=r?.appliedOverrides.filter(op=>op.type==='change-duty'||op.type==='rota-swap')??[];
 const sickLeaves=r?.appliedOverrides.filter(op=>op.type==='sick-leave')??[];
 return <div className="day-detail"><button onClick={onBack}>← 返回月曆</button><h1 ref={title} tabIndex={-1}>{day.date}</h1><p>星期{'日一二三四五六'[day.weekday]}{r?.isPublicHoliday?` · 公眾假期${holidayProvider.get(day.date).holiday?.name?`：${holidayProvider.get(day.date).holiday?.name}`:''}`:''}</p>
 {r?<>
 <section><h2>實際工作與 Time-off</h2>{r.effectiveWorkItems.length?r.effectiveWorkItems.map(w=>{const offs=activeOffs.filter(o=>o.parentWorkItemId===w.id),meal=mealStatus(w,offs);return <article key={w.id}><h3>{w.kind==='dsoa'?'DSOA':w.kind==='specialDuty'?(r.appliedOverrides.find((o):o is Extract<ManualOverride,{type:'special-duty'}>=>o.type==='special-duty'&&o.id===w.sourceOperationId)?.dutyType||'Special Duty'):'Normal Duty'}</h3>{w.kind==='specialDuty'&&onRenameSpecial&&(rename&&rename.id===w.sourceOperationId?
 <form onSubmit={e=>{e.preventDefault();void run(async()=>{await onRenameSpecial(rename.id,rename.name);setRename(undefined);});}}>
 <label>Special Duty 名稱<input value={rename.name} onChange={e=>setRename({...rename,name:e.target.value})}/></label>
 <div className="actions"><button disabled={busy||!rename.name.trim()}>儲存名稱</button><button type="button" onClick={()=>setRename(undefined)}>取消</button></div></form>
 :<button onClick={()=>{const op=r.appliedOverrides.find(o=>o.type==='special-duty'&&o.id===w.sourceOperationId);if(op?.type==='special-duty')setRename({id:op.id,name:op.dutyType??''});}}>更改 Special Duty 名稱</button>)}<p>{w.endDate?`${w.date} ${w.startTime} – ${w.endDate} ${w.endTime}`:`${w.startTime}–${w.endNextDay?'翌日':''}${w.endTime}`} · {formatDuration(workInterval(w).minutes)}</p>{w.kind==='dsoa'&&<p>來源：{r.appliedOverrides.find(o=>o.id===w.id&&o.type==='dsoa')?.type==='dsoa'?(r.appliedOverrides.find(o=>o.id===w.id) as Extract<ManualOverride,{type:'dsoa'}>).source:''}</p>}{offs.map(o=><p key={o.id}>{statLabel(timeOffLabel(o))} {timeOffSpan(o)} · {formatDuration(countedTimeOffMinutes(o))} <button onClick={()=>onAction({kind:'time-off',label:`編輯 ${statLabel(timeOffLabel(o))}`,operationId:o.id})}>編輯</button><button disabled={busy} onClick={()=>{
   const remaining=offs.filter(x=>x.id!==o.id);
   const after=mealStatus(w,remaining);
   removeOperation(o,statLabel(timeOffLabel(o)),`${timeOffSpan(o)} · ${formatDuration(countedTimeOffMinutes(o))}。${meal.eligible!==after.eligible?(after.eligible?'會恢復飯數。':'今日沒有飯數。'):''}`);
  }}>刪除</button></p>)}{meal.applicable&&!meal.eligible&&<p className="warning">今日沒有飯數</p>}</article>;}):<p>沒有實際工作項目</p>}
 {activeOffs.filter(o=>o.dailyRange&&!r.effectiveWorkItems.some(w=>w.id===o.parentWorkItemId)).map(o=>
  <p key={o.id}>{statLabel(timeOffLabel(o))} {timeOffSpan(o)} · {formatDuration(countedTimeOffMinutes(o))}（其餘每日當值）
   <button disabled={busy} onClick={()=>removeOperation(o,statLabel(timeOffLabel(o)),timeOffSpan(o))}>刪除</button>
  </p>)}
 {workWarningsAround(finalScheduleResolver,snapshot.profile,snapshot.overrides,day.date).map((w,i)=><p className="warning" key={i}>{w.message}</p>)}{r.appliedOverrides.filter(o=>o.type==='dsoa'||o.type==='special-duty').map(op=>{
  const label=op.type==='dsoa'?'DSOA':'Special Duty';
  return <button key={op.id} disabled={busy} onClick={()=>removeOperation(op,label)}>刪除 {label}</button>;
 })}</section>
 </>:<section><h2>此年份暫未有已確認輪值資料</h2></section>}
 {!!r?.appliedOverrides.some(o=>o.type==='vacation')&&<section><h2>Vacation</h2>
 {r.appliedOverrides.map(op=>{
  if(op.type!=='vacation')return null;
  const period=vacationDetails(op);
  return <article key={op.id}><h3>{period.badge} · {period.label}</h3><p>{op.workItemId.startsWith('normal:')?'一般 Duty':'Special Duty'} · {period.start}–{period.overnight?'翌日 ':''}{period.end}</p>{onCancelVacation&&<button disabled={busy} onClick={()=>void run(async()=>{
   const result=await onPreviewCancelVacation?.(op.id);
   if(result&&!result.ok)return result.conflicts;
   const preview=result?.preview;
   const message=['刪除這段 Vacation 並恢復當值安排？',
    preview?.restoredIds.length?`會恢復 ${preview.restoredIds.length} 筆相關紀錄。`:undefined,
    preview?.invalidatedIds.length?`會令 ${preview.invalidatedIds.length} 筆相關紀錄失效。`:undefined,
    ...new Set(preview?.warnings)
   ].filter(Boolean).join(' ');
   if(await confirm(message,'刪除 Vacation'))return onCancelVacation(op.id);
  })}>刪除 Vacation</button>}</article>;
 })}
 </section>}
 {sickLeaves.length>0&&<section><h2>Sick Leave · Duty Off</h2>
  {sickLeaves.map(op=><button key={op.id} disabled={busy} onClick={()=>removeOperation(op,'Sick Leave',paused?'當值會按其餘安排重新計算。':'當值和鬧鐘會按其餘安排重新計算。')}>刪除 Sick Leave</button>)}
 </section>}
 {shiftChanges.length>0&&<section><h2>換更紀錄</h2>
  {shiftChanges.map(op=>{
   const label=operationLabels[op.type];
   const [from,to]=affectedDates(op);
   return <article key={op.id}>
    <p>{label} · {from} → {to}</p>
    <button disabled={busy} onClick={()=>removeOperation(op,label)}>刪除 {label}</button>
   </article>;
  })}
 </section>}
 {!!day.customEvents?.length&&<section><h2>自訂事項</h2>
  {day.customEvents.map(event=>{
   const {period,quantity}=customEventDisplay(event);
   return <article key={event.id}>
    <h3>{event.customEvent.name}</h3><p>{period} · {quantity}</p>
    {event.customEvent.note&&<p className="note-content">{event.customEvent.note}</p>}
    <div className="actions">
     {onCustom&&<button disabled={busy} onClick={()=>onCustom(event)}>編輯自訂事項</button>}
     <button disabled={busy} onClick={()=>void run(async()=>{
      if(await confirm('刪除這項自訂事項？','刪除自訂事項'))await onDeleteNote(event.id);
     })}>刪除自訂事項</button>
    </div>
   </article>;
  })}
 </section>}
 <section><h2>當日操作</h2><fieldset disabled={busy}><div className="actions">{r&&dayActions(r).filter(a=>a.kind!=='alarm-off').map(a=><button key={`${a.kind}-${a.slot}-${a.timeOffPurpose}-${a.operationId}`} onClick={()=>onAction(a)}>{a.label}</button>)}{onCustom&&<button onClick={()=>onCustom()}>自訂</button>}</div></fieldset></section>
 <section><h2>Notes</h2><fieldset disabled={busy}><label>當日備註<textarea value={note} onChange={e=>setNote(e.target.value)} rows={3}/></label><div className="actions"><button onClick={()=>void run(async()=>{await onSaveNote(note,noteId);setNote('');setNoteId(undefined);})}>{noteId?'儲存備註編輯':'新增備註'}</button>{noteId&&<button onClick={()=>{setNoteId(undefined);setNote('');}}>取消編輯</button>}</div>{day.notes.map((n:Note)=><article key={n.id}><p className="note-content">{n.content}</p><button onClick={()=>{setNoteId(n.id);setNote(n.content);}}>編輯備註</button><button onClick={()=>void run(async()=>{if(await confirm('刪除此條備註？排班、鬧鐘與 History 不受影響。','刪除備註')){await onDeleteNote(n.id);if(noteId===n.id){setNoteId(undefined);setNote('');}}})}>刪除備註</button></article>)}</fieldset><p className="muted">同日可有多條 Notes，不影響排班／鬧鐘，不寫入 History。</p></section>
 {r&&!paused&&<section className="day-alarms">
  <h2>當日鬧鐘{canToggleAlarm&&<span className="day-alarm-state" data-enabled={!r.alarmSuppressed}>{r.alarmSuppressed?'已關閉':alarmsPaused?'已暫停':occurrences.length?`開啟 · ${occurrences.length} 個`:'未設定'}</span>}</h2>
  {alarmsPaused?<p className="muted">所有鬧鐘已暫停</p>:occurrences.length?
   <ul className="day-alarm-list">{occurrences.map(o=>{
    const status=runtimeView?.records.find(record=>record.id===o.occurrenceId)?.status??
      runtimeView?.logs.find(log=>log.id===o.occurrenceId)?.status;
    const sound=builtinSounds.find(item=>item.id===o.sound.id)?.name??'系統鈴聲';
    return <li key={o.occurrenceId}>
     <strong><time dateTime={new Date(o.triggerDateTime).toISOString()}>{o.triggerDate!==day.date?'翌日 ':''}{alarmTime.format(o.triggerDateTime)}</time> · {o.alarmLabel}</strong>
     <span className="muted">{sound} · {o.vibration?'有震動':'無震動'}{status&&` · ${alarmStatuses[status]}`}</span>
    </li>;
   })}</ul>:!hasWork?<p className="muted">休假日沒有鬧鐘</p>:!r.alarmSuppressed&&<p className="muted">當日允許響鬧，暫無可用鬧鐘。</p>}
  {canToggleAlarm&&<button role="switch" className="day-alarm-toggle" aria-checked={!r.alarmSuppressed} aria-label="當日鬧鐘" disabled={busy}
   onClick={()=>void run(async()=>{
    if(r.alarmSuppressed){
     const op=r.appliedOverrides.find(o=>o.type==='alarm-off');
     if(op)return onCancelAlarm(op);
    }else if(await confirm('今日的當值鬧鐘將停用。','關閉當日鬧鐘'))return onDisableAlarm();
   })}>{r.alarmSuppressed?'開啟':'關閉'}</button>}
 </section>}
 <section><details className="day-history"><summary>當日歷史紀錄</summary><HistoryList history={history} overrides={snapshot.overrides} onPreviewUndo={onPreviewUndo} onUndo={onUndo}/></details></section>
 {r&&<section><details><summary>為甚麼是 {r.effectiveWorkItems.length?r.effectiveWorkItems.map(w=>w.kind==='dsoa'?'DSOA':w.kind==='specialDuty'?'Special Duty':'Duty').join(' + '):r.finalDutyState}？</summary>{r.holidayStatus==='unavailable'&&<p className="warning">公眾假期資料未核實</p>}<div className="state-chain"><div><small>Original · {r.base.dutyTeam}隊當值</small><b>{r.originalDutyState}</b></div><span>→</span><div><small>System · Rota {matchedRotaLabels(r,snapshot.profile).join(' / ')||'None'}</small><b>{r.systemState}</b></div><span>→</span><div><small>Final</small><b>{r.finalDutyState==='Off'&&r.effectiveWorkItems.some(w=>w.kind==='dsoa')?'DSOA':r.finalDutyState}</b></div></div>{day.doubleRotaWith.length>0&&<p>DR · 與 {day.doubleRotaWith.join('、')} 為相鄰本隊當值日的兩種 Rota 休假。</p>}<ol>{reasonLabels(r,snapshot.profile).map(reason=><li key={reason}>{reason}</li>)}</ol><h3>Rota 原始格位</h3>{r.rota.sourceCells.map(c=><p key={c.id}>{c.startDate}–{c.endDate}：{c.primary} / {c.secondary}</p>)}<h3>排班修改</h3>{r.appliedOverrides.length?r.appliedOverrides.map(o=><article key={o.id}>{operationRuleIssues(o).map(issue=><p className="warning" key={issue}>舊紀錄待核對：{issue}。原排班保留。</p>)}<p><b>{operationLabels[o.type]}</b> · {o.id}</p>{o.type==='change-duty'&&<p>{o.sourceDate} → {o.targetDate} · 對方 {o.counterpartyTeam}隊 {o.counterpartyName??''}</p>}{o.type==='rota-swap'&&<p>{o.originalRotaOffDate} → {o.newRotaOffDate} · Rota {o.rotaSlot==='primary'?'1':'2'} · {o.counterpartyNameOrId??''} {o.counterpartyRota??''}</p>}{o.type==='special-duty'&&<p>{o.dutyType} · 開始 {o.startTime??'09:00'} · {o.note??''}</p>}</article>):<p>無人工修改</p>}</details></section>}
 {error&&<p role="alert" className="warning">{error}</p>}{conflicts.length>0&&<ConflictPanel conflicts={conflicts} onKeep={()=>setConflicts([])}/>} {dialog}</div>;
}
