import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {openAppDatabase} from '../src/storage/db';
import {stores} from '../src/storage/schema';
import {demoProfile} from '../src/services/demo';
import {saveProfile,changeOperation} from '../src/services/operations';
import {previewModification} from '../src/services/calendar';
import {baseScheduleResolver,finalScheduleResolver as resolver,holidayProvider} from '../src/services/schedule';
import {classifyDsoaSource,dsoaPresets,interval,mealStatus,timeOffInterval,timelineWarnings} from '../src/domain/schedule/work';
import {actualRotaOff,rangeScheduleSummary,getNextActualWork} from '../src/domain/schedule/dashboard';
import {alarmDescription,detectDoubleRota} from '../src/domain/schedule/calendarView';
import {datesForYear} from '../src/domain/schedule/projection';
import {addDays,atHongKong} from '../src/domain/clock';
import {fixtureOfficialSource,reconcileOfficialSource,bundledHolidayProvider} from '../src/domain/schedule/reconciliation';
import {importOfficialSource,loadOfficialSource} from '../src/services/officialSource';
import type {ManualOverride} from '../src/domain/types';

const checks:string[]=[];
const db=await openAppDatabase('validation');for(const s of stores)await db.clear(s);await saveProfile(db,demoProfile);
const base={id:'draft',status:'active' as const};
async function plan(op:ManualOverride,replaceIds:string[]=[]){return previewModification(db,op,replaceIds);}
async function save(op:ManualOverride,replaceIds:string[]=[]){const p=await plan(op,replaceIds);assert(p.ok,JSON.stringify(p));const r=await changeOperation(db,replaceIds.length?{kind:'replace',operation:op,replaceIds,expectedToken:p.token}:{kind:'add',operation:op,requirePreview:true,expectedToken:p.token});assert(r.ok,JSON.stringify(r));return r;}
function state(date:string){return resolver.resolve(date,demoProfile,[]);}
assert.equal(baseScheduleResolver.resolve('2027-05-04','A').rota.sourceCells[0].secondary,'9A');
assert.equal(state('2027-01-01').verificationStatus,'verified');
assert.equal(state('2028-01-01').verificationStatus,'projected');
assert.equal(state('2028-01-01').holidayStatus,'unavailable');
assert.equal(bundledHolidayProvider.get('2028-01-01' as never).status,'unavailable');
assert.deepEqual(dsoaPresets('正 R').map(x=>x.label),['09:00–21:00','09:00–翌日09:00','21:00–翌日09:00']);
assert.equal(dsoaPresets('First Off').length,1);assert.equal(dsoaPresets('Second Off').length,1);
assert.equal(classifyDsoaSource('2027-01-01' as never,'A',baseScheduleResolver,state('2027-01-01').rotaMatch,'Off'),'正 R');
assert.equal(classifyDsoaSource('2027-01-02' as never,'A',baseScheduleResolver,[],'Off'),'First Off');
assert.equal(classifyDsoaSource('2027-01-03' as never,'A',baseScheduleResolver,[],'Off'),'Second Off');
const cdOff:ManualOverride={...base,id:'cd-off',type:'change-duty',sourceDate:'2027-01-07' as never,targetDate:'2027-01-06' as never,counterpartyTeam:state('2027-01-06').base.dutyTeam};
const crOff:ManualOverride={...base,id:'cr-off',type:'rota-swap',rotaSlot:'primary',originalRotaOffDate:'2027-01-01' as never,newRotaOffDate:'2027-01-07' as never};
assert(resolver.conflicts({...base,type:'dsoa',date:'2027-01-07' as never,source:'First Off',startTime:'09:00',endTime:'21:00',endNextDay:false},demoProfile,[cdOff]).length);
assert(resolver.conflicts({...base,type:'dsoa',date:'2027-01-07' as never,source:'First Off',startTime:'09:00',endTime:'21:00',endNextDay:false},demoProfile,[crOff]).length);checks.push('CD Off remains ineligible; CR Off cannot be classified as First Off');
assert.equal(interval('2027-01-01' as never,'09:17','18:43',false).minutes,566);
assert.equal(interval('2027-01-01' as never,'23:30','00:30',true).minutes,60);
assert.throws(()=>interval('2027-01-01' as never,'09:00','09:01',true));checks.push('verified 2027 retained; projected future; DSOA sources/presets/arbitrary minutes/24h limit');
const customAlarm={id:'dsoa-alarm',name:'DSOA',time:'08:00',enabled:true,ringtone:{kind:'builtin' as const,id:'default'},vibration:true,snoozeMinutes:5 as const,maxSnoozes:1 as const};
const alarmDsoa:ManualOverride={...base,id:'alarm-dsoa',type:'dsoa',date:'2027-01-03' as never,source:'Second Off',startTime:'09:00',endTime:'21:00',endNextDay:false,alarm:{mode:'custom',config:customAlarm}};
const alarmDay=resolver.resolve(alarmDsoa.date,demoProfile,[alarmDsoa]);assert.equal(alarmDescription(alarmDay,[]).alarms[0]?.id,customAlarm.id);assert.equal(alarmDescription(alarmDay,[],true).alarms.length,0);
assert.equal(alarmDescription(resolver.resolve(alarmDsoa.date,demoProfile,[alarmDsoa,{...base,id:'alarm-off',type:'alarm-off',date:alarmDsoa.date}]),[]).alarms.length,0);
const referenced={...alarmDsoa,alarm:{mode:'existing-alarm' as const,alarmIds:[customAlarm.id]}};assert.equal(alarmDescription(resolver.resolve(alarmDsoa.date,demoProfile,[referenced]),[customAlarm]).alarms.length,1);checks.push('DSOA optional/custom/referenced alarms obey global pause and day Alarm Off');

