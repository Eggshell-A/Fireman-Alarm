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
import {workInterval} from '../src/domain/schedule/work';
import type {AlarmConfig,ManualOverride,SickLeave,SpecialDuty} from '../src/domain/types';

const db=await openAppDatabase('validation');
await saveProfile(db,demoProfile);
const alarm:AlarmConfig={id:'morning',name:'上班鬧鐘',enabled:true,time:'08:10',ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1};
await db.put('alarms',alarm);
const duty=date('2027-01-07'),off=date('2027-01-03');
const leaveAt=(day:SickLeave['date']):SickLeave=>({id:'draft-sick',type:'sick-leave',date:day,status:'active'});
const specialAt=(day:SpecialDuty['date']):SpecialDuty=>({id:'draft-special',type:'special-duty',status:'active',date:day,endDate:day,startTime:'10:00',endTime:'16:00',dutyType:'訓練',alarm:{mode:'custom',config:{...alarm,id:'special-alarm'}}});
async function save(operation:ManualOverride){
 const plan=await previewModification(db,operation);
 assert(plan.ok,JSON.stringify(plan));
 const result=await changeOperation(db,{kind:'add',operation,requirePreview:true,expectedToken:plan.token});
 assert(result.ok,JSON.stringify(result));
 return result.historyId;
}
assert(dayActions(resolver.resolve(duty,demoProfile)).some(action=>action.kind==='sick-leave'));
assert.equal((await previewModification(db,leaveAt(off))).ok,false);
await save(specialAt(duty));
let current=resolver.resolve(duty,demoProfile,await db.getAll('overrides'));
assert.equal(getEffectiveAlarmOccurrences([current],[alarm]).length,2);
const sickHistory=await save(leaveAt(duty));
let ops=await db.getAll('overrides');
current=resolver.resolve(duty,demoProfile,ops);
assert.equal(current.finalDutyState,'Off');
assert.deepEqual(current.effectiveWorkItems,[]);
assert.deepEqual(getEffectiveAlarmOccurrences([current],[alarm]),[]);
assert.equal((await previewModification(db,leaveAt(duty))).ok,false);
assert.equal(rangeScheduleSummary([current],ops,duty,duty).sickLeaveCount,1);
assert(buildMonthView(resolver,demoProfile,ops,[],2027,1,datesForYear(2027)).days.find(day=>day.date===duty)?.badges.includes('S'));
assert((await changeOperation(db,{kind:'undo',historyId:sickHistory})).ok);
current=resolver.resolve(duty,demoProfile,await db.getAll('overrides'));
assert.equal(current.finalDutyState,'Duty');
assert.equal(getEffectiveAlarmOccurrences([current],[alarm]).length,2);

const dsoa:ManualOverride={type:'dsoa',id:'dsoa',status:'active',date:off,source:'Second Off',startTime:'18:00',endTime:'21:00',endNextDay:false,
 alarm:{mode:'custom',config:{...alarm,id:'dsoa-alarm',time:'17:00'}}};
await save(dsoa);
assert(!dayActions(resolver.resolve(off,demoProfile,await db.getAll('overrides'))).some(action=>action.kind==='sick-leave'));
await save(specialAt(off));
await save(leaveAt(off));
current=resolver.resolve(off,demoProfile,await db.getAll('overrides'));
assert.equal(current.finalDutyState,'Off');
assert.deepEqual(current.effectiveWorkItems.map(item=>item.kind),['dsoa']);
assert.deepEqual(getEffectiveAlarmOccurrences([current],[alarm]).map(o=>o.sourceAlarmId),['dsoa-alarm']);

const multiStart=date('2027-02-01'),sickDay=date('2027-02-02'),afterSick=date('2027-02-03');
await save({...specialAt(multiStart),endDate:afterSick,endTime:'17:00'});
await save(leaveAt(sickDay));
ops=await db.getAll('overrides');
assert(!resolver.resolve(sickDay,demoProfile,ops).effectiveWorkItems.some(item=>item.kind!=='dsoa'));
assert.equal(workInterval(resolver.resolve(multiStart,demoProfile,ops).effectiveWorkItems.find(item=>item.kind==='specialDuty')!).minutes,1380);
assert.equal(workInterval(resolver.resolve(afterSick,demoProfile,ops).effectiveWorkItems.find(item=>item.kind==='specialDuty')!).minutes,480);
db.close();
console.log('Sick Leave state, scheduled alarms, DSOA preservation, cross-day work and statistics passed');
