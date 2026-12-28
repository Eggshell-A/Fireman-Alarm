import type {IDBPDatabase} from 'idb';
import {stores,type AppSchema,type StoreRecords} from '../storage/schema';
import {validateNotifications,isOnboardingComplete} from './settings';
import {parseDateKey,parseTeam} from '../domain/validation/date';
import {validateAlarm} from '../domain/alarms';
import {validateCustomEvent} from '../domain/schedule/customEvents';
import {interval,timeOffInterval,specialDutyWork,workInterval} from '../domain/schedule/work';
import {vacationWindow} from '../domain/schedule/vacation';
import {affectedDates,resolveScheduleDays} from '../domain/schedule/finalSchedule';
import {fixtureOfficialSource,reconcileOfficialSource} from '../domain/schedule/reconciliation';

// Portable data only. Never export device credentials, delivery queues or live sessions.
const names=['profiles','overrides','history','notes','alarms','notifications','alarmLogs','official'] as const;
type Name=typeof names[number];
type BackupData={[N in Name]:StoreRecords[N][]};
type Payload={format:'fire-rota/1';createdAt:string;data:BackupData};
type Database=IDBPDatabase<AppSchema>;
export const maxBackupBytes=32*1024*1024;
function check(value:unknown):asserts value{
 if(!value)throw new Error('備份格式或紀錄關聯不正確，未寫入資料。');
}
async function checksum(payload:Payload){
 const bytes=new TextEncoder().encode(JSON.stringify(payload));
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
function inspect(data:BackupData){
 check(Object.keys(data).length===names.length);
 for(const name of names){
  const rows=data[name];
  check(Array.isArray(rows)&&rows.every(x=>x&&typeof x.id==='string'&&x.id.length));
  check(new Set(rows.map(x=>x.id)).size===rows.length);
 }
 const [p]=data.profiles;
 check(data.profiles.length===1&&isOnboardingComplete(p));
 check(data.notifications.length<=1);
 data.notifications.forEach(validateNotifications);
 data.alarms.forEach(validateAlarm);
 for(const n of data.notes){
  parseDateKey(n.date);check(typeof n.content==='string');
  if(n.kind==='custom-event'){check(n.customEvent);validateCustomEvent({...n.customEvent,date:n.date});}
 }
 for(const log of data.alarmLogs){
  check(log.occurrence&&typeof log.occurrence.alarmLabel==='string'&&Number.isFinite(log.scheduledTrigger));
  parseDateKey(log.occurrence.scheduleDate);
 }
 for(const r of data.official){
  parseDateKey(r.date);parseTeam(r.day.dutyTeam);
  check(r.id===r.date&&r.day.date===r.id&&!r.date.startsWith('2027-')&&r.cells.length===1&&r.source.trim());
  for(const cell of r.cells)check(parseDateKey(cell.startDate)<=r.date&&parseDateKey(cell.endDate)>=r.date&&/^[1-9]$/.test(cell.primary)&&/^[1-9][A-D]$/.test(cell.secondary));
 }
 const ids=new Set(data.overrides.map(op=>op.id));
 const touched=new Set<ReturnType<typeof parseDateKey>>();
 const parents=new Set(data.overrides.filter(o=>o.type==='special-duty'||o.type==='dsoa').map(o=>o.id));
 function workLink(id:string){
  if(typeof id!=='string')return false;
  const base=id.replace(/:after:-?\d+$/,'');
  return parents.has(base)||parents.has(base.replace(/:\d{4}-\d\d-\d\d$/,''))||/^normal:\d{4}-\d\d-\d\d:[ABC]$/.test(base);
 }
 for(const op of data.overrides){
  check(['active','reverted','invalidated','undone'].includes(op.status));
  check(!op.replacedBy||ids.has(op.replacedBy));
  if('date' in op)check(parseDateKey(op.date)>='1900'&&op.date<'2101');
  if('endDate' in op&&op.endDate)check(parseDateKey(op.endDate)>=op.date&&op.endDate<'2102');
  switch(op.type){
   case 'special-duty':
    check(op.alarm&&(!op.pattern||['daily','continuous'].includes(op.pattern))&&(!op.recordUnit||['days','hours'].includes(op.recordUnit)));
    check(op.dutyType===undefined||typeof op.dutyType==='string');
    workInterval(specialDutyWork(op));break;
   case 'dsoa':interval(op.date,op.startTime,op.endTime,op.endNextDay);break;
   case 'change-duty':parseTeam(op.counterpartyTeam);break;
   case 'rota-swap':check(['primary','secondary'].includes(op.rotaSlot));break;
   case 'time-off':check(workLink(op.parentWorkItemId)&&(!op.purpose||['earn','use'].includes(op.purpose)));timeOffInterval(op);break;
   case 'vacation':check(workLink(op.workItemId));vacationWindow(op);if(op.eveningAlarm)validateAlarm(op.eveningAlarm);break;
   case 'sick-leave':case 'alarm-off':break;
   default:check(false);
  }
  if('alarm' in op&&op.alarm){
   const a=op.alarm;
   if(a.mode==='custom')validateAlarm(a.config);
   else if(a.mode==='existing-alarm')check(Array.isArray(a.alarmIds)&&a.alarmIds.every(id=>data.alarms.some(x=>x.id===id)));
   else check(a.mode==='unconfigured');
  }
  for(const date of affectedDates(op))touched.add(parseDateKey(date));
 }
 const historyIds=new Set(data.history.map(h=>h.id));
 for(const h of data.history){
  check(ids.has(h.operationId)&&Array.isArray(h.affectedDates)&&Array.isArray(h.targetEntityIds));
  check(typeof h.createdAt==='string'&&typeof h.beforeSummary==='string'&&typeof h.afterSummary==='string');
  check(h.targetEntityIds.every(id=>ids.has(id))&&(!h.replacedOperationIds||h.replacedOperationIds.every(id=>ids.has(id))));
  check(!h.undoOf||historyIds.has(h.undoOf));check(!h.replacedBy||historyIds.has(h.replacedBy));
  h.affectedDates.forEach(parseDateKey);
 }
 // Resolve with the file's own official dates. Preview cannot change the active resolver.
 const source=fixtureOfficialSource(data.official.map(r=>r.day),data.official.flatMap(r=>r.cells));
 const {resolver}=reconcileOfficialSource(source,[],p,[]);
 resolveScheduleDays(resolver,[...touched],p,data.overrides);
}
export async function exportBackup(db:Database){
 const tx=db.transaction(names,'readonly');
 const pairs=await Promise.all(names.map(async name=>[name,await tx.objectStore(name).getAll()]));
 await tx.done;
 const payload:Payload={format:'fire-rota/1',createdAt:new Date().toISOString(),data:Object.fromEntries(pairs)};
 inspect(payload.data);
 const file=JSON.stringify({payload,checksum:await checksum(payload)});
 if(new Blob([file]).size>maxBackupBytes)throw new Error('資料已超過 32 MB，請保留原裝置的資料。');
 return file;
}
async function read(raw:string):Promise<Payload>{
 try{
  check(new Blob([raw]).size<=maxBackupBytes);
  const file=JSON.parse(raw);
  const payload:Payload=file.payload;
  check(payload.format==='fire-rota/1'&&Number.isFinite(Date.parse(payload.createdAt)));
  check(await checksum(payload)===file.checksum);
  inspect(payload.data);return payload;
 }catch{throw new Error('無法驗證這份消防輪值備份，未寫入資料。請選擇完整的原檔。');}
}
export async function previewBackup(raw:string){
 const {data,createdAt}=await read(raw);
 const {team,rota}=data.profiles[0];
 return {team,rota,createdAt,counts:Object.fromEntries(names.map(k=>[k,data[k].length])) as Record<Name,number>};
}
export async function restoreBackup(db:Database,raw:string){
 const {data}=await read(raw);
 // Serialize the emptiness check with all inserts, even across tabs.
 const tx=db.transaction(stores,'readwrite');
 try{
  const counts=await Promise.all(stores.map(name=>tx.objectStore(name).count()));
  if(counts.some(Boolean))throw new Error('只可還原到空白裝置。現有資料已保留。');
  for(const name of names){
   const store=tx.objectStore(name);
   for(const row of data[name])await store.add(row);
  }
  await tx.done;
 }catch(error){try{tx.abort();}catch{}await tx.done.catch(()=>{});throw error;}
}
