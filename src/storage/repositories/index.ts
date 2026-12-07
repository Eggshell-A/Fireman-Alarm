import type { IDBPDatabase } from 'idb';
import type {AppSchema,StoreName,StoreRecords} from '../schema';
export interface Repository<T extends {id:string}> {get(id:string):Promise<T|undefined>;list():Promise<T[]>;put(value:T):Promise<void>;remove(id:string):Promise<void>}
export function repository<K extends StoreName>(db:IDBPDatabase<AppSchema>,name:K ):Repository<AppSchema[K]['value']> {
 return {async get(id){return db.get(name,id);},async list(){return db.getAll(name);},async put(value){await db.put(name,value);},async remove(id){await db.delete(name,id);}};
}
/** Infrastructure only: later operation services must validate conflicts before committing. */
export async function commitOperation(db:IDBPDatabase<AppSchema>,operation:StoreRecords['overrides'],history:StoreRecords['history']) {
 if(history.operationId!==operation.id) throw new Error('History operation ID mismatch');
 const tx=db.transaction(['overrides','history'],'readwrite');
 try {await tx.objectStore('overrides').add(operation);await tx.objectStore('history').add(history);await tx.done;}
 catch(error){try{tx.abort();}catch{/* Transaction may already have aborted. */}await tx.done.catch(()=>{});throw error;}
}
