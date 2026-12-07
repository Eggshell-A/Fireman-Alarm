import type {IDBPDatabase} from 'idb';
import type {AppSchema} from '../storage/schema';
import type {OfficialSourceRecord,ManualOverride,UserProfile} from '../domain/types';
import {fixtureOfficialSource,reconcileOfficialSource} from '../domain/schedule/reconciliation';
import {activateOfficialSource} from './schedule';

export async function loadOfficialSource(db:IDBPDatabase<AppSchema>){const records=await db.getAll('official');activateOfficialSource(records);return records;}
/** Import is explicit; changed manual semantics require a reviewed second call. */
export async function importOfficialSource(db:IDBPDatabase<AppSchema>,incoming:OfficialSourceRecord[],profile:UserProfile,operations:ManualOverride[],reviewed=false){
 if(incoming.some(r=>r.date.startsWith('2027-')||r.id!==r.date||r.day.date!==r.date||!r.source.trim()||!['A','B','C'].includes(r.day.dutyTeam)||r.cells.length!==1||r.cells.some(c=>c.startDate>r.date||c.endDate<r.date||!/^[1-9]$/.test(c.primary)||!/^[1-9][A-D]$/.test(c.secondary))))throw new Error('官方來源不完整或試圖覆蓋 2027 PDF');
 const report=reconcileOfficialSource(fixtureOfficialSource(incoming.map(r=>r.day),incoming.flatMap(r=>r.cells)),incoming.map(r=>r.date),profile,operations,await db.getAll('official'));
 if(report.requiresReview&&!reviewed)return {applied:false,differences:report.differences};
 const tx=db.transaction('official','readwrite');for(const record of incoming)await tx.store.put(record);await tx.done;
 activateOfficialSource(await db.getAll('official'));
 return {applied:true,differences:report.differences};
}
