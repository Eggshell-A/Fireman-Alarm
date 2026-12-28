import {specialDetail,statLabel} from '../../domain/schedule/display';
import {timeOffLabel} from '../../domain/schedule/work';
import {useAlarmAvailability} from '../../app/alarmAvailability';
import {vacationDetails} from '../../domain/schedule/vacation';
import {useState} from 'react';
import type {DomainConflict,HistoryEntry,ManualOverride,OperationResult} from '../../domain/types';
import {canUndoHistory,historyDateSummary,historyLabel,historyRows,historyStatus,sortedHistory} from '../../domain/history';
import {useConfirmation} from '../settings/components';
import {ConflictPanel} from '../calendar/ModificationForm';
import {formatDuration,interval,countedTimeOffMinutes,timeOffSpan} from '../../domain/schedule/work';
type HistoryListProps={history:HistoryEntry[];overrides:ManualOverride[];onUndo:(h:HistoryEntry)=>Promise<DomainConflict[]|undefined>;onPreviewUndo?:(h:HistoryEntry)=>Promise<OperationResult>};
export function HistoryList({history,overrides,onUndo,onPreviewUndo}:HistoryListProps){
 const {paused}=useAlarmAvailability();
 const {confirm,dialog}=useConfirmation();const [busy,setBusy]=useState(false),[error,setError]=useState(''),[conflicts,setConflicts]=useState<DomainConflict[]>([]);
 async function undo(h:HistoryEntry){
  setBusy(true);setError('');setConflicts([]);
  try{
   const result=await onPreviewUndo?.(h);
   if(result&&!result.ok){setConflicts(result.conflicts);return;}
   const preview=result?.preview;
   const dates=preview?.affectedDates??h.affectedDates;
   const rows=preview&&dates.length<=2?historyRows({...h,...preview}):[];
   const message=[
    `${historyLabel(h,overrides.find(o=>o.id===h.operationId))} · ${historyDateSummary(dates)}`,
    ...rows.filter(row=>row.before!==row.after).map(row=>`${row.date} ${row.before} → ${row.after}`),
    preview?.invalidatedIds.length?`${preview.invalidatedIds.length} 筆相關紀錄會失效`:undefined,
    preview?.restoredIds.length?`恢復 ${preview.restoredIds.length} 筆相關紀錄`:undefined,
    ...new Set(preview?.warnings)
   ].filter(Boolean).join('。');
   if(await confirm(message,'復原此修改'))setConflicts(await onUndo(h)??[]);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }

 return <div className="history-list">{!history.length?<p>尚未有操作紀錄。備註不會加入歷史紀錄。</p>:sortedHistory(history).map(h=>{const rows=historyRows(h),op=overrides.find(o=>o.id===h.operationId);const special=op?.type==='special-duty'?specialDetail(op):undefined;return <article className="history-item" key={h.id}><div className="history-heading"><strong>{statLabel(historyLabel(h,op))}{op?.type==='vacation'?' · '+vacationDetails(op).label:null}</strong><span className="mini-badge">{historyStatus(h,overrides)}</span></div><p>{h.affectedDates[0]}{h.affectedDates.length>1?` · 影響 ${h.affectedDates.length} 個日期`:''}{h.baseVerificationStatus==='projected'?' · 建立時為推算排班':''}</p><p>{rows[0]?.before} → {rows[0]?.after}{!paused&&rows[0]?.beforeAlarm!==rows[0]?.afterAlarm?` · 當日鬧鐘 ${rows[0]?.beforeAlarm} → ${rows[0]?.afterAlarm}`:''}</p><details><summary>查看修改詳情</summary>{rows.map(r=><div key={r.date}><h4>{r.date}</h4><p>{r.before} → {r.after}</p>{!paused&&<p>當日鬧鐘開關：{r.beforeAlarm??'未知'} → {r.afterAlarm??'未知'}</p>}<p>原原因：{r.beforeReasons.join(' · ')||'未有摘要'}</p><p>修改後原因：{r.afterReasons.join(' · ')||'未有摘要'}</p></div>)}{op?.type==='change-duty'&&<p>對方 {op.counterpartyTeam}隊 · {op.counterpartyName||'未填姓名'}</p>}{op?.type==='rota-swap'&&<p>CR · Rota {op.rotaSlot==='primary'?'1':'2'} · 對方 {op.counterpartyNameOrId||'未填'} {op.counterpartyRota??''}</p>}{special&&op?.type==='special-duty'&&<p>{special.title} · {special.period} · {special.quantity}{op.note&&' · '+op.note}</p>}{op?.type==='dsoa'&&<p>DSOA · {op.source} · {op.startTime}–{op.endNextDay?'翌日':''}{op.endTime} · {formatDuration(interval(op.date,op.startTime,op.endTime,op.endNextDay).minutes)}</p>}{op?.type==='time-off'&&<p>{statLabel(timeOffLabel(op))} · {timeOffSpan(op)} · {formatDuration(countedTimeOffMinutes(op))}</p>}{h.invalidatedByOperationId&&<p className="warning">已失效：{h.invalidationReason}</p>}{!!h.replacedOperationIds?.length&&<p>此操作曾取代 {h.replacedOperationIds.length} 筆舊修改；舊紀錄仍保留。</p>}<p>狀態：{historyStatus(h,overrides)}</p></details>{(!paused||!['alarm-off','cancel-alarm-off'].includes(h.operationType))&&canUndoHistory(h,overrides)&&<button disabled={busy} onClick={()=>void undo(h)}>復原此修改</button>}</article>;})}{error&&<p role="alert">{error}</p>}{conflicts.length>0&&<ConflictPanel conflicts={conflicts} onKeep={()=>setConflicts([])}/>} {dialog}</div>;
}

type HistoryKind=HistoryEntry['operationType'];
const historyCategories=[
 {title:'輪班及額外當值',types:['change-duty','rota-swap','special-duty','dsoa']},
 {title:'休假及 Time-off',types:['vacation','cancel-vacation','time-off','sick-leave']},
 {title:'鬧鐘設定',types:['alarm-off','cancel-alarm-off']},
 {title:'復原及其他',types:['undo']}
] satisfies {title:string;types:HistoryKind[]}[];
const historyPageSize=10;

function HistoryCategory({title,history,...props}:HistoryListProps&{title:string}){
 const [page,setPage]=useState(0);
 const pageCount=Math.ceil(history.length/historyPageSize);
 const currentPage=Math.min(page,pageCount-1);
 return <details className="history-category">
  <summary>{title} · {history.length} 筆</summary>
  <HistoryList {...props} history={history.slice(currentPage*historyPageSize,(currentPage+1)*historyPageSize)}/>
  {pageCount>1&&<div className="actions">
   <button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>上一頁</button>
   <span>第 {currentPage+1} / {pageCount} 頁</span>
   <button disabled={currentPage===pageCount-1} onClick={()=>setPage(currentPage+1)}>下一頁</button>
  </div>}
 </details>;
}
export function GroupedHistory({history,...props}:HistoryListProps){
 if(!history.length)return <HistoryList {...props} history={history}/>;
 const grouped=new Map(historyCategories.map(category=>[category.title,[] as HistoryEntry[]]));
 for(const entry of sortedHistory(history)){
  const category=historyCategories.find(item=>item.types.some(type=>type===entry.operationType));
  grouped.get(category?.title??'復原及其他')?.push(entry);
 }
 return <div className="history-categories">{[...grouped].map(([title,entries])=>entries.length?
  <HistoryCategory key={title} title={title} history={entries} {...props}/>:null)}</div>;
}
