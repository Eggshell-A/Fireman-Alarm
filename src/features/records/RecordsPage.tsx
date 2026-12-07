import {customEventDisplay,customEventsInRange,summarizeCustomEvents} from '../../domain/schedule/customEvents';
import {vacationDetails,vacationWindow} from '../../domain/schedule/vacation';
import {useEffect,useMemo,useState} from 'react';
import type {DatabaseNamespace} from '../../storage/schema';
import {openAppDatabase} from '../../storage/db';
import {readDashboardSnapshot} from '../../services/dashboard';
import {changeOperation} from '../../services/operations';
import {snapshotToken} from '../../domain/schedule/modification';
import {actualRotaOff,countsAsDutyDay,countsAsOffDay,countsSpecialDuty,doubleRotaGroups,effectiveOperations,rangeScheduleSummary} from '../../domain/schedule/dashboard';
import {hongKongToday,matchedRotaLabels,operationLabels} from '../../domain/schedule/calendarView';
import {datesForYear} from '../../domain/schedule/projection';
import {cycleFor} from '../../domain/schedule/cycle';
import {finalScheduleResolver} from '../../services/schedule';
import {GroupedHistory} from './HistoryList';
import type {RuntimeView} from '../../services/alarmRuntime/engine';
import {Sheet} from '../calendar/ModificationForm';
import {affectedDates} from '../../domain/schedule/finalSchedule';
import {formatDuration,hasRotaSwapDsoa,interval,countedTimeOffMinutes,timeOffLabel,timeOffSpan,specialDutyMinutes} from '../../domain/schedule/work';
import type {ManualOverride} from '../../domain/types';

