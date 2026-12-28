import {transferWorkReferences} from '../domain/schedule/workReferences';
import {dailyClaimChanges,planModification,snapshotToken} from '../domain/schedule/modification';
import type {IDBPDatabase} from 'idb';
import type {AppSchema} from '../storage/schema';
import type {ManualOverride,HistoryEntry,OperationResult,UserProfile,Note,DomainConflict} from '../domain/types';
import {affectedDates,isActive} from '../domain/schedule/finalSchedule';
import {timelineWarnings} from '../domain/schedule/work';
import {addDays} from '../domain/clock';
import {finalScheduleResolver as resolver} from './schedule';
import {parseDateKey,parseTeam} from '../domain/validation/date';
const uid=()=>crypto.randomUUID();
const now=()=>new Date().toISOString();
export function validateProfile(p:UserProfile){parseTeam(p.team);if(!/^[1-9]$/.test(p.rota.primary)||! /^[1-9]$/.test(p.rota.secondary.number)||! /^[A-D]$/.test(p.rota.secondary.suffix)||p.id!=='profile'||p.timezone!=='Asia/Hong_Kong'||typeof p.setupCompleted!=='boolean'||typeof p.tutorialCompleted!=='boolean'||!['light','dark'].includes(p.theme))throw new Error('個人 Rota/時區設定無效');}
export async function saveProfile(db:IDBPDatabase<AppSchema>,p:UserProfile){
 validateProfile(p);const tx=db.transaction(['profiles','overrides','history'],'readwrite');const ops=await tx.objectStore('overrides').getAll();
 const old=await tx.objectStore('profiles').get('profile');
 const identityChange=!old||old.team!==p.team||old.rota.primary!==p.rota.primary||old.rota.secondary.number!==p.rota.secondary.number||old.rota.secondary.suffix!==p.rota.secondary.suffix;
 if(identityChange&&(ops.length||(await tx.objectStore('history').count()))){await tx.done;throw new Error('已有人工修改或 History，修改隊別／Rota 前需要 Reset App');}

 const conflicts=ops.filter(isActive).flatMap(op=>resolver.conflicts(op,p,ops.filter(o=>o.id!==op.id),false));
 if(conflicts.length){await tx.done;throw new Error('新設定與現有人工修改衝突；先撤銷相關操作');}
 await tx.objectStore('profiles').put({...p,globalAlarmState:old?.globalAlarmState??p.globalAlarmState});await tx.done;
}
function summary(dates:string[],p:UserProfile,ops:ManualOverride[]){return JSON.stringify(dates.map(d=>{const r=resolver.resolve(d,p,ops);return {date:d,duty:r.finalDutyState,works:r.effectiveWorkItems.map(w=>w.kind),alarmSuppressed:r.alarmSuppressed,reasons:r.reasons};}));}
function nextParentExists(off:Extract<ManualOverride,{type:'time-off'}>,profile:UserProfile,ops:ManualOverride[],changed:ManualOverride,restore:ManualOverride[]){
 const remaining=ops.filter(o=>o.id!==changed.id&&!restore.some(x=>x.id===o.id)&&o.type!=='time-off');
 return resolver.supportsTimeOff(off,profile,[...remaining,changed,...restore]);
}
/** All reads, conflict checks and writes share one serialized IndexedDB transaction. */
export async function changeOperation(db:IDBPDatabase<AppSchema>,command:({kind:'add';operation:ManualOverride;requirePreview?:boolean}|{kind:'replace';operation:ManualOverride;replaceIds:string[];preserveExistingAlarm?:boolean}|{kind:'cancel-alarm';id:string}|{kind:'cancel-vacation';id:string;previewOnly?:boolean}|{kind:'undo';historyId:string;previewOnly?:boolean}) & {expectedToken?:string}):Promise<OperationResult>{
 const tx=db.transaction(['profiles','overrides','history','alarms'],'readwrite');
 try{
 const profile=await tx.objectStore('profiles').get('profile');if(!profile)throw new Error('先儲存個人設定');
 const original=await tx.objectStore('overrides').getAll(),history=await tx.objectStore('history').getAll();
 const alarms=await tx.objectStore('alarms').getAll();
 let ops=original;
 const snapshot={profile,overrides:ops,history,alarms};
 async function writeReferences(){
  for(const [index,op] of ops.entries())if(op!==original[index])await tx.objectStore('overrides').put(op);
 }
 if(command.kind==='add'&&(command.operation.type==='dsoa'||command.operation.type==='time-off'||command.operation.type==='vacation'||command.operation.type==='sick-leave')&&!command.requirePreview)throw new Error('DSOA、Time-off、Vacation 及 Sick Leave 必須先預覽並確認');
 if(command.expectedToken!==undefined&&command.expectedToken!==snapshotToken(snapshot)){
  await tx.done;return {ok:false,conflicts:[{dates:[],oldModification:'operation' in command?command.operation:null,currentModification:null,reason:'資料在預覽後已變更，未儲存；請重新整理並再次預覽',options:['keep-current']}]};
 }
 if(command.kind==='replace'||command.kind==='add'&&command.requirePreview){
  if(!command.expectedToken)throw new Error('必須先取得修改預覽');
  const draft={...command.operation,id:uid(),status:'active' as const,createdAt:now(),replacedBy:undefined};
  const plan=planModification(resolver,snapshot,draft,command.kind==='replace'?command.replaceIds:[],{preserveExistingAlarm:command.kind==='replace'&&command.preserveExistingAlarm});
  if(!plan.ok){await tx.done;return plan;}
  const candidate=plan.operation;
  const id=uid();const dates=plan.rows.map(r=>r.date);
  ops=transferWorkReferences(original,plan.removed.length===1?plan.removed[0]:undefined,candidate);
  const next=[...ops.map(o=>plan.replaceIds.includes(o.id)?{...o,status:'reverted' as const,replacedBy:candidate.id}:plan.invalidated.some(x=>x.id===o.id)?{...o,status:'invalidated' as const,invalidatedByOperationId:candidate.id,invalidationReason:'因相關工作安排改變而失效'}:o),candidate];
  const record:HistoryEntry={id,operationId:candidate.id,operationType:candidate.type,affectedDates:dates,beforeSummary:summary(dates,profile,original),afterSummary:summary(dates,profile,next),targetEntityIds:[candidate.id,...plan.replaceIds,...plan.invalidated.map(o=>o.id),...plan.adjustedClaims.map(o=>o.id)],undoStatus:'active',reverted:false,sequence:Math.max(0,...history.map(h=>h.sequence??0))+1,createdAt:now(),replacedOperationIds:plan.replaceIds,baseVerificationStatus:plan.rows.some(r=>r.before.verificationStatus==='projected')?'projected':'verified'};
  await writeReferences();
  for(const old of plan.removed){
   await tx.objectStore('overrides').put({...old,status:'reverted',replacedBy:candidate.id});
   for(const h of history.filter(h=>h.operationId===old.id&&!h.reverted&&h.undoStatus!=='undone'))await tx.objectStore('history').put({...h,reverted:true,undoStatus:'undone',replacedBy:id});
  }
  for(const old of plan.invalidated){
   await tx.objectStore('overrides').put({...old,status:'invalidated',invalidatedByOperationId:candidate.id,invalidationReason:'因相關工作安排改變而失效'});
   for(const h of history.filter(h=>h.operationId===old.id&&!h.reverted&&h.undoStatus!=='undone'))await tx.objectStore('history').put({...h,invalidatedByOperationId:candidate.id,invalidationReason:'因相關工作安排改變而失效'});
  }
  for(const claim of plan.adjustedClaims)await tx.objectStore('overrides').put(claim);
  await tx.objectStore('overrides').add(candidate);await tx.objectStore('history').add(record);await tx.done;return {ok:true,historyId:id};
 }

 let op:ManualOverride,entry:HistoryEntry|undefined;let type:HistoryEntry['operationType'];
 if(command.kind==='add'){
  op={...command.operation,id:uid(),status:'active',createdAt:now()};type=op.type;
 }else if(command.kind==='cancel-alarm'||command.kind==='cancel-vacation'){
  const target=command.kind==='cancel-vacation'?'vacation':'alarm-off';
  const found=ops.find(o=>o.id===command.id&&o.type===target&&isActive(o));
  if(!found)throw new Error(target==='vacation'?'找不到有效 Vacation':'找不到有效 Alarm Off');
  op={...found,status:'reverted'};
  type=target==='vacation'?'cancel-vacation':'cancel-alarm-off';
 }else{
  entry=history.find(h=>h.id===command.historyId);if(!entry||entry.reverted||entry.undoStatus==='undone'||entry.operationType==='undo')throw new Error('此紀錄不能 Undo（不提供 Redo）');
  const found=ops.find(o=>o.id===entry!.operationId);if(!found)throw new Error('原操作不存在');
  if(entry.operationType==='cancel-alarm-off'||entry.operationType==='cancel-vacation'){
   if(found.status==='active')throw new Error('此操作已生效，不能重複還原');
   op={...found,status:'active'};
  }else{
   if(!isActive(found))throw new Error('原操作已取消；先 Undo 取消紀錄');
   op={...found,status:'reverted'};
  }
  type='undo';
 }
 const reversing=command.kind==='undo'||command.kind==='cancel-vacation';
 const undoCancellation=entry?.operationType==='cancel-vacation';
 const restoredReplacements=command.kind==='undo'&&!undoCancellation&&entry?.operationType!=='cancel-alarm-off'?ops.filter(o=>entry?.replacedOperationIds?.includes(o.id)&&o.status==='reverted'&&o.replacedBy===op.id):[];
 if(restoredReplacements.length===1)ops=transferWorkReferences(original,op,restoredReplacements[0]);
 // A deletion removes the whole Vacation, while Undo of an edit restores just its previous version.
 const causes=new Set<string>();
 if(reversing&&entry?.operationType!=='cancel-alarm-off')causes.add(entry?.operationType==='cancel-vacation'?entry.id:op.id);
 if(command.kind==='cancel-vacation'&&op.type==='vacation'){
  let current=op.id;
  while(true){
   const previous=ops.find(o=>o.type==='vacation'&&o.status==='reverted'&&o.replacedBy===current&&o.workItemId===op.workItemId);
   if(!previous||causes.has(previous.id))break;
   causes.add(previous.id);
   current=previous.id;
  }
 }
 const dependents=ops.filter(o=>o.status==='invalidated'&&o.invalidatedByOperationId&&causes.has(o.invalidatedByOperationId)&&
  (command.kind!=='cancel-vacation'||o.type!=='time-off'||nextParentExists(o,profile,ops,op,[])));
 const restore=[...dependents,...restoredReplacements].map(o=>({...o,status:'active' as const,invalidatedByOperationId:undefined,invalidationReason:undefined,replacedBy:undefined}));
 const invalidatedDsoa=command.kind==='undo'&&op.type==='rota-swap'?ops.filter(o=>
  isActive(o)&&o.type==='dsoa'&&o.source==='CR'&&o.date===op.newRotaOffDate&&
  !restore.some(restored=>restored.type==='rota-swap'&&restored.newRotaOffDate===o.date)):[];
 const invalidated=reversing&&['dsoa','special-duty','change-duty','rota-swap','vacation','sick-leave'].includes(op.type)?ops.filter(o=>{
  if(o.id===op.id||!isActive(o)||restore.some(x=>x.id===o.id)||!('date' in o))return false;
  // A split shift or a daily claim may refer to work on a different date.
  if(o.type!=='time-off'&&!affectedDates(op).includes(o.date))return false;
  if(invalidatedDsoa.some(dsoa=>dsoa.id===o.id))return true;
  if(o.type==='time-off')return invalidatedDsoa.some(dsoa=>dsoa.id===o.parentWorkItemId)||!nextParentExists(o,profile,ops,op,restore)&&resolver.supportsTimeOff(o,profile,ops);
  if(o.type!=='vacation')return false;
  const remaining=ops.filter(existing=>existing.id!==op.id&&existing.id!==o.id&&!restore.some(r=>r.id===existing.id));
  return resolver.conflicts(o,profile,[...remaining,op,...restore],false).some(c=>!c.currentModification);
 }):[];
 const dates=[...new Set([...affectedDates(op),...restore.flatMap(affectedDates),...invalidated.flatMap(affectedDates)])];const others=ops.filter(o=>o.id!==op.id&&!restore.some(x=>x.id===o.id)&&!invalidated.some(x=>x.id===o.id));const next=[...others,op,...restore];
 let conflicts:DomainConflict[]=isActive(op)?resolver.conflicts(op,profile,others):[];
 if(reversing){
  for(const other of [...others,...restore].filter(isActive)){
   for(const conflict of resolver.conflicts(other,profile,next.filter(o=>o.id!==other.id),false))conflicts.push({...conflict,oldModification:ops.find(o=>o.id===op.id)??op,currentModification:other});
  }
 }
 for(const restored of restore)conflicts.push(...resolver.conflicts(restored,profile,next.filter(o=>o.id!==restored.id)));
 if(conflicts.length){await tx.done;return {ok:false,conflicts};}
 const {adjustedClaims,warnings:creditWarnings}=dailyClaimChanges(resolver,snapshot,next);
 for(const claim of adjustedClaims)if(!dates.includes(claim.date))dates.push(claim.date);
 const record:HistoryEntry={id:uid(),sequence:Math.max(0,...history.map(h=>h.sequence??0))+1,operationId:op.id,operationType:type,affectedDates:dates,beforeSummary:summary(dates,profile,original),afterSummary:summary(dates,profile,next),targetEntityIds:[op.id,...restore.map(o=>o.id),...invalidated.map(o=>o.id),...adjustedClaims.map(o=>o.id)],undoStatus:'active',reverted:false,createdAt:now(),baseVerificationStatus:dates.some(d=>resolver.resolve(d,profile,ops).verificationStatus==='projected')?'projected':'verified',...(entry?{undoOf:entry.id}:{})};
 if(command.kind==='cancel-vacation'&&dependents.length)record.restoredInvalidations=dependents.map(o=>({id:o.id,by:o.invalidatedByOperationId!}));
 if(reversing&&command.previewOnly){const around=[...new Set(dates.flatMap(d=>[-2,-1,0,1,2].map(n=>addDays(d,n))))].sort();const work=around.flatMap(d=>resolver.resolve(d,profile,next).effectiveWorkItems);const warnings=timelineWarnings(work).filter(w=>w.workIds.some(id=>dates.some(d=>resolver.resolve(d,profile,next).effectiveWorkItems.some(x=>x.id===id)))).map(w=>w.message);warnings.push(...creditWarnings.map(w=>w.message));await tx.done;return {ok:true,historyId:'preview',preview:{affectedDates:dates,beforeSummary:record.beforeSummary,afterSummary:record.afterSummary,invalidatedIds:invalidated.map(o=>o.id),restoredIds:restore.map(o=>o.id),warnings}};}
 await writeReferences();
 for(const claim of adjustedClaims)await tx.objectStore('overrides').put(claim);
 await tx.objectStore('overrides').put(op);
 for(const old of invalidated){
  const cause=undoCancellation?entry?.restoredInvalidations?.find(x=>x.id===old.id)?.by??op.id:record.id;
  const invalidation={invalidatedByOperationId:cause,invalidationReason:'原工作安排已撤銷'};
  await tx.objectStore('overrides').put({...old,status:'invalidated',...invalidation});
  for(const h of history.filter(h=>h.operationId===old.id&&!h.reverted))await tx.objectStore('history').put({...h,...invalidation});
 }
 for(const restored of restore){
  await tx.objectStore('overrides').put(restored);
  for(const h of history.filter(h=>h.operationId===restored.id&&
   (h.invalidatedByOperationId&&causes.has(h.invalidatedByOperationId)||entry&&h.replacedBy===entry.id))){
   await tx.objectStore('history').put({...h,invalidatedByOperationId:undefined,invalidationReason:undefined,reverted:false,undoStatus:'active',replacedBy:undefined});
  }
 }
 if(entry)await tx.objectStore('history').put({...entry,reverted:true,undoStatus:'undone'});
 await tx.objectStore('history').add(record);await tx.done;return {ok:true,historyId:record.id};
 }catch(error){try{tx.abort();}catch{}await tx.done.catch(()=>{});throw error;}
}
export async function renameSpecialDuty(db:IDBPDatabase<AppSchema>,id:string,name:string){
 const trimmed=name.trim();
 if(!trimmed)throw new Error('Special Duty 名稱不可空白');
 const tx=db.transaction('overrides','readwrite');
 const operation=await tx.store.get(id);
 if(operation?.type!=='special-duty'||!isActive(operation))throw new Error('找不到有效 Special Duty');
 await tx.store.put({...operation,dutyType:trimmed});
 await tx.done;
}
export async function saveNote(db:IDBPDatabase<AppSchema>,date:string,content:string,id?:string,kind?:Note['kind']){
 const key=parseDateKey(date);if(!content.trim())throw new Error('備註不可空白');
 const tx=db.transaction('notes','readwrite');const old=id?await tx.store.get(id):undefined;if(id&&!old)throw new Error('備註不存在');
 const note:Note={kind:old?.kind??kind,id:id??uid(),date:key,content,createdAt:old?.createdAt??now(),updatedAt:now()};await tx.store.put(note);await tx.done;return note;
}
