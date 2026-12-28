import {useAlarmAvailability} from '../../app/alarmAvailability';
import {CustomEventForm} from './CustomEventForm';
import type {CustomEventNote} from '../../domain/schedule/customEvents';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {Team} from '../../domain/types';
import type {DatabaseNamespace} from '../../storage/schema';
import {openAppDatabase} from '../../storage/db';
import {readCalendarSnapshot,previewModification,removeCalendarNote,saveCustomEvent,type CalendarSnapshot} from '../../services/calendar';
import {finalScheduleResolver} from '../../services/schedule';
import {changeOperation,renameSpecialDuty,saveNote} from '../../services/operations';
import {datesForYear} from '../../domain/schedule/projection';
import {buildMonthView,hongKongToday,moveMonth,swipeMonthDelta,type DayAction} from '../../domain/schedule/calendarView';
import {snapshotToken,type ModificationPlan} from '../../domain/schedule/modification';
import {DayDetail} from './DayDetail';
import type {RuntimeView} from '../../services/alarmRuntime/engine';
import {ModificationForm,Sheet} from './ModificationForm';
const legend=[['Duty','最終當值'],['Off','最終休假／休息'],['R 6 / R 6C','命中個人 Rota'],['DR','相鄰本隊當值日、兩種 Rota 自然形成的休假'],['CD','Change Duty'],['XR','原本的 Rota 休假已換走'],['CR','換更後的休假日'],['B1_9c','B 隊當值的 Rota 編號'],['Special','Special Duty'],['V','24 小時 Vacation'],['早半V','09:00–21:00 Vacation'],['夜半V','21:00–翌日 09:00 Vacation'],['自訂V','自訂 Vacation 時段'],['S','Sick Leave'],['自訂','當日有自訂事項'],['✎','當日有 Notes'],['紅色日期','星期六、星期日或公眾假期；不改排班']];
export function CalendarPage({space,onDataChanged,entry,runtimeView}:{space:DatabaseNamespace;onDataChanged:()=>Promise<void>;entry?:{date:string;detail:boolean};runtimeView:RuntimeView}){
 const {paused}=useAlarmAvailability();
 const [today]=useState(()=>hongKongToday());const [view,setView]=useState({year:Number((entry?.date??today).slice(0,4)),month:Number((entry?.date??today).slice(5,7))});
 const [snapshot,setSnapshot]=useState<CalendarSnapshot>(),[loading,setLoading]=useState(true),[error,setError]=useState(''),[selected,setSelected]=useState<string|undefined>(entry?.detail?entry.date:undefined),[action,setAction]=useState<DayAction>(),[picker,setPicker]=useState<'year'|'month'|'legend'|'date'>(),[yearDraft,setYearDraft]=useState(view.year),[jump,setJump]=useState('2027-01-01');
 const [showRotaCodes,setShowRotaCodes]=useState(false);
 const [rotaTeam,setRotaTeam]=useState<Team|'all'>('all');
 const gesture=useRef<{x:number;y:number;time:number}|undefined>(undefined),suppressClick=useRef(false),lastSelected=useRef<string|undefined>(undefined);
 async function withDb<T,>(fn:(db:Awaited<ReturnType<typeof openAppDatabase>>)=>Promise<T>){const db=await openAppDatabase(space);try{return await fn(db);}finally{db.close();}}
 async function refresh(){setLoading(true);setError('');try{setSnapshot(await withDb(readCalendarSnapshot));}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{let active=true;setLoading(true);setSnapshot(undefined);void withDb(readCalendarSnapshot).then(s=>{if(active)setSnapshot(s);}).catch(e=>{if(active)setError(String(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[space]);
 const model=useMemo(()=>{if(!snapshot)return;try{return {data:buildMonthView(finalScheduleResolver,snapshot.profile,snapshot.overrides,snapshot.notes,view.year,view.month,datesForYear(view.year))};}catch(e){return {error:(e as Error).message};}},[snapshot,view]);
 const month=model?.data;const day=month?.days.find(d=>d.date===selected);
 const viewedMonth=`${view.year}-${String(view.month).padStart(2,'0')}`;
 const isCurrentMonth=today.startsWith(viewedMonth);
 useEffect(()=>{if(!selected&&lastSelected.current){document.querySelector<HTMLButtonElement>(`button[data-date="${lastSelected.current}"]`)?.focus();}},[selected]);
 const grid=useRef<HTMLDivElement>(null);
 const slideDirection=useRef(0);
 useLayoutEffect(()=>{
  const direction=slideDirection.current;
  slideDirection.current=0;
  if(!direction||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const animation=grid.current?.animate([
   {transform:`translateX(${direction>0?'12%':'-12%'})`,opacity:0.65},
   {transform:'translateX(0)',opacity:1}
  ],{duration:200,easing:'ease-out'});
  return ()=>animation?.cancel();
 },[view.year,view.month]);
 function go(delta:number){
  const next=moveMonth(view.year,view.month,delta);
  if(next.year<1900||next.year>2100)return;
  slideDirection.current=delta;
  setSelected(undefined);
  setView(next);
 }
 const [customEditor,setCustomEditor]=useState<{event?:CustomEventNote}>();
 const [followupAction,setFollowupAction]=useState<DayAction>();
 async function changed(){await refresh();await onDataChanged();}
 async function commit(plan:ModificationPlan,claimAfterSave:boolean){
  const {result,parentWorkItemId}=await withDb(async db=>{
   const result=await changeOperation(db,plan.replaceIds.length?
    {kind:'replace',preserveExistingAlarm:paused,operation:plan.operation,replaceIds:plan.replaceIds,expectedToken:plan.token}:
    {kind:'add',operation:plan.operation,requirePreview:true,expectedToken:plan.token});
   const parentWorkItemId=result.ok&&claimAfterSave?(await db.get('history',result.historyId))?.operationId:undefined;
   return {result,parentWorkItemId};
  });
  if(result.ok){
   await changed();
   if(claimAfterSave){
    if(plan.operation.type==='special-duty')setAction({kind:'special-duty',label:'管理／取代 Special Duty',operationId:parentWorkItemId});
    setFollowupAction({kind:'time-off',label:'Claim Time-off（賺取）',timeOffPurpose:'earn',parentWorkItemId});
   }
  }else await refresh();
  return result;
 }
 return <main className="calendar-page">{!day&&<header className="calendar-header"><div><h1>輪值月曆</h1>{snapshot&&<p>{snapshot.profile.team}隊 · Rota {snapshot.profile.rota.primary} / {snapshot.profile.rota.secondary.number}{snapshot.profile.rota.secondary.suffix}</p>}</div>{month&&<button className="calendar-refresh" disabled={loading} onClick={()=>void refresh()}>重新整理</button>}</header>}
 {loading&&<p role="status">正在批次載入與解析月曆…</p>}{(error||model?.error)&&<section role="alert"><p>{error||model?.error}</p><button onClick={()=>void refresh()}>重新載入月資料</button></section>}
 {month&&snapshot&&(day?<DayDetail key={day.date} day={day} snapshot={snapshot} runtimeView={runtimeView} onBack={()=>{lastSelected.current=day.date;setSelected(undefined);}} onAction={setAction} onCustom={event=>setCustomEditor({event})} onDisableAlarm={async()=>{const r=await withDb(db=>changeOperation(db,{kind:'add',operation:{id:'day-alarm',type:'alarm-off',date:day.date,status:'active'},requirePreview:true,expectedToken:snapshotToken(snapshot)}));await changed();return r.ok?undefined:r.conflicts;}} onPreviewCancelVacation={id=>withDb(db=>changeOperation(db,{kind:'cancel-vacation',id,previewOnly:true,expectedToken:snapshotToken(snapshot)}))} onCancelVacation={async id=>{const r=await withDb(db=>changeOperation(db,{kind:'cancel-vacation',id,expectedToken:snapshotToken(snapshot)}));await changed();return r.ok?undefined:r.conflicts;}} onCancelAlarm={async op=>{const r=await withDb(db=>changeOperation(db,{kind:'cancel-alarm',id:op.id,expectedToken:snapshotToken(snapshot)}));await changed();return r.ok?undefined:r.conflicts;}} onPreviewUndo={h=>withDb(db=>changeOperation(db,{kind:'undo',historyId:h.id,previewOnly:true,expectedToken:snapshotToken(snapshot)}))} onUndo={async h=>{const r=await withDb(db=>changeOperation(db,{kind:'undo',historyId:h.id,expectedToken:snapshotToken(snapshot)}));await changed();return r.ok?undefined:r.conflicts;}} onRenameSpecial={async(id,name)=>{await withDb(db=>renameSpecialDuty(db,id,name));await changed();}} onSaveNote={async(content,id,kind)=>{await withDb(db=>saveNote(db,day.date,content,id,kind));await refresh();}} onDeleteNote={async id=>{await withDb(db=>removeCalendarNote(db,id));await refresh();}}/>:<>
 <section className="month-panel"><div className="month-heading"><button aria-label="上一月" onClick={()=>go(-1)}>‹</button><div><button className="month-title" onClick={()=>{setYearDraft(view.year);setPicker('year');}}>{view.year}年</button><button className="month-title" onClick={()=>setPicker('month')}>{view.month}月</button></div><button aria-label="下一月" onClick={()=>go(1)}>›</button></div>
 <div className="calendar-tools" role="group" aria-label="月曆工具">
  <button className="calendar-current-month" disabled={isCurrentMonth} onClick={()=>setView({year:Number(today.slice(0,4)),month:Number(today.slice(5,7))})}>本月</button>
  <button onClick={()=>{setJump(isCurrentMonth?today:`${viewedMonth}-01`);setPicker('date');}}>前往日期</button>
  <button onClick={()=>setPicker('legend')}>圖例</button>
  <button className="calendar-rota-toggle" aria-pressed={showRotaCodes} onClick={()=>setShowRotaCodes(visible=>!visible)}>其他 Rota</button>
 </div>
 {showRotaCodes&&<label className="calendar-rota-filter">顯示隊別
  <select aria-label="顯示 Rota 的隊別" value={rotaTeam} onChange={e=>setRotaTeam(e.target.value as typeof rotaTeam)}>
   <option value="all">全部隊別</option>{(['A','B','C'] as const).map(team=><option key={team} value={team}>{team} 隊</option>)}
  </select>
 </label>}
 {month.unsupported&&<div className="warning" role="status">此年份未有可用的輪值資料。<button onClick={()=>setView({year:2027,month:1})}>前往已確認的 2027 年</button></div>}{month.days.some(day=>day.resolution?.holidayStatus==='unavailable')&&<p className="warning">此月份的公眾假期資料未核實。</p>}
 <div ref={grid} className="calendar-grid" aria-label={`${view.year}年${view.month}月`} onTouchStart={e=>{if(e.touches.length===1){gesture.current={x:e.touches[0].clientX,y:e.touches[0].clientY,time:Date.now()};suppressClick.current=false;}else{gesture.current=undefined;}}} onTouchCancel={()=>{gesture.current=undefined;}} onTouchEnd={e=>{const start=gesture.current;gesture.current=undefined;if(start&&e.changedTouches.length){const t=e.changedTouches[0];const delta=swipeMonthDelta(t.clientX-start.x,t.clientY-start.y,Date.now()-start.time);if(delta){suppressClick.current=true;go(delta);}}}} onClickCapture={e=>{if(suppressClick.current){e.preventDefault();e.stopPropagation();suppressClick.current=false;}}}>
 {'日一二三四五六'.split('').map(w=><div className="weekday-label" key={w}>{w}</div>)}{Array.from({length:month.leading},(_,i)=><div className="empty-day" key={`empty-${i}`} aria-hidden="true"/>)}{month.days.map(d=>{
  const visibleRota=showRotaCodes&&d.resolution&&(rotaTeam==='all'||d.resolution.base.dutyTeam===rotaTeam)?d.rotaCodes:[];
  const state=d.resolution?.finalDutyState;
  const hasDsoa=d.resolution?.effectiveWorkItems.some(w=>w.kind==='dsoa');
  let label:string=state??'—';
  if(d.resolution&&state==='Off'){
   if(d.badges.includes('V')||d.badges.includes('S'))label='Duty Off';
   else if(hasDsoa)label='DSOA';
  }
  return <button key={d.date} data-date={d.date} aria-label={`${d.date} ${label} ${d.badges.join(' ')}${visibleRota.length?` Rota ${visibleRota.join(' ')}`:''}${d.notes.length?' 有備註':''}${d.resolution?.isPublicHoliday?' 公眾假期':''}`} className={`calendar-cell ${d.resolution?.effectiveWorkItems.length?'is-duty':'is-off'} ${d.date===today?'is-today':''}`} onClick={()=>setSelected(d.date)}><span className={d.redDate?'day-number red-date':'day-number'}>{d.day}</span><strong className="cell-state">{label}</strong><span className="cell-badges">{visibleRota.map(code=><span className="mini-badge rota-code-badge" key={code}>{code}</span>)}{d.badges.map(b=><span className="mini-badge" key={b}>{b}</span>)}{d.notes.length>0&&<span className="mini-badge" title="有 Notes">✎</span>}{d.resolution?.isPublicHoliday&&<span className="holiday-dot" title="公眾假期">假</span>}</span></button>;})}
 </div></section>
 </>)}
 {picker&&<Sheet title={picker==='legend'?'月曆圖例':picker==='date'?'前往指定日期':picker==='year'?'選擇年份':'選擇月份'} onClose={()=>setPicker(undefined)}>{picker==='date'?<form onSubmit={e=>{
  e.preventDefault();
  setView({year:Number(jump.slice(0,4)),month:Number(jump.slice(5,7))});
  setSelected(jump);
  setPicker(undefined);
 }}>
  <label>日期<input required type="date" min="1900-01-01" max="2100-12-31" value={jump} onChange={e=>setJump(e.target.value)}/></label>
  <button className="primary" type="submit">查看日期</button>
 </form>:picker==='legend'?<dl className="legend-list">{legend.map(([badge,meaning])=><div key={badge}><dt>{badge}</dt><dd>{meaning}</dd></div>)}</dl>:picker==='month'?<div className="picker-grid">{Array.from({length:12},(_,i)=><button key={i} onClick={()=>{setView({...view,month:i+1});setPicker(undefined);}}>{i+1}月</button>)}</div>:<><label>年份<input type="number" min={1900} max={2100} value={yearDraft} onChange={e=>setYearDraft(Number(e.target.value))}/></label><button disabled={!Number.isInteger(yearDraft)||yearDraft<1900||yearDraft>2100} onClick={()=>{setView({...view,year:yearDraft});setPicker(undefined);}}>前往年份</button><div className="picker-grid">{[2026,2027,2028,2029].map(y=><button key={y} onClick={()=>{setView({...view,year:y});setPicker(undefined);}}>{y}年</button>)}</div><p>2027 年為官方已核實資料。</p></>}</Sheet>}
 {customEditor&&day&&<CustomEventForm date={day.date} event={customEditor.event} onClose={()=>setCustomEditor(undefined)}
  onSave={async(draft,id)=>{await withDb(db=>saveCustomEvent(db,draft,id));await refresh();}}/>}
 {action&&day&&snapshot&&<ModificationForm key={`${day.date}-${action.kind}-${action.operationId??''}`} date={day.date} action={action} snapshot={snapshot} onAction={setFollowupAction} onClose={()=>{setFollowupAction(undefined);setAction(undefined);}} onPreview={(op,ids)=>withDb(db=>previewModification(db,op,ids,{preserveExistingAlarm:paused}))} onCommit={commit}/>}
 {followupAction&&day&&snapshot&&<ModificationForm key={`${day.date}-followup`} date={day.date} action={followupAction} snapshot={snapshot} onClose={()=>setFollowupAction(undefined)} onPreview={(op,ids)=>withDb(db=>previewModification(db,op,ids,{preserveExistingAlarm:paused}))} onCommit={commit}/>}

 </main>;
}
