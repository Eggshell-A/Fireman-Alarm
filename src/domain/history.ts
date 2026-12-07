import {timeOffLabel} from './schedule/work';
import type {HistoryEntry,ManualOverride} from './types';
import {operationLabels} from './schedule/calendarView';
export function historyLabel(h:HistoryEntry,operation?:ManualOverride){if(h.operationType==='time-off'&&operation?.type==='time-off')return timeOffLabel(operation);return h.operationType==='undo'?'復原修改':h.operationType==='cancel-alarm-off'?'取消 Alarm Off':h.operationType==='cancel-vacation'?'刪除 Vacation':operationLabels[h.operationType];}
export function historyStatus(h:HistoryEntry,ops:ManualOverride[]){
 if(h.replacedBy)return '已取代';
 if(h.reverted||h.undoStatus==='undone')return '已復原';
 if(h.invalidatedByOperationId)return '已失效';
 if(h.operationType==='undo')return '復原完成';
 if(h.operationType==='cancel-alarm-off')return '已取消單日抑制';
 if(h.operationType==='cancel-vacation')return '已刪除';
 return ops.find(o=>o.id===h.operationId)?.status==='active'?'生效中':ops.find(o=>o.id===h.operationId)?.status==='invalidated'?'已失效':'已取消';
}
export function canUndoHistory(h:HistoryEntry,ops:ManualOverride[]){
 if(h.replacedBy||h.reverted||h.undoStatus==='undone'||h.operationType==='undo')return false;
 const op=ops.find(o=>o.id===h.operationId);if(!op||op.replacedBy)return false;
 return h.operationType==='cancel-alarm-off'||h.operationType==='cancel-vacation'?op.status==='reverted':op.status==='active';
}
export function sortedHistory(history:HistoryEntry[]){return [...history].sort((a,b)=>a.sequence!==undefined&&b.sequence!==undefined?b.sequence-a.sequence:b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));}
export function historyDateSummary(dates:readonly string[]){
 const ordered=[...new Set(dates)].sort();
 return ordered.length<=2?ordered.join('、'):`${ordered[0]} 至 ${ordered.at(-1)}（${ordered.length} 天）`;
}
interface Summary {date:string;duty:string;works?:string[];alarmSuppressed:boolean;reasons:string[]}
function parseSummary(raw:string):Summary[]{try{const v:unknown=JSON.parse(raw);return Array.isArray(v)?v.filter((r):r is Summary=>!!r&&typeof r.date==='string'&&['Duty','Off'].includes(r.duty)&&Array.isArray(r.reasons)):[];}catch{return [];}}
export function reasonText(reason:string){
 if(reason==='base-duty')return '原始當值';if(reason==='base-off')return '原始休息';
 if(reason.startsWith('rota:'))return `Rota ${reason.endsWith('primary')?'1':'2'} 休假`;
 const type=reason.split(':')[0] as ManualOverride['type'];return operationLabels[type]??'原有排班規則';
}
export function historyRows(h:HistoryEntry){
 const before=parseSummary(h.beforeSummary),after=parseSummary(h.afterSummary);
 const label=(r:Summary|undefined)=>r?`${r.duty}${r.works?.includes('dsoa')?' + DSOA':''}`:'未有摘要';
 return h.affectedDates.map(date=>{const b=before.find(r=>r.date===date),a=after.find(r=>r.date===date);return {date,before:label(b),after:label(a),beforeAlarm:b?b.alarmSuppressed?'關閉':'開啟':undefined,afterAlarm:a?a.alarmSuppressed?'關閉':'開啟':undefined,beforeReasons:b?.reasons.map(reasonText)??[],afterReasons:a?.reasons.map(reasonText)??[]};});
}
