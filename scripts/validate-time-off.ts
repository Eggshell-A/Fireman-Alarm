import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {openAppDatabase} from '../src/storage/db';
import {demoProfile} from '../src/services/demo';
import {changeOperation,saveProfile} from '../src/services/operations';
import {previewModification} from '../src/services/calendar';
import {finalScheduleResolver as resolver} from '../src/services/schedule';
import {dayActions} from '../src/domain/schedule/calendarView';
import {rangeScheduleSummary} from '../src/domain/schedule/dashboard';
import {mealStatus,timeOffPurpose} from '../src/domain/schedule/work';
import {parseDateKey} from '../src/domain/validation/date';
import type {ManualOverride,TimeOff} from '../src/domain/types';

const db=await openAppDatabase('validation');
await saveProfile(db,demoProfile);
const date=parseDateKey('2027-01-07');
const day=resolver.resolve(date,demoProfile);
const parent=day.effectiveWorkItems[0];
assert(parent);
assert.deepEqual(dayActions(day).filter(a=>a.kind==='time-off').map(a=>a.timeOffPurpose),['earn','use']);
const legacy:TimeOff={id:'legacy',status:'active',type:'time-off',date,parentWorkItemId:parent.id,startTime:'12:00',endTime:'13:00',startNextDay:false,endNextDay:false};
const earned:TimeOff={...legacy,id:'earned',purpose:'earn',startTime:'09:00',endTime:'09:00',endNextDay:true};
assert.equal(timeOffPurpose(legacy),'use');
assert.deepEqual(mealStatus(parent,[earned]),mealStatus(parent,[]));
async function save(operation:ManualOverride,replaceIds:string[]=[]){
 const pre=await previewModification(db,operation,replaceIds);
 assert(pre.ok,JSON.stringify(pre));
 const result=await changeOperation(db,replaceIds.length?
  {kind:'replace',operation,replaceIds,expectedToken:pre.token}:
  {kind:'add',operation,requirePreview:true,expectedToken:pre.token});
 assert(result.ok,JSON.stringify(result));
}
await db.put('overrides',legacy);
await save(earned);
assert.equal((await previewModification(db,{...earned,id:'duplicate'})).ok,false);
let ops=await db.getAll('overrides');
let stats=rangeScheduleSummary([resolver.resolve(date,demoProfile,ops)],ops,date,date);
assert.deepEqual([stats.claimTimeOffCount,stats.claimTimeOffMinutes,stats.timeOffCount,stats.timeOffMinutes],[1,1440,1,60]);
assert.equal(rangeScheduleSummary([resolver.resolve(date,demoProfile,ops)],ops,'2027-02-01','2027-02-28').claimTimeOffCount,0);

// Legacy records can be corrected to earned time even when the interval also changes.
const savedEarned=ops.find(o=>o.type==='time-off'&&o.purpose==='earn')!;
const undone=await changeOperation(db,{kind:'undo',historyId:(await db.getAll('history')).find(h=>h.operationId===savedEarned.id)!.id});
assert(undone.ok);
await save({...legacy,purpose:'earn',startTime:'13:00',endTime:'15:00'},[legacy.id]);
ops=await db.getAll('overrides');
stats=rangeScheduleSummary([resolver.resolve(date,demoProfile,ops)],ops,date,date);
assert.deepEqual([stats.claimTimeOffCount,stats.claimTimeOffMinutes,stats.timeOffCount,stats.timeOffMinutes],[1,120,0,0]);
const specialDate=parseDateKey('2027-01-02');
const special={id:'special',type:'special-duty',date:specialDate,endDate:specialDate,startTime:'09:00',endTime:'17:00',dutyType:'訓練',alarm:{mode:'unconfigured'},canClaimTimeOff:false,status:'active'} as const;
await db.put('overrides',special);
assert.deepEqual(dayActions(resolver.resolve(specialDate,demoProfile,[special])).filter(a=>a.kind==='time-off').map(a=>a.timeOffPurpose),['earn','use']);
await save({...legacy,date:specialDate,parentWorkItemId:special.id,purpose:'earn'});
await save({...legacy,date:specialDate,parentWorkItemId:special.id,purpose:'use'});
// Both the work boundaries and a full 24 hours are inclusive.
const fullShift:TimeOff={...earned,id:'full-use',purpose:'use',endDate:parseDateKey('2027-01-08'),endNextDay:false};
assert((await previewModification(db,fullShift)).ok,'09:00 to next-day 09:00 must be accepted');
assert(!(await previewModification(db,{...fullShift,endTime:'09:01'})).ok,'ending one minute beyond Duty must fail');
assert(!(await previewModification(db,{...fullShift,startTime:'08:59',endTime:'08:59'})).ok,'a 24-hour interval starting before Duty must fail');
await save(fullShift);
ops=await db.getAll('overrides');
stats=rangeScheduleSummary([resolver.resolve(date,demoProfile,ops)],ops,date,date);
assert.equal(stats.timeOffMinutes,1440);
assert.equal(mealStatus(parent,ops.filter((o):o is TimeOff=>o.type==='time-off'&&o.status==='active')).eligible,false);
db.close();
console.log('Earned and used Time-off, overlap, meals, legacy correction and Special Duty passed');
