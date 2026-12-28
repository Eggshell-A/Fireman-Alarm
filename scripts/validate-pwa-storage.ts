import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {deleteDB,openDB} from 'idb';
import {openAppDatabase} from '../src/storage/db';

const key='fire-rota-validation';
test('M05 abort upgrade without leaking rejections and retry with original data',async()=>{
 const old=await openDB(key,5,{upgrade(d){d.createObjectStore('alarmLogs',{keyPath:'id'});}});
 await old.put('alarmLogs',{id:'original'});old.close();
 const original=indexedDB.open.bind(indexedDB);
 indexedDB.open=(...args)=>{
  const request=original(...args);
  request.addEventListener('upgradeneeded',()=>queueMicrotask(()=>request.transaction!.abort()));
  return request;
 };
 try{await assert.rejects(openAppDatabase('validation'));}finally{indexedDB.open=original;}
 const check=await openDB(key);assert.equal(check.version,5);
 assert.deepEqual(await check.get('alarmLogs','original'),{id:'original'});check.close();
 const db=await openAppDatabase('validation');
 assert.equal((await db.get('alarmLogs','original'))?.runtimeSource,'pwa');
 db.close();
});
test('M05 blocked upgrade reports a recoverable error and releases late connections',async()=>{
 await deleteDB(key);
 const held=await openDB(key,5);
 const attempt=openAppDatabase('validation');
 const timer=setTimeout(()=>held.close(),300);
 try{await assert.rejects(attempt,/分頁/);}finally{clearTimeout(timer);held.close();}
 const db=await openAppDatabase('validation');db.close();await deleteDB(key);
});

test('M06 a portable copy is read only until confirmed, round-trips links, and never replaces data',async()=>{
 const {exportBackup,previewBackup,restoreBackup}=await import('../src/services/backup');
 const {demoProfile}=await import('../src/services/demo');
 const {changeOperation}=await import('../src/services/operations');
 const {parseDateKey}=await import('../src/domain/validation/date');
 const {previewModification}=await import('../src/services/calendar');
 const src=await openAppDatabase('demo'),dest=await openAppDatabase('validation');
 try{
  await src.put('profiles',demoProfile);
  const date=parseDateKey('2027-01-07');
  const duty={id:'draft',date,status:'active',type:'special-duty',endDate:date,startTime:'09:00',endTime:'17:00',dutyType:'測試',alarm:{mode:'unconfigured'}} as const;
  const plan=await previewModification(src,duty);
  assert(plan.ok);
  const saved=await changeOperation(src,{kind:'add',operation:duty,requirePreview:true,expectedToken:plan.token});
  assert(saved.ok);
  const parentWorkItemId=(await src.get('history',saved.historyId))!.operationId;
  const off={type:'time-off',purpose:'use',parentWorkItemId,id:'draft',status:'active',date,startTime:'12:00',endTime:'13:00',startNextDay:false,endNextDay:false} as const;
  const preview=await previewModification(src,off);
  assert(preview.ok);
  assert((await changeOperation(src,{kind:'add',operation:off,requirePreview:true,expectedToken:preview.token})).ok);
  await src.put('runtime',{id:'runtime-meta',lastReconciledAt:1234});
  const raw=await exportBackup(src);
  assert(!raw.includes('runtime-meta'));
  assert.equal((await previewBackup(raw)).counts.history,2);
  assert.equal(await dest.count('profiles'),0);
  await assert.rejects(restoreBackup(dest,raw.replace('測試','變更')));
  assert.equal(await dest.count('profiles'),0);
  await dest.put('notes',{id:'n',date,content:'保留',createdAt:'2026',updatedAt:'2026'});
  await assert.rejects(restoreBackup(dest,raw),/空白/);
  assert.equal((await dest.get('notes','n'))?.content,'保留');
  await dest.delete('notes','n');
  // Abort after the profile and both operations have been inserted.
  const add=IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add=function(this:IDBObjectStore,value,key){
   if(this.name==='history')throw new Error('simulated write failure');
   return add.call(this,value,key);
  };
  try{await assert.rejects(restoreBackup(dest,raw),/simulated write failure/);}
  finally{IDBObjectStore.prototype.add=add;}
  assert.equal(await dest.count('profiles'),0);
  assert.equal(await dest.count('overrides'),0);
  const results=await Promise.allSettled([restoreBackup(dest,raw),restoreBackup(dest,raw)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  for(const name of ['profiles','history','overrides'] as const)assert.equal(JSON.stringify(await dest.getAll(name)),JSON.stringify(await src.getAll(name)));
  await assert.rejects(restoreBackup(dest,raw),/空白/);
  assert.equal(await dest.count('history'),2);
 }finally{src.close();dest.close();}
});