const dsoa:ManualOverride={...base,type:'dsoa',date:'2027-01-01' as never,source:'正 R',startTime:'09:00',endTime:'21:00',endNextDay:false};
let p=await plan(dsoa);assert(p.ok);const dsoaSaved=await save(dsoa);
let ops=await db.getAll('overrides');let r=resolver.resolve(dsoa.date,demoProfile,ops);assert.equal(r.finalDutyState,'Off');assert.equal(r.effectiveWorkItems[0].kind,'dsoa');assert(!actualRotaOff(r));assert(!(await plan(dsoa)).ok);
let stats=rangeScheduleSummary(datesForYear(2027).map(date=>resolver.resolve(date,demoProfile,ops)),ops,'2027-01-01','2027-01-01');assert.equal(stats.dsoaCount,1);assert.equal(stats.dsoaMinutes,720);assert.equal(stats.dutyCount,0);assert.equal(stats.offCount,0);assert.equal(stats.rotaCount,0);checks.push('DSOA-only retains Off/Rota source but excludes effective Off/Rota/Duty statistics and duplicate DSOA');
const originalDr=detectDoubleRota(datesForYear(2027).map(date=>resolver.resolve(date,demoProfile)));const changedDr=detectDoubleRota(datesForYear(2027).map(date=>resolver.resolve(date,demoProfile,ops)));assert(originalDr.has(dsoa.date));assert(!changedDr.has(dsoa.date));checks.push('natural Double Rota removed while one Rota day carries DSOA');

const savedDsoa=ops.find(o=>o.type==='dsoa')!;
const off:ManualOverride={...base,type:'time-off',date:dsoa.date,parentWorkItemId:savedDsoa.id,startTime:'12:00',endTime:'13:00',startNextDay:false,endNextDay:false};
await save(off);ops=await db.getAll('overrides');r=resolver.resolve(dsoa.date,demoProfile,ops);assert.equal(r.effectiveWorkItems.length,1);assert.equal(timeOffInterval(ops.find(o=>o.type==='time-off') as Extract<ManualOverride,{type:'time-off'}>).minutes,60);assert.equal(mealStatus(r.effectiveWorkItems[0],ops.filter((o):o is Extract<ManualOverride,{type:'time-off'}>=>o.type==='time-off'&&o.status==='active')).eligible,false);assert(!(await plan({...off,startTime:'12:30',endTime:'13:30'})).ok);checks.push('Time-off parent, duration, meal fragment and same-parent overlap');

