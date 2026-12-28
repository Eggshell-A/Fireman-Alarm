import {isCustomEvent,validateCustomEvent,type CustomEventDraft} from '../domain/schedule/customEvents';
import type {IDBPDatabase} from 'idb';
import type {AppSchema} from '../storage/schema';
import type {Note,ManualOverride} from '../domain/types';
import type {OperationSnapshot} from '../domain/schedule/modification';
import {planModification} from '../domain/schedule/modification';
import {finalScheduleResolver} from './schedule';
export interface CalendarSnapshot extends OperationSnapshot {notes:Note[]}
export async function readCalendarSnapshot(db:IDBPDatabase<AppSchema>):Promise<CalendarSnapshot>{
 const tx=db.transaction(['profiles','overrides','history','alarms','notes'],'readonly');
 const [profile,overrides,history,alarms,notes]=await Promise.all([tx.objectStore('profiles').get('profile'),tx.objectStore('overrides').getAll(),tx.objectStore('history').getAll(),tx.objectStore('alarms').getAll(),tx.objectStore('notes').getAll()]);await tx.done;
 if(!profile)throw new Error('請先完成個人設定');return {profile,overrides,history,alarms,notes};
}
export async function previewModification(db:IDBPDatabase<AppSchema>,op:ManualOverride,replaceIds:string[]=[],options?:{preserveExistingAlarm?:boolean}){return planModification(finalScheduleResolver,await readCalendarSnapshot(db),op,replaceIds,options);}
export async function removeCalendarNote(db:IDBPDatabase<AppSchema>,id:string){await db.delete('notes',id);}


export async function saveCustomEvent(db:IDBPDatabase<AppSchema>,draft:CustomEventDraft,id?:string){
 const {date,event}=validateCustomEvent(draft);
 const tx=db.transaction('notes','readwrite');
 const old=id?await tx.store.get(id):undefined;
 if(id&&(!old||!isCustomEvent(old)))throw new Error('找不到此自訂事項');
 const now=new Date().toISOString();
 await tx.store.put({id:id??crypto.randomUUID(),kind:'custom-event',date,content:event.note,customEvent:event,createdAt:old?.createdAt??now,updatedAt:now});
 await tx.done;
}
