import {openDB,type IDBPDatabase} from 'idb';
import {DB_VERSION,stores,type AppSchema,type DatabaseNamespace} from './schema';

export function openAppDatabase(namespace:DatabaseNamespace='live'){
 return new Promise<IDBPDatabase<AppSchema>>((resolve,reject)=>{
  let blocked=false;
  const request=openDB<AppSchema>(`fire-rota-${namespace}`,DB_VERSION,{
   upgrade(db,oldVersion,_newVersion,tx){
    // Both cursor operations and the transaction's own promise reject on abort.
    // Observe both, including an abort initiated by the browser.
    void tx.done.catch(()=>{});
    for(const name of stores)if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});
    const jobs:Promise<void>[]=[];
    if(oldVersion===1){
     jobs.push(tx.objectStore('history').openCursor().then(async cursor=>{
      while(cursor){await cursor.update({...cursor.value,reverted:cursor.value.undoStatus==='undone'});cursor=await cursor.continue();}
     }));
     jobs.push(tx.objectStore('overrides').openCursor().then(async cursor=>{
      while(cursor){if(cursor.value.status==='undone')await cursor.update({...cursor.value,status:'reverted'});cursor=await cursor.continue();}
     }));
    }
    if(oldVersion<6){
     jobs.push(tx.objectStore('alarmLogs').openCursor().then(async cursor=>{
      while(cursor){if(!cursor.value.runtimeSource)await cursor.update({...cursor.value,runtimeSource:'pwa'});cursor=await cursor.continue();}
     }));
    }
    void Promise.all(jobs).catch(()=>{try{tx.abort();}catch{/* Already aborted. */}});
   },
   blocking(_old,_new,event){(event.target as IDBDatabase).close();},
   blocked(){
    blocked=true;
    reject(new Error('資料庫正在等候升級。請關閉其他消防輪值分頁，再重新載入。請勿清除資料。'));
   }
  });
  request.then(db=>{if(blocked)db.close();else resolve(db);},error=>{
   reject(error?.name==='AbortError'?new Error('資料升級未完成，原有資料已保留。請重新載入再試。'):error);
  });
 });
}