const cr:ManualOverride={...base,type:'rota-swap',rotaSlot:'primary',originalRotaOffDate:dsoa.date,newRotaOffDate:'2027-01-07' as never};
p=await plan(cr);assert(p.ok,JSON.stringify(p));assert.equal(p.invalidated.length,2);const crSaved=await save(cr);ops=await db.getAll('overrides');assert.equal(ops.find(o=>o.type==='dsoa')?.status,'invalidated');assert.equal(ops.find(o=>o.type==='time-off')?.status,'invalidated');assert(ops.filter(o=>o.status==='invalidated').every(o=>o.invalidatedByOperationId===ops.find(x=>x.type==='rota-swap')?.id));
const undoPreview=await changeOperation(db,{kind:'undo',historyId:crSaved.historyId,previewOnly:true});assert(undoPreview.ok);assert.equal(undoPreview.preview?.restoredIds.length,2);assert.equal((await db.getAll('overrides')).find(o=>o.type==='dsoa')?.status,'invalidated');
const undo=await changeOperation(db,{kind:'undo',historyId:crSaved.historyId});assert(undo.ok,JSON.stringify(undo));ops=await db.getAll('overrides');assert.equal(ops.find(o=>o.type==='dsoa')?.status,'active');assert.equal(ops.find(o=>o.type==='time-off')?.status,'active');checks.push('CR invalidates DSOA/linked Time-off with causal IDs; selected Undo restores only those records');

const cdDsoa:ManualOverride={...base,type:'dsoa',date:'2027-01-06' as never,source:'Second Off',startTime:'09:00',endTime:'21:00',endNextDay:false};await save(cdDsoa);const cdDsoaId=(await db.getAll('overrides')).find(o=>o.type==='dsoa'&&o.date===cdDsoa.date)!.id;
await save({...off,date:cdDsoa.date,parentWorkItemId:cdDsoaId});
const cd:ManualOverride={...base,type:'change-duty',sourceDate:'2027-01-07' as never,targetDate:cdDsoa.date,counterpartyTeam:state(cdDsoa.date).base.dutyTeam};p=await plan(cd);assert(p.ok,JSON.stringify(p));assert.equal(p.invalidated.length,2);const cdSaved=await save(cd);assert.equal((await db.get('overrides',cdDsoaId))?.status,'invalidated');assert((await changeOperation(db,{kind:'undo',historyId:cdSaved.historyId})).ok);assert.equal((await db.get('overrides',cdDsoaId))?.status,'active');checks.push('CD equivalent DSOA/Time-off causal invalidation and targeted restoration');
const restCandidate={...cdDsoa,startTime:'18:00',endTime:'23:30'};p=await plan(restCandidate,[cdDsoaId]);assert(p.ok,JSON.stringify(p));assert(p.warnings.some(w=>w.type==='rest'&&w.minutes===570));checks.push('DSOA → Normal Duty 9h30 rest reported as a soft warning');

