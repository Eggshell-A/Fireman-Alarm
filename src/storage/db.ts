import {openDB} from 'idb';
import {DB_VERSION,stores,type AppSchema,type DatabaseNamespace} from './schema';
export function openAppDatabase(namespace:DatabaseNamespace='live') {
 return openDB<AppSchema>(`fire-rota-${namespace}`,DB_VERSION,{
  upgrade(db,oldVersion,_newVersion,tx){
   for(const name of stores) if(!db.objectStoreNames.contains(name)) db.createObjectStore(name,{keyPath:'id'});
   if(oldVersion===1){
    void tx.objectStore('history').openCursor().then(async function migrate(cursor){while(cursor){await cursor.update({...cursor.value,reverted:cursor.value.undoStatus==='undone'});cursor=await cursor.continue();}});
    void tx.objectStore('overrides').openCursor().then(async function migrate(cursor){while(cursor){if(cursor.value.status==='undone')await cursor.update({...cursor.value,status:'reverted'});cursor=await cursor.continue();}});
   }
   if(oldVersion<6&&db.objectStoreNames.contains('alarmLogs')){
    void tx.objectStore('alarmLogs').openCursor().then(async function migrate(cursor){while(cursor){if(!cursor.value.runtimeSource)await cursor.update({...cursor.value,runtimeSource:'pwa'});cursor=await cursor.continue();}});
   }
  },
  blocking(_old,_new,event){(event.target as IDBDatabase).close();},
  blocked(){console.error('資料庫升級受阻，請關閉其他分頁再試。');}
 });
}
