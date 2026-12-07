import {readCalendarSnapshot} from './calendar';
import {openAppDatabase} from '../storage/db';
import type {DatabaseNamespace} from '../storage/schema';
import {parseDateKey} from '../domain/validation/date';
import {validateTime} from '../domain/alarms';
/** Same transaction pipeline as Calendar, plus demo clock metadata only in Demo. */
export async function readDashboardSnapshot(space:DatabaseNamespace){
 const db=await openAppDatabase(space);try{return {schedule:await readCalendarSnapshot(db),demo:space==='demo'?await db.get('demo','scenario'):undefined};}finally{db.close();}
}
export async function saveDemoClock(date:string,time:string){
 const today=parseDateKey(date);validateTime(time);const db=await openAppDatabase('demo');
 try{const tx=db.transaction('demo','readwrite');const old=await tx.store.get('scenario');await tx.store.put({...old,id:'scenario',name:old?.name??'自訂日期',loadedAt:old?.loadedAt??new Date().toISOString(),details:old?.details??[],today,time});await tx.done;}finally{db.close();}
}