const first:ManualOverride={...base,type:'dsoa',date:'2027-01-02' as never,source:'First Off',startTime:'21:00',endTime:'09:00',endNextDay:true};
await save(first);const special:ManualOverride={...base,type:'special-duty',date:first.date,dutyType:'訓練',startTime:'10:00',endTime:'22:00',endNextDay:false,alarm:{mode:'custom',config:{id:'test-special',name:'test',time:'09:00',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1}}};p=await plan(special);assert(p.ok);assert(p.warnings.some(w=>w.type==='overlap'));await save(special);ops=await db.getAll('overrides');r=resolver.resolve(first.date,demoProfile,ops);assert.equal(r.effectiveWorkItems.length,2);assert.equal(r.finalDutyState,'Duty');assert(timelineWarnings(r.effectiveWorkItems).some(w=>w.type==='overlap'));checks.push('Special + DSOA coexist; overlap is warning and both work items persist');
const savedSpecial=ops.find(o=>o.type==='special-duty')!;await save({...off,date:first.date,parentWorkItemId:savedSpecial.id,startTime:'20:00',endTime:'21:00',startNextDay:false,endNextDay:false});
const specialEdit={...special,endTime:'19:00'};p=await plan(specialEdit,[savedSpecial.id]);assert(p.ok,JSON.stringify(p));assert.equal(p.invalidated.filter(o=>o.type==='time-off').length,1);const edited=await save(specialEdit,[savedSpecial.id]);assert.equal((await db.getAll('overrides')).find(o=>o.type==='time-off'&&o.parentWorkItemId===savedSpecial.id)?.status,'invalidated');assert((await changeOperation(db,{kind:'undo',historyId:edited.historyId})).ok);assert.equal((await db.get('overrides',savedSpecial.id))?.status,'active');assert.equal((await db.getAll('overrides')).find(o=>o.type==='time-off'&&o.parentWorkItemId===savedSpecial.id)?.status,'active');checks.push('parent interval edit invalidates out-of-range Time-off; Undo restores only causally linked child and old parent');
const firstId=(await db.getAll('overrides')).find(o=>o.type==='dsoa'&&o.date===first.date)!.id;
await save({...off,date:first.date,parentWorkItemId:firstId,startTime:'21:00',endTime:'21:30',startNextDay:false,endNextDay:false});
p=await plan({...off,date:first.date,parentWorkItemId:savedSpecial.id,startTime:'21:00',endTime:'21:30',startNextDay:false,endNextDay:false});assert(p.ok,JSON.stringify(p));assert(p.warnings.some(w=>w.type==='time-off-overlap'));checks.push('different-parent Time-off overlap is a soft warning');

