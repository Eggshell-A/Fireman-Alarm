import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {openAppDatabase} from '../src/storage/db';
import {demoProfile} from '../src/services/demo';
import {newAlarm,saveAlarm,completeSetup,defaultNotifications,deleteAlarm} from '../src/services/settings';
import {planModification} from '../src/domain/schedule/modification';
import {finalScheduleResolver} from '../src/services/schedule';
import {parseDateKey} from '../src/domain/validation/date';
import {ModificationPreview} from '../src/features/calendar/ModificationForm';
import {getEffectiveAlarmOccurrences} from '../src/domain/alarmRuntime/occurrences';
import type {Dsoa,SpecialDuty} from '../src/domain/types';

const date=parseDateKey('2027-01-03');
const config={...newAlarm(1),time:'08:00',enabled:false};
const dsoa:Dsoa={type:'dsoa',id:'shift',date,status:'active',source:'Second Off',startTime:'09:00',endTime:'09:00',endNextDay:true};
const duty:SpecialDuty={id:'s',type:'special-duty',status:'active',date,endDate:date,pattern:'continuous',startTime:'09:00',endTime:'17:00',endNextDay:false,dutyType:'課程',alarm:{mode:'existing-alarm',alarmIds:[config.id]}};
const plan=(op:Dsoa|SpecialDuty)=>planModification(finalScheduleResolver,{profile:demoProfile,alarms:[config],overrides:[],history:[]},op);

test('B04 explicit DSOA alarm references need one live ID, no selection remains valid',()=>{
 assert(plan(dsoa).ok);
 for(const alarmIds of [[],['missing'],[config.id,config.id]]){
  assert.equal(plan({...dsoa,alarm:{mode:'existing-alarm',alarmIds}}).ok,false);
 }
 const next=plan({...dsoa,alarm:{mode:'existing-alarm',alarmIds:[config.id],day:'next-day'}});
 assert(next.ok);
 assert.match(renderToStaticMarkup(createElement(ModificationPreview,{plan:next})),/翌日 08:00/);
 assert.equal(getEffectiveAlarmOccurrences(next.rows.map(r=>r.after),[config]).length,1);
 assert.equal(getEffectiveAlarmOccurrences(next.rows.map(r=>r.after),[config],true).length,0);
});

test('B04 shared alarm time changes are atomic, including disabled ordinary alarms',async()=>{
 const db=await openAppDatabase('validation');
 try{
  assert(plan(duty).ok);
  await saveAlarm(db,config);
  await db.put('overrides',duty);
  for(const time of ['09:00','10:00']){
   await assert.rejects(saveAlarm(db,{...config,time}),/09:00/);
   assert.equal((await db.get('alarms',config.id))?.time,'08:00');
   const legacy=getEffectiveAlarmOccurrences([finalScheduleResolver.resolve(date,demoProfile,[duty])],[{...config,time}]);
   assert.equal(legacy.length,0,'legacy invalid alarm must never ring after start');
  }
  await saveAlarm(db,{...config,time:'08:59'});
  await deleteAlarm(db,config.id);
  const removed=await db.get('overrides',duty.id);
  assert(removed?.type==='special-duty'&&removed.alarm.mode==='unconfigured');
 }finally{db.close();}
});

test('B03 suspended onboarding retains partial preferences and creates no implicit 07:00 alarm',async()=>{
 const db=await openAppDatabase('demo');
 try{
  await assert.rejects(completeSetup(db,demoProfile,[],defaultNotifications));
  await completeSetup(db,demoProfile,[],defaultNotifications,{skipAlarms:true});
  assert.equal(await db.count('alarms'),0);
  await db.delete('profiles','profile');
  await saveAlarm(db,config);
  const notifications={...defaultNotifications,tomorrowDuty:{enabled:true,time:'19:45'}};
  await db.put('notifications',notifications);
  await completeSetup(db,demoProfile,[],defaultNotifications,{skipAlarms:true});
  assert.deepEqual(await db.getAll('alarms'),[config]);
  assert.deepEqual(await db.get('notifications','notifications'),notifications);
 }finally{db.close();}
});

test('paused work changes retain the original hidden alarm without authorizing new or changed references',()=>{
 const source={profile:demoProfile,alarms:[config],overrides:[duty],history:[]};
 const edit={...duty,id:'preview',startTime:'07:45'};
 assert(!planModification(finalScheduleResolver,source,edit,[duty.id]).ok);
 const saved=planModification(finalScheduleResolver,source,edit,[duty.id],{preserveExistingAlarm:true});
 assert(saved.ok&&saved.operation.type==='special-duty');
 assert.deepEqual(saved.operation.alarm,duty.alarm);
 assert.equal(getEffectiveAlarmOccurrences(saved.rows.map(r=>r.after),[config]).length,0);
 const broken:Dsoa={...dsoa,alarm:{mode:'existing-alarm',alarmIds:[]}};
 assert(!planModification(finalScheduleResolver,{...source,overrides:[]},broken,[],{preserveExistingAlarm:true}).ok);
 assert(planModification(finalScheduleResolver,{...source,overrides:[broken]},{...broken,id:'edit'},[broken.id],{preserveExistingAlarm:true}).ok);
});