type DetailLabel='Duty'|'Off'|'Rota'|'Vacation'|'Sick Leave'|'自訂'|'CD'|'CR'|'Special Duty'|'DSOA'|'Claim Time-off'|'Time-off';
type DetailRow={id:string;title:string;period:string;quantity?:string;note?:string};
function operationDetail(op:ManualOverride){
 if(op.type==='sick-leave')return {title:'Sick Leave',period:op.date};
 if(op.type==='vacation'){const period=vacationDetails(op);return {title:period.badge,period:`${op.date} · ${period.start}–${period.overnight?'翌日 ':''}${period.end}`,quantity:`${formatDuration(vacationWindow(op).minutes)}`};}
 if(op.type==='dsoa')return {title:op.source,period:`${op.date} · ${op.startTime}–${op.endNextDay?'翌日 ':''}${op.endTime}`,quantity:formatDuration(interval(op.date,op.startTime,op.endTime,op.endNextDay).minutes)};
 if(op.type==='time-off')return {title:timeOffLabel(op),period:`${op.date} · ${timeOffSpan(op)}`,quantity:formatDuration(countedTimeOffMinutes(op))};
 if(op.type!=='special-duty')return;
 const startTime=op.startTime??'09:00',endTime=op.endTime??startTime,endNextDay=op.endNextDay??true;
 const period=op.pattern==='daily'
  ?`${op.date} 至 ${op.endDate??op.date} · 每日 ${startTime}–${endNextDay?'翌日 ':''}${endTime}`
  :`${op.date} ${startTime} – ${op.endDate??(endNextDay?'翌日':'')} ${endTime}`;
 const quantity=op.recordUnit==='days'?`${affectedDates(op).length} 天`:formatDuration(specialDutyMinutes(op));
 return {title:op.dutyType||'Special Duty',period,quantity};
}
type Snapshot=Awaited<ReturnType<typeof readDashboardSnapshot>>;
const statisticsYears=Array.from({length:201},(_,i)=>1900+i);
export function RecordsPage({space,onDataChanged,runtimeView}:{space:DatabaseNamespace;onDataChanged:()=>Promise<void>;runtimeView:RuntimeView}){
 const [snapshot,setSnapshot]=useState<Snapshot>(),[error,setError]=useState(''),[tab,setTab]=useState('統計'),[mode,setMode]=useState('月'),[year,setYear]=useState(2027),[month,setMonth]=useState(Number(hongKongToday().slice(5,7))),[cycleDate,setCycleDate]=useState<string>(hongKongToday());
 useEffect(()=>{let active=true;void readDashboardSnapshot(space).then(s=>{if(active){setSnapshot(s);const today=s.demo?.today??hongKongToday();setYear(Number(today.slice(0,4)));setMonth(Number(today.slice(5,7)));setCycleDate(today);}}).catch(e=>{if(active)setError(String(e));});return()=>{active=false;};},[space]);
 async function refresh(){setSnapshot(await readDashboardSnapshot(space));await onDataChanged();}
 const result=useMemo(()=>{if(!snapshot)return;const cycle=cycleFor(cycleDate);const start=mode==='Cycle'?cycle.start:`${year}-${mode==='年'?'01':String(month).padStart(2,'0')}-01`,end=mode==='Cycle'?cycle.end:mode==='年'?`${year}-12-31`:`${year}-${String(month).padStart(2,'0')}-${new Date(Date.UTC(year,month,0)).getUTCDate()}`;
 try{const s=snapshot.schedule;const first=Number(start.slice(0,4)),last=Number(end.slice(0,4));const years=Array.from({length:last-first+3},(_,i)=>first+i-1).filter(y=>y>=1900&&y<=2100);const days=years.flatMap(datesForYear).map(d=>finalScheduleResolver.resolve(d,s.profile,s.overrides));const within=(date:string)=>date>=start&&date<=end;
 const subset=days.filter(day=>within(day.date));
 const groups=doubleRotaGroups(days);
 const active=effectiveOperations(days,s.overrides);
 const customEvents=customEventsInRange(s.notes,start,end);
 const dayRows:Partial<Record<DetailLabel,DetailRow[]>>={
  自訂:customEvents.map(event=>({id:event.id,title:event.customEvent.name,...customEventDisplay(event),note:event.customEvent.note})),
  Duty:subset.filter(countsAsDutyDay).map(d=>({id:d.date,title:hasRotaSwapDsoa(d)?'Duty · CR／DSOA':'Duty',period:d.date})),
  Off:subset.filter(countsAsOffDay).map(d=>({id:d.date,title:'Off',period:d.date})),
  Rota:subset.filter(actualRotaOff).map(d=>({
   id:d.date,title:matchedRotaLabels(d,s.profile).join(' / ')||'換假 Rota',period:d.date
  })),
 };
 const rows:Partial<Record<DetailLabel,DetailRow[]>>={...dayRows};
 const byDate=new Map<string,typeof days[number]>(days.map(d=>[d.date,d]));
 for(const op of active){
  let label:DetailLabel;
  let row;
  switch(op.type){
   case 'change-duty':
    if(!within(op.sourceDate)||byDate.get(op.sourceDate)?.finalDutyState!=='Off')continue;
    label='CD';row={title:operationLabels[op.type],period:`${op.sourceDate} → ${op.targetDate}`};break;
   case 'rota-swap':
    if(!within(op.newRotaOffDate)||byDate.get(op.newRotaOffDate)?.finalDutyState!=='Off')continue;
    label='CR';row={title:operationLabels[op.type],period:`${op.originalRotaOffDate} → ${op.newRotaOffDate}`};break;
   case 'alarm-off':continue;
   default:
    if(!within(op.date))continue;
    label=op.type==='sick-leave'?'Sick Leave':op.type==='vacation'?'Vacation':op.type==='special-duty'?'Special Duty':op.type==='dsoa'?'DSOA':timeOffLabel(op as Extract<ManualOverride,{type:'time-off'}>);
    if(op.type==='special-duty'&&!countsSpecialDuty(op,byDate))continue;
    row=operationDetail(op);
  }
  if(row)(rows[label]??=[]).push({...row,id:op.id});
 }
 for(const entries of Object.values(rows))entries.sort((a,b)=>a.period.localeCompare(b.period));
 return {stats:rangeScheduleSummary(days,s.overrides,start,end,groups),start,end,rows,customTotals:summarizeCustomEvents(customEvents),rotaPairs:groups.filter(g=>g.dates.some(within))};
 }catch(e){return {error:(e as Error).message};}
 },[snapshot,year,month,mode,cycleDate]);
 const [detail,setDetail]=useState<DetailLabel>();
 const detailRows=detail?result?.rows?.[detail]??[]:[];
 const stats=result?.stats;
 return <main className="records-page"><header><span className="eyebrow">消防輪值 · 紀錄</span><h1>紀錄與統計</h1><p>{space==='demo'?'Demo 隔離資料':'本機資料'} · 統計反映目前排班，歷史保留操作過程。</p></header><div role="tablist" aria-label="紀錄內容" className="record-tabs">{['統計','歷史紀錄','鬧鐘紀錄'].map(t=><button key={t} id={`tab-${t}`} role="tab" tabIndex={tab===t?0:-1} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const tabs=['統計','歷史紀錄','鬧鐘紀錄'];const current=tabs.indexOf(t);const next=e.key==='Home'?tabs[0]:e.key==='End'?tabs[tabs.length-1]:tabs[(current+(e.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length];setTab(next);document.getElementById(`tab-${next}`)?.focus();}}} aria-selected={tab===t} aria-controls="records-content" onClick={()=>setTab(t)}>{t}</button>)}</div>
 {error&&<p role="alert">{error}</p>}{!snapshot?<p role="status">正在讀取紀錄…</p>:<section id="records-content" role="tabpanel" aria-labelledby={`tab-${tab}`}>{tab==='統計'?<><h2>輪值統計</h2><div className="controls"><div className="record-tabs" aria-label="統計範圍">{['月','Cycle','年'].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}統計</button>)}</div>{mode!=='Cycle'&&<label>年份<select value={year} onChange={e=>setYear(Number(e.target.value))}>{statisticsYears.map(option=><option key={option} value={option}>{option}年</option>)}</select></label>}{mode==='月'&&<label>月份<select value={month} onChange={e=>setMonth(Number(e.target.value))}>{Array.from({length:12},(_,i)=><option value={i+1} key={i}>{i+1}月</option>)}</select></label>}{mode==='Cycle'&&<><button onClick={()=>setCycleDate(cycleFor(cycleDate).start===cycleDate?new Date(Date.parse(`${cycleDate}T00:00:00Z`)-108*86400000).toISOString().slice(0,10):new Date(Date.parse(`${cycleFor(cycleDate).start}T00:00:00Z`)-86400000).toISOString().slice(0,10))}>上一個 Cycle</button><button onClick={()=>setCycleDate(new Date(Date.parse(`${cycleFor(cycleDate).end}T00:00:00Z`)+86400000).toISOString().slice(0,10))}>下一個 Cycle</button></>}</div>{result?.error?<p role="alert">{result.error}</p>:stats&&<><h3>{mode==='Cycle'?`${result?.start?.replaceAll('-','/')}–${result?.end?.replaceAll('-','/')}`:`${year}年${mode==='月'?`${month}月`:''}`}</h3><div className="statistics-grid">{[['Duty',stats.dutyCount,'天'],['Off',stats.offCount,'天'],['Rota',stats.rotaCount,'天'],['CD',stats.cdCount,'次'],['CR',stats.swapCount,'次'],['Special Duty',stats.specialDutyCount,'次'],['Sick Leave',stats.sickLeaveCount,'天'],['自訂',result.rows?.自訂?.length??0,'項'],['Vacation',stats.vacationCount,`次 · ${formatDuration(stats.vacationHours*60)}`],['DSOA',stats.dsoaCount,`次 · ${Math.floor(stats.dsoaMinutes/60)} 小時 ${stats.dsoaMinutes%60} 分鐘`],['Claim Time-off',stats.claimTimeOffCount,`次 · ${formatDuration(stats.claimTimeOffMinutes)}`],['Time-off',stats.timeOffCount,`次 · ${Math.floor(stats.timeOffMinutes/60)} 小時 ${stats.timeOffMinutes%60} 分鐘`]].map(([label,n,unit])=>{
 const contents=<><span>{label}</span><strong>{n} <small>{unit}</small></strong></>;
 return <button className="statistic-card" aria-label={`查看 ${label} 詳情`} key={label} onClick={()=>setDetail(label as DetailLabel)}>{contents}</button>;
 })}</div><p className="muted">Rota 只計實際休假；DSOA 按原定時段計，Time-off 按每段計；跨午夜歸工作開始日。已失效／已撤銷操作不計。</p></>}</>:tab==='鬧鐘紀錄'?<><h2>鬧鐘紀錄</h2>{runtimeView.logs.length?runtimeView.logs.map(log=><article className="alarm-log" key={log.id}><h3>{log.occurrence.alarmLabel} · {log.status==='missed'?'錯過':log.status==='stopped'?'已停止':log.status==='snoozed'?'貪睡中':'正在響'}</h3><p>{log.occurrence.workType} · {log.occurrence.scheduleDate} · {log.occurrence.verificationStatus==='projected'?'推算排班':'已核實'} · {log.runtimeSource==='native-ios'?'iPhone':log.runtimeSource==='native-android'?'Android':'瀏覽器'}</p><p>原定：{new Date(log.scheduledTrigger).toLocaleString('zh-HK',{timeZone:'Asia/Hong_Kong'})}</p>{log.actualTriggerAt&&<p>實際響鈴：{new Date(log.actualTriggerAt).toLocaleString('zh-HK',{timeZone:'Asia/Hong_Kong'})}</p>}{log.stoppedAt&&<p>停止：{new Date(log.stoppedAt).toLocaleString('zh-HK',{timeZone:'Asia/Hong_Kong'})}</p>}{log.snoozeDueAt&&<p>貪睡再響：{new Date(log.snoozeDueAt).toLocaleString('zh-HK',{timeZone:'Asia/Hong_Kong'})}</p>}{log.snoozed&&<p>曾使用 5 分鐘貪睡</p>}</article>):<p>尚無鬧鐘紀錄。測試鬧鐘不會寫入此處。</p>}</>:<><h2>歷史紀錄</h2><GroupedHistory history={snapshot.schedule.history} overrides={snapshot.schedule.overrides} onPreviewUndo={async h=>{const db=await openAppDatabase(space);try{return await changeOperation(db,{kind:'undo',historyId:h.id,previewOnly:true,expectedToken:snapshotToken(snapshot.schedule)});}finally{db.close();}}} onUndo={async h=>{const db=await openAppDatabase(space);try{const r=await changeOperation(db,{kind:'undo',historyId:h.id,expectedToken:snapshotToken(snapshot.schedule)});await refresh();return r.ok?undefined:r.conflicts;}finally{db.close();}}}/></>}</section>}
 {detail&&result?.start&&result.end&&<Sheet title={`${detail} 詳情`} onClose={()=>setDetail(undefined)}>
 <p>{result.start} 至 {result.end}</p>
 {detail==='自訂'&&result.customTotals&&<p>按天數合計 {result.customTotals.days} 天 · 按時數合計 {formatDuration(result.customTotals.minutes)}</p>}
 {detail==='Rota'&&<h3>Rota 休假日期 · {detailRows.length} 天</h3>}
 {detailRows.length?detailRows.map(row=><article key={row.id}><h3>{row.title}</h3><p>{row.period}{row.quantity&&` · ${row.quantity}`}</p>{row.note&&<p className="note-content">{row.note}</p>}</article>):<p>此期間沒有紀錄。</p>}
 {detail==='Rota'&&<details><summary>Double Rota · {result.rotaPairs?.length??0} 組</summary>
 {result.rotaPairs?.length?result.rotaPairs.map(group=><p key={group.start}>{group.dates.join('、')}</p>):<p>此期間沒有 Double Rota。</p>}
 </details>}
 </Sheet>}</main>;
}