const future=state('2028-01-01');const after108=state(addDays('2028-01-01',108));assert.equal(future.base.dutyTeam,after108.base.dutyTeam);assert.deepEqual(future.rota.sourceCells.map(c=>[c.primary,c.secondary]),after108.rota.sourceCells.map(c=>[c.primary,c.secondary]));
const priorAnchor=state(addDays('2028-01-01',-108));assert.equal(future.base.dutyTeam,priorAnchor.base.dutyTeam);assert.deepEqual(future.rota.sourceCells.map(c=>[c.primary,c.secondary]),priorAnchor.rota.sourceCells.map(c=>[c.primary,c.secondary]));
const dec31=state('2027-12-31'),jan1=state('2028-01-01');assert.notEqual(dec31.base.dutyTeam,jan1.base.dutyTeam);const futureOff=datesForYear(2028).find(d=>classifyDsoaSource(d,'A',baseScheduleResolver,state(d).rotaMatch,state(d).systemState)==='First Off')!;assert.equal(classifyDsoaSource(addDays(futureOff,1),'A',baseScheduleResolver,state(addDays(futureOff,1)).rotaMatch,state(addDays(futureOff,1)).systemState),'Second Off');
assert.equal(getNextActualWork([resolver.resolve('2027-01-02',demoProfile,ops)],atHongKong('2027-01-02','09:00'))?.items[0].kind,'specialDuty');checks.push('108-day projected sequence and Next Actual Work');
const normalId=`normal:2027-01-07:A`;
await save({...off,date:'2027-01-07' as never,parentWorkItemId:normalId,startTime:'09:17',endTime:'10:03',startNextDay:false,endNextDay:false});
await save({...off,date:'2027-01-07' as never,parentWorkItemId:normalId,startTime:'01:00',endTime:'02:00',startNextDay:true,endNextDay:true});
const full:ManualOverride={...off,date:'2027-01-10' as never,parentWorkItemId:'normal:2027-01-10:A',startTime:'09:00',endTime:'09:00',startNextDay:false,endNextDay:true};p=await plan(full);assert(p.ok);assert(p.warnings.some(w=>w.type==='meal'));await save(full);ops=await db.getAll('overrides');stats=rangeScheduleSummary(datesForYear(2027).map(date=>resolver.resolve(date,demoProfile,ops)),ops,'2027-01-07','2027-01-07');assert.equal(stats.timeOffCount,2);assert.equal(stats.timeOffMinutes,106);checks.push('multiple/cross-midnight/full-duty Time-off, minute-based duration, month attribution and meal warning');
const projectedDate='2028-01-01' as never,projected=baseScheduleResolver.resolve(projectedDate,'A');const sourceCells=projected.rota.sourceCells.map(c=>({...c}));
const sameSource=fixtureOfficialSource([{date:projectedDate,dutyTeam:projected.base.dutyTeam,isPublicHoliday:false}],sourceCells);
const same=reconcileOfficialSource(sameSource,[projectedDate],demoProfile,[]);assert.equal(same.differences.length,0);assert.equal(same.resolver.resolve(projectedDate,demoProfile).verificationStatus,'verified');
const differentTeam=projected.base.dutyTeam==='A'?'B':'A';const changedSource=fixtureOfficialSource([{date:projectedDate,dutyTeam:differentTeam,isPublicHoliday:false}],sourceCells);
const alarmOff:ManualOverride={...base,id:'manual-future',type:'alarm-off',date:projectedDate};const changed=reconcileOfficialSource(changedSource,[projectedDate],demoProfile,[alarmOff]);assert.equal(changed.differences.length,1);assert.equal(changed.differences[0].manualOperationIds[0],alarmOff.id);assert.equal(changed.resolver.resolve(projectedDate,demoProfile,[alarmOff]).verificationStatus,'verified');checks.push('official-source same/different fixture, verification promotion, manual-operation conflict report, holiday unavailable');
const dutyFuture=datesForYear(2028).find(date=>resolver.resolve(date,demoProfile).systemState==='Duty')!;const dutyFutureSource=baseScheduleResolver.resolve(dutyFuture,demoProfile.team);const incompatible=fixtureOfficialSource([{date:dutyFuture,dutyTeam:dutyFutureSource.base.dutyTeam==='A'?'B':'A',isPublicHoliday:false}],[...dutyFutureSource.rota.sourceCells]);const sourceConflict=reconcileOfficialSource(incompatible,[dutyFuture],demoProfile,[{...alarmOff,date:dutyFuture}]);assert(sourceConflict.differences[0].conflicts.some(c=>c.reason.includes('Alarm Off')));checks.push('official Source change surfaces an existing manual Alarm Off conflict without deleting it');
assert((await changeOperation(db,{kind:'undo',historyId:dsoaSaved.historyId})).ok);ops=await db.getAll('overrides');assert.equal(ops.find(o=>o.id===savedDsoa.id)?.status,'reverted');assert.equal(ops.find(o=>o.type==='time-off'&&o.parentWorkItemId===savedDsoa.id)?.status,'invalidated');assert(actualRotaOff(resolver.resolve(dsoa.date,demoProfile,ops)));assert(detectDoubleRota(datesForYear(2027).map(date=>resolver.resolve(date,demoProfile,ops))).has(dsoa.date));checks.push('deleting DSOA invalidates child, restores Rota and naturally recalculates Double Rota');
const officialRecord={id:projectedDate,date:projectedDate,day:{date:projectedDate,dutyTeam:projected.base.dutyTeam,isPublicHoliday:false},cells:sourceCells,source:'verified fixture',verifiedAt:'2028-01-01T00:00:00Z'};assert((await importOfficialSource(db,[officialRecord],demoProfile,ops)).applied);assert.equal(baseScheduleResolver.resolve(projectedDate,'A').verificationStatus,'verified');
assert.equal(holidayProvider.get(projectedDate).status,'verified');
const before=JSON.stringify(await db.getAll('overrides'));db.close();const reopened=await openAppDatabase('validation');assert.equal(JSON.stringify(await reopened.getAll('overrides')),before);reopened.close();checks.push('IndexedDB reload persistence');
const reloaded=await openAppDatabase('validation');await loadOfficialSource(reloaded);assert.equal(baseScheduleResolver.resolve(projectedDate,'A').verificationStatus,'verified');reloaded.close();const live=await openAppDatabase('live');await loadOfficialSource(live);assert.equal(baseScheduleResolver.resolve(projectedDate,'A').verificationStatus,'projected');live.close();checks.push('v3 official source persists after reload and remains isolated from live');
console.log(JSON.stringify({status:'passed',checks},null,2));
