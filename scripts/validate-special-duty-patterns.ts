import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {openAppDatabase} from '../src/storage/db';
import {demoProfile} from '../src/services/demo';
import {saveProfile,changeOperation} from '../src/services/operations';
import {previewModification} from '../src/services/calendar';
import {finalScheduleResolver as resolver} from '../src/services/schedule';
import {affectedDates} from '../src/domain/schedule/finalSchedule';
import {countedTimeOffMinutes,defaultClaimTimeOff,specialDutyMinutes,timeOffInterval,workInterval} from '../src/domain/schedule/work';
import {rangeScheduleSummary} from '../src/domain/schedule/dashboard';
import {getEffectiveAlarmOccurrences} from '../src/domain/alarmRuntime/occurrences';
import {parseDateKey as date} from '../src/domain/validation/date';
import type {ManualOverride,SpecialDuty,TimeOff} from '../src/domain/types';

const db=await openAppDatabase('validation');
await saveProfile(db,demoProfile);
const continuous:SpecialDuty={id:'draft',type:'special-duty',status:'active',date:date('2027-02-01'),endDate:date('2027-02-16'),startTime:'09:00',endTime:'09:00',dutyType:'連續當值',alarm:{mode:'unconfigured'}};
async function save(operation:ManualOverride,replaceIds:string[]=[]){
 const plan=await previewModification(db,operation,replaceIds);
 assert(plan.ok,JSON.stringify(plan));
 const result=await changeOperation(db,replaceIds.length?
  {kind:'replace',operation,replaceIds,expectedToken:plan.token}:
  {kind:'add',operation,requirePreview:true,expectedToken:plan.token});
 assert(result.ok,JSON.stringify(result));
 const entry=await db.get('history',result.historyId);
 assert(entry);
 return entry.operationId;
}
const parent=await save(continuous);
const firstDay=resolver.resolve(continuous.date,demoProfile,await db.getAll('overrides'));
const work=firstDay.effectiveWorkItems.find(w=>w.id===parent)!;
const base={id:'claim',type:'time-off',status:'active',date:continuous.date,parentWorkItemId:parent,purpose:'earn'} as const;
const previousClaim=await save({...base,...defaultClaimTimeOff(work,continuous.date)});
const old=await db.get('overrides',previousClaim) as TimeOff;
assert.equal(timeOffInterval(old).minutes,900);
const fullClaim={...base,...defaultClaimTimeOff(work,continuous.date,true)};
assert.equal(timeOffInterval(fullClaim).minutes,360*60);
assert.equal((await previewModification(db,fullClaim)).ok,false);
await save(fullClaim,[previousClaim]);
const ops=await db.getAll('overrides');
assert.equal(rangeScheduleSummary(affectedDates(continuous).map(d=>resolver.resolve(d,demoProfile,ops)),ops,continuous.date,continuous.endDate!).claimTimeOffMinutes,360*60);
const longUse={...fullClaim,purpose:'use' as const,endDate:date('2027-02-02'),endTime:'10:00'};
const tooLong=await previewModification(db,{...longUse,endDate:date('2027-02-16'),endTime:'09:01'});
assert(!tooLong.ok&&tooLong.conflicts.some(c=>c.reason.includes('完全位於所選工作時段內')));
await save(longUse);
assert.equal(timeOffInterval(longUse).minutes,25*60);

const daily:SpecialDuty={...continuous,date:date('2027-03-01'),endDate:date('2027-03-15'),pattern:'daily',endTime:'17:00',endNextDay:false,
 alarm:{mode:'custom',config:{id:'daily-alarm',name:'測試',time:'08:00',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1}}};
const dailyId=await save(daily);
const dailyOps=await db.getAll('overrides');
const resolved=affectedDates(daily).map(d=>resolver.resolve(d,demoProfile,dailyOps));
const sessions=resolved.flatMap(d=>d.effectiveWorkItems.filter(w=>w.sourceOperationId===dailyId));
assert.equal(sessions.length,15);
assert.equal(new Set(sessions.map(w=>w.id)).size,15);
assert.equal(sessions.reduce((n,w)=>n+workInterval(w).minutes,0),120*60);
assert.equal(specialDutyMinutes(daily),120*60);
assert.equal(getEffectiveAlarmOccurrences(resolved,[]).length,1);
const second=sessions[1];
await save({...base,date:second.date,parentWorkItemId:second.id,...defaultClaimTimeOff(second,second.date,true)});
assert.equal(timeOffInterval({...base,date:second.date,...defaultClaimTimeOff(second,second.date,true)}).minutes,480);
const lastDay=continuous.endDate!;
const overtime:TimeOff={...base,date:lastDay,startTime:'09:00',endTime:'12:00',startNextDay:false,endNextDay:false};
assert.equal((await previewModification(db,{...overtime,purpose:'use'})).ok,false);
await save(overtime);
const dailyOvertime={...base,date:sessions[2].date,parentWorkItemId:sessions[2].id,startTime:'17:00',endTime:'20:00',startNextDay:false,endNextDay:false};
assert.equal((await previewModification(db,{...dailyOvertime,purpose:'use'})).ok,false);
await save(dailyOvertime);
const multiDayClaim:TimeOff={...base,date:sessions[3].date,parentWorkItemId:sessions[3].id,dailyRange:true,
 startTime:'13:00',endTime:'12:00',endDate:daily.endDate,startNextDay:false,endNextDay:false};
const rangePreview=await previewModification(db,multiDayClaim);
assert(rangePreview.ok&&rangePreview.operation.type==='time-off');
assert.equal(countedTimeOffMinutes(rangePreview.operation),87*60);
const rangeId=await save(multiDayClaim);
const storedRange=await db.get('overrides',rangeId);
assert(storedRange?.type==='time-off');
assert.equal(countedTimeOffMinutes(storedRange),87*60);
const later=sessions[4];
assert.equal((await previewModification(db,{...base,date:later.date,parentWorkItemId:later.id,startTime:'09:00',endTime:'10:00',startNextDay:false,endNextDay:false})).ok,false);
const rangeOps=await db.getAll('overrides');
assert.equal(rangeScheduleSummary(affectedDates(daily).map(d=>resolver.resolve(d,demoProfile,rangeOps)),rangeOps,daily.date,daily.endDate!).claimTimeOffMinutes,(87+8+3)*60);
const overnight={...daily,startTime:'21:00',endTime:'09:00',endNextDay:true};
assert.equal(specialDutyMinutes(overnight),180*60);
db.close();
console.log('360-hour continuous claim correction, 15 daily shifts, overnight shifts and one start alarm passed');
