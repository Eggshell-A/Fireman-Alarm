import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {openAppDatabase} from '../src/storage/db';
import {demoProfile} from '../src/services/demo';
import {saveProfile,changeOperation} from '../src/services/operations';
import {previewModification} from '../src/services/calendar';
import {finalScheduleResolver as resolver} from '../src/services/schedule';
import {getEffectiveAlarmOccurrences} from '../src/domain/alarmRuntime/occurrences';
import {rangeScheduleSummary} from '../src/domain/schedule/dashboard';
import {buildMonthView,dayActions} from '../src/domain/schedule/calendarView';
import {datesForYear} from '../src/domain/schedule/projection';
import {parseDateKey as date} from '../src/domain/validation/date';
import {canUndoHistory} from '../src/domain/history';
import {workInterval} from '../src/domain/schedule/work';
import type {AlarmConfig,ManualOverride,Vacation} from '../src/domain/types';

const db=await openAppDatabase('validation');
await saveProfile(db,demoProfile);
const morning:AlarmConfig={id:'morning',name:'上班鬧鐘',enabled:true,time:'08:10',ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1};
const evening={...morning,id:'evening',name:'晚更鬧鐘',time:'21:00'};
await db.put('alarms',morning);
const duty=date('2027-01-07');
const work=resolver.resolve(duty,demoProfile).effectiveWorkItems[0];
assert(work&&work.kind==='normalDuty');
assert(dayActions(resolver.resolve(duty,demoProfile)).some(a=>a.kind==='vacation'));
const base:Vacation={id:'vacation',type:'vacation',status:'active',date:duty,workItemId:work.id,period:'full'};
async function save(operation:ManualOverride,replaceIds:string[]=[]){
 const plan=await previewModification(db,operation,replaceIds);
 assert(plan.ok,JSON.stringify(plan));
 const result=await changeOperation(db,replaceIds.length?
  {kind:'replace',operation,replaceIds,expectedToken:plan.token}:
  {kind:'add',operation,requirePreview:true,expectedToken:plan.token});
 assert(result.ok,JSON.stringify(result));
 const record=await db.get('history',result.historyId);
 assert(record);
 return record;
}
for(const period of ['full','early','late'] as const){
 const vacation={...base,period};
 const current=resolver.resolve(duty,demoProfile,[vacation]);
 assert.equal(current.finalDutyState,period==='full'?'Off':'Duty');
 assert.equal(current.effectiveWorkItems.reduce((n,w)=>n+workInterval(w).minutes,0),period==='full'?0:720);
 assert.deepEqual(getEffectiveAlarmOccurrences([current],[morning]).map(o=>o.sourceAlarmId),period==='late'?['morning']:[]);
}
const early=await save({...base,period:'early',eveningAlarm:evening});
let ops=await db.getAll('overrides');
const current=resolver.resolve(duty,demoProfile,ops);
assert.equal(current.effectiveWorkItems[0].startTime,'21:00');
assert.deepEqual(getEffectiveAlarmOccurrences([current],[morning]).map(o=>o.sourceAlarmId),['evening']);
const stats=rangeScheduleSummary([current],ops,duty,duty);
assert.deepEqual([stats.vacationCount,stats.vacationHours],[1,12]);
assert(buildMonthView(resolver,demoProfile,ops,[],2027,1,datesForYear(2027)).days.find(d=>d.date===duty)?.badges.includes('早半V'));
const late=await save({...base,period:'late'},[early.operationId]);
assert((await changeOperation(db,{kind:'undo',historyId:late.id})).ok);
assert.deepEqual(getEffectiveAlarmOccurrences([resolver.resolve(duty,demoProfile,await db.getAll('overrides'))],[morning]).map(o=>o.sourceAlarmId),['evening']);
const custom:Vacation={...base,period:'custom',startTime:'12:15',endTime:'15:45',endNextDay:false};
assert.equal((await previewModification(db,{...custom,endTime:'15:45',endNextDay:true},[early.operationId])).ok,false);
const edited=await save(custom,[early.operationId]);
const customOps=await db.getAll('overrides');
const split=resolver.resolve(duty,demoProfile,customOps);
assert.equal(split.effectiveWorkItems.length,2);
assert.equal(new Set(split.effectiveWorkItems.map(w=>w.id)).size,2);
assert.equal(split.effectiveWorkItems.reduce((n,w)=>n+workInterval(w).minutes,0),1230);
assert.equal(rangeScheduleSummary([split],customOps,duty,duty).vacationHours,3.5);
assert.deepEqual(getEffectiveAlarmOccurrences([split],[morning]).map(o=>o.sourceAlarmId),['morning']);
const removed=await changeOperation(db,{kind:'cancel-vacation',id:edited.operationId});
assert(removed.ok);
const afterDelete=await db.getAll('overrides');
assert(canUndoHistory((await db.get('history',removed.historyId))!,afterDelete));
assert(!afterDelete.some(o=>o.type==='vacation'&&o.date===duty&&o.status==='active'));
assert.deepEqual(getEffectiveAlarmOccurrences([resolver.resolve(duty,demoProfile,afterDelete)],[morning]).map(o=>o.sourceAlarmId),['morning']);
assert((await changeOperation(db,{kind:'undo',historyId:removed.historyId})).ok);
const specialDate=date('2027-01-03');
const special=await save({id:'special',type:'special-duty',date:specialDate,endDate:specialDate,startTime:'09:00',endTime:'17:00',dutyType:'訓練',alarm:{mode:'unconfigured'},status:'active'});
const dsoa:ManualOverride={id:'extra',type:'dsoa',date:specialDate,source:'Second Off',startTime:'17:00',endTime:'21:00',endNextDay:false,status:'active',alarm:{mode:'custom',config:evening}};
await db.put('overrides',dsoa);
assert.equal((await previewModification(db,{...base,date:specialDate,workItemId:dsoa.id})).ok,false);
assert.equal((await previewModification(db,{...custom,date:specialDate,workItemId:special.operationId,endTime:'17:01'})).ok,false);
assert.equal((await previewModification(db,{...custom,date:specialDate,workItemId:special.operationId,endTime:'17:00'})).ok,true);
await save({...base,date:specialDate,workItemId:special.operationId});
ops=await db.getAll('overrides');
const specialOff=resolver.resolve(specialDate,demoProfile,ops);
assert.deepEqual(specialOff.effectiveWorkItems.map(w=>w.kind),['dsoa']);
assert(getEffectiveAlarmOccurrences([specialOff],[morning]).some(o=>o.workType==='DSOA'));
assert(!dayActions(specialOff).some(a=>a.kind==='vacation'&&!a.operationId));
const longStart=date('2027-01-08'),longEnd=date('2027-01-11');
const long=await save({id:'long',type:'special-duty',date:longStart,endDate:longEnd,startTime:'09:00',endTime:'17:00',dutyType:'連續訓練',alarm:{mode:'unconfigured'},status:'active'});
await save({...base,date:date('2027-01-09'),workItemId:long.operationId});
ops=await db.getAll('overrides');
for(const day of ['2027-01-08','2027-01-09','2027-01-10','2027-01-11']){
 for(const item of resolver.resolve(day,demoProfile,ops).effectiveWorkItems)assert(workInterval(item).minutes>0);
}
assert((await changeOperation(db,{kind:'undo',historyId:long.id})).ok);
assert.equal((await db.getAll('overrides')).find(o=>o.type==='vacation'&&o.workItemId===long.operationId)?.status,'invalidated');
db.close();
console.log('Vacation presets, alarms, monthly badges, Vacation totals, Special Duty, DSOA and Undo passed');
