// Repeatable engineering validation; no Phase 2+ business rules are implemented here.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import 'fake-indexeddb/auto';
import {baselineDays,rotaCells} from '../src/data/baseline/2027';
import {baseScheduleResolver} from '../src/services/schedule';
import {parseDateKey} from '../src/domain/validation/date';
import {openAppDatabase} from '../src/storage/db';
import {repository,commitOperation} from '../src/storage/repositories';
import type {HistoryEntry,ManualOverride} from '../src/domain/types';
assert.equal(baselineDays.length,365);
assert.equal(new Set(baselineDays.map(d=>d.date)).size,365);
assert.equal(baselineDays.filter(d=>d.isPublicHoliday).length,17);
const expected:{[key:string]:string}={'2027-01-01':'A','2027-01-31':'A','2027-02-01':'B','2027-02-28':'B','2027-03-01':'C','2027-04-01':'A','2027-05-01':'A','2027-06-01':'B','2027-07-01':'B','2027-08-01':'C','2027-09-01':'A','2027-10-01':'A','2027-11-01':'B','2027-12-01':'B','2027-12-31':'B'};
for(const [date,team] of Object.entries(expected))assert.equal(baseScheduleResolver.resolve(date,'A').base.dutyTeam,team,date);
for(let i=0;i<365;i++){
 const date=new Date(Date.UTC(2027,0,i+1)).toISOString().slice(0,10);
 assert.equal(baselineDays[i].date,date);
 assert.equal(rotaCells.filter(c=>c.startDate<=date&&date<=c.endDate).length,1,`PDF cell coverage ${date}`);
 for(const team of ['A','B','C']){
  const r=baseScheduleResolver.resolve(date,team);
  assert.equal(r.originalState,team===baselineDays[i].dutyTeam?'Duty':'Off');assert.equal(r.finalState,null);
 }
}
for(const date of ['2027-02-29','2027-04-31','2027-13-01','2027-1-01',''])assert.throws(()=>baseScheduleResolver.resolve(date,'A'));
for(const date of ['2028-01-01','2026-12-31'])assert.equal(baseScheduleResolver.resolve(date,'A').verificationStatus,'projected');
assert.equal(parseDateKey('2028-02-29'),'2028-02-29');
assert.throws(()=>baseScheduleResolver.resolve('2027-01-01','D'));
assert.equal(baseScheduleResolver.resolve('2027-05-04','A').rota.sourceCells[0].secondary,'9A');
const db=await openAppDatabase('validation');
const notes=repository(db,'notes');
await notes.put({id:'probe',date:parseDateKey('2027-01-01'),content:'storage',createdAt:'now',updatedAt:'now'});
assert.equal((await notes.get('probe'))?.content,'storage');db.close();
const reopened=await openAppDatabase('validation');assert.equal((await repository(reopened,'notes').get('probe'))?.content,'storage');
const live=await openAppDatabase('live');assert.equal(await repository(live,'notes').get('probe'),undefined);live.close();
const operation:ManualOverride={id:'op',type:'alarm-off',date:parseDateKey('2027-01-01'),status:'active'};
const history:HistoryEntry={id:'history',operationId:'op',operationType:'alarm-off',affectedDates:[operation.date],beforeSummary:'before',afterSummary:'after',targetEntityIds:['op'],undoStatus:'active',createdAt:'now'};
await commitOperation(reopened,operation,history);
await assert.rejects(commitOperation(reopened,{...operation,id:'rollback'},{...history,operationId:'rollback'}));
assert.equal(await repository(reopened,'overrides').get('rollback'),undefined,'rollback must remove first write after second write fails');
await repository(reopened,'notes').remove('probe');assert.equal(await repository(reopened,'notes').get('probe'),undefined);reopened.close();
const report={status:'passed',dailyRecords:365,teamResolutions:1095,rotaCells:rotaCells.length,holidayMarkers:17,representativeCases:expected,checks:['continuous dates','one raw cell per date','invalid dates and teams rejected','cross-year dates marked projected','source anomaly 9A retained','database reopen','namespace isolation','atomic rollback'],samples:Object.keys(expected).map(date=>baseScheduleResolver.resolve(date,'A'))};
writeFileSync('docs/validation-output.json',JSON.stringify(report,null,2)+'\n');
console.log('PASS: 365 dates, 1095 team resolutions, boundary cases, IndexedDB abstraction and atomic rollback.');
