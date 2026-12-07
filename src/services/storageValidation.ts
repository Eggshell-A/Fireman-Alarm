import {openAppDatabase} from '../storage/db';
import {repository} from '../storage/repositories';
import {parseDateKey} from '../domain/validation/date';
export async function validateStorage(){
 const db=await openAppDatabase('validation');
 const notes=repository(db,'notes');const id=crypto.randomUUID();
 try{await notes.put({id,date:parseDateKey('2027-01-01'),content:'Phase 1 storage probe',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});if((await notes.get(id))?.content!=='Phase 1 storage probe')throw new Error('資料讀回不一致');await notes.remove(id);return 'IndexedDB 寫入、讀回、刪除成功（獨立驗證資料庫）';}finally{db.close();}
}
