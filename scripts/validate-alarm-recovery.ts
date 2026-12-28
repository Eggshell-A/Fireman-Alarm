import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {after,beforeEach,test} from 'node:test';
import {openAppDatabase} from '../src/storage/db';
import {stores} from '../src/storage/schema';
import {demoProfile} from '../src/services/demo';
import {defaultNotifications,saveGlobalAlarmState} from '../src/services/settings';
import type {AlarmConfig} from '../src/domain/types';
import {parseDateKey} from '../src/domain/validation/date';
import type {NativeAlarmAdapter} from '../src/services/nativeAlarm/adapter';
import type {NativePlannedAlarm,NativePlanDiff,NativeAlarmPlan} from '../src/domain/nativeAlarm/plan';
import type {NativeAlarmEvent} from '../src/domain/nativeAlarm/journal';
import type {NativeReminder} from '../src/domain/nativeAlarm/reminders';
import {NativeAlarmCoordinator} from '../src/services/nativeAlarm/coordinator';
import * as runtime from '../src/services/alarmRuntime/engine';

const minute=60000;
const at=Date.parse('2027-01-07T06:30:00+08:00');
const before=at-86400000;
const alarm:AlarmConfig={id:'wake',name:'Wake',enabled:true,time:'06:30',ringtone:{kind:'builtin',id:'chime'},vibration:false,snoozeMinutes:5,maxSnoozes:1};
const db=await openAppDatabase('validation');
const storage=new Map<string,string>();
const played:string[]=[];
Object.assign(globalThis,{
 localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)},
 document:{visibilityState:'visible'},
 window:{setTimeout},
 Audio:class {constructor(private src:string){} async play(){played.push(this.src);} pause(){}}
});
async function clearData(){for(const store of stores)await db.clear(store);}
beforeEach(async()=>{
 storage.clear();played.length=0;await clearData();
 await db.put('profiles',demoProfile);
 await db.put('alarms',alarm);
});
after(()=>db.close());
const dayOff=()=>db.put('overrides',{id:'off',status:'active',type:'alarm-off',date:parseDateKey('2027-01-07')});
const edits={
 'global pause':()=>saveGlobalAlarmState(db,true),
 'day off':dayOff,
 'delete':()=>db.delete('alarms','wake'),
 'move':()=>db.put('alarms',{...alarm,time:'07:30'}),
};

// The iOS bridge lists the original alarm with a pending second delivery.
// AlarmKit uses a second UUID, while notification fallback keeps the first ID.
class Device {
 alarms:NativePlannedAlarm[]=[];
 journal:NativeAlarmEvent[]=[];
 reminders:NativeReminder[]=[];
 mode:'alarmkit'|'ios-notification'='alarmkit';
 async getCapabilities(){return {platform:'ios',mode:this.mode,permission:'authorized',notification:'authorized',soundAvailable:true} as const;}
 async listScheduled(){return this.alarms.slice();}
 async readEventJournal(){return this.journal.slice();}
 async acknowledgeEvents(ids:string[]){this.journal=this.journal.filter(e=>!ids.includes(e.eventId));}
 async cancel(id:string){this.alarms=this.alarms.filter(a=>a.nativeId!==id);}
 async syncReminders(list:NativeReminder[]){this.reminders=list;}
 async syncAlarmPlan(_plan:NativeAlarmPlan,diff:NativePlanDiff){
  for(const id of diff.cancel)await this.cancel(id);
  for(const item of [...diff.update,...diff.add,...diff.metadata]){
   this.alarms=this.alarms.filter(a=>a.nativeId!==item.nativeId);
   this.alarms.push(item);
  }
 }
 async scheduleCatchUp(item:NativePlannedAlarm){this.alarms.push(item);}
 coordinator(){return new NativeAlarmCoordinator(this as unknown as NativeAlarmAdapter,'validation');}
 snooze(){
  const first=this.alarms[0];
  assert.equal(first.triggerInstant,at);
  const second={...first,snoozedOnce:true,secondDueAt:at+5*minute,...(this.mode==='alarmkit'?{secondNativeId:'second'}:{})};
  this.alarms[0]=second;
  this.journal.push({eventId:'s',occurrenceId:first.occurrenceId,kind:'snoozed',at,platform:'ios',occurrenceSnapshot:first.occurrenceSnapshot});
  return second;
 }
}

for(const mode of ['alarmkit','ios-notification'] as const){
 test('B08 '+mode+' retains exactly one eligible snooze across restarts',async()=>{
  const phone=new Device();phone.mode=mode;
  await phone.coordinator().sync(before);
  const second=phone.snooze();
  await phone.coordinator().sync(at+minute);
  const reloaded=phone.coordinator();await reloaded.sync(at+2*minute);
  assert.deepEqual(phone.alarms.filter(a=>a.nativeId===second.nativeId),[second]);
  assert.equal(reloaded.health?.nextAlarmAt,at+5*minute);
  assert.equal(reloaded.health?.scheduledCount,phone.alarms.length);
  assert.equal(reloaded.logs[0].snoozed,true);
 });
 for(const [name,edit] of Object.entries(edits))test('B08 '+mode+' removes snooze on '+name,async()=>{
  const phone=new Device();phone.mode=mode;
  await phone.coordinator().sync(before);
  const second=phone.snooze();
  await edit();
  const reloaded=phone.coordinator();await reloaded.sync(at+minute);
  assert(!phone.alarms.some(a=>a.nativeId===second.nativeId));
  assert.equal(reloaded.health?.scheduledCount,phone.alarms.length);
  if(name==='move')assert.equal(reloaded.health?.nextAlarmAt,at+60*minute);
  assert.equal(reloaded.logs[0].snoozed,true);
 });
}
test('B08 a failed snooze cancellation is visible on readback',async()=>{
 const phone=new Device();const c=phone.coordinator();await c.sync(before);phone.snooze();
 await dayOff();
 phone.cancel=async()=>{};
 await c.sync(at+minute);
 assert.equal(c.health?.state,'Needs Sync');
 assert.equal(c.health?.scheduledCount,phone.alarms.length);
});

function gate(){
 let release!:()=>void,enter!:()=>void;
 const held=new Promise<void>(r=>release=r),entered=new Promise<void>(r=>enter=r);
 return {entered,release,wait:()=>{enter();return held;}};
}
for(const stage of ['read','write','last write','verify','reminders'])test('B09 reset during '+stage+' waits for device and blocks re-entry until settings are erased',async()=>{
 await db.put('notifications',{...defaultNotifications,tomorrowDuty:{enabled:true,time:'20:00'}});
 const phone=new Device(),c=phone.coordinator(),block=gate();
 const list=phone.listScheduled.bind(phone),apply=phone.syncAlarmPlan.bind(phone),remind=phone.syncReminders.bind(phone);
 let reads=0;
 phone.listScheduled=async()=>{reads++;if((stage==='read'&&reads===1)||(stage==='verify'&&reads===2))await block.wait();return list();};
 phone.syncAlarmPlan=async(plan,diff)=>{
  if(stage==='write')await block.wait();
  if(stage==='last write'){
   await apply(plan,{...diff,add:diff.add.slice(0,-1)});
   await block.wait();
   return apply(plan,{...diff,add:diff.add.slice(-1)});
  }
  await apply(plan,diff);
 };
 phone.syncReminders=async list=>{if(stage==='reminders'&&list.length)await block.wait();await remind(list);};
 const sync=c.sync(before);await block.entered;
 const queued=c.sync(before);
 const reset=c.clearAll(async()=>{
  assert.equal(phone.alarms.length,0);
  assert.equal(phone.reminders.length,0);
  await c.sync(before);
  await clearData();
 });
 block.release();await Promise.all([sync,queued,reset]);
 assert.equal(await db.get('profiles','profile'),undefined);
 assert.equal(await db.get('nativePlan','desired'),undefined);
 assert.equal(phone.alarms.length,0);assert.equal(phone.reminders.length,0);
 assert.equal(c.health,undefined);assert.equal(c.logs.length,0);
});
test('B09 failed cancellation retains settings and IDs for retry',async()=>{
 const phone=new Device(),c=phone.coordinator();await c.sync(before);
 const cancel=phone.cancel.bind(phone);phone.cancel=async()=>{};
 await assert.rejects(c.clearAll(clearData));
 assert(await db.get('profiles','profile'));
 assert(await db.get('nativePlan','desired'));
 phone.cancel=cancel;await c.clearAll(clearData);
 assert.equal(phone.alarms.length,0);assert.equal(await db.count('profiles'),0);
});
test('B09 clearAll cancels persisted IDs even if device temporarily hides its list',async()=>{
 const phone=new Device(),c=phone.coordinator();await c.sync(before);
 phone.listScheduled=async()=>[];
 await c.clearAll(clearData);
 assert.equal(phone.alarms.length,0);
});
test('B09 reset remembers IDs from a write completed after permission vanished',async()=>{
 const phone=new Device(),c=phone.coordinator(),block=gate();
 const apply=phone.syncAlarmPlan.bind(phone);
 phone.syncAlarmPlan=async(plan,diff)=>{await block.wait();await apply(plan,diff);};
 const sync=c.sync(before);await block.entered;
 phone.listScheduled=async()=>[];
 const reset=c.clearAll(clearData);
 block.release();await Promise.all([sync,reset]);
 assert.equal(phone.alarms.length,0);
});
test('B09 authorization completed after reset cannot restore the previous sync',async()=>{
 const block=gate();
 class AuthorizingDevice extends Device {
  async requestAuthorization(){await block.wait();return this.getCapabilities();}
 }
 const phone=new AuthorizingDevice(),c=phone.coordinator();
 const auth=c.requestAuthorization();await block.entered;
 await c.clearAll(clearData);
 block.release();await auth;
 assert.equal(c.health,undefined);
});
test('B09 reset includes a test alarm in flight and blocks another during data erasure',async()=>{
 const block=gate();
 class TestingDevice extends Device {
  async scheduleTestAlarm(alarm:NativePlannedAlarm){await block.wait();this.alarms.push(alarm);}
  // Native test deliveries are not part of the iOS rolling plan.
  async listScheduled(){return this.alarms.filter(alarm=>!alarm.test);}
 }
 const phone=new TestingDevice(),c=phone.coordinator();
 const scheduling=c.test();await block.entered;
 const reset=c.clearAll(async()=>{await c.test();await clearData();});
 block.release();await Promise.all([scheduling,reset]);
 assert.equal(phone.alarms.length,0);
});
test('B09 after a standalone reset, no scheduled retry may rebuild the old plan',async()=>{
 const phone=new Device(),c=phone.coordinator();
 const apply=phone.syncAlarmPlan.bind(phone);
 phone.syncAlarmPlan=async()=>{throw new Error('device not ready');};
 let deferred:(()=>void)|undefined;
 const oldTimeout=window.setTimeout;
 try{
  Object.assign(window,{setTimeout:(action:()=>void)=>{deferred=action;return 7;}});
  await c.sync(before);
  assert.equal(c.health?.state,'Error');assert(deferred);
  phone.syncAlarmPlan=apply;
  await c.clearAll();
  deferred();
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(c.health,undefined);
  assert.equal(await db.count('nativePlan'),0);
 }finally{window.setTimeout=oldTimeout;}
});
test('B09 reset rejects on unacknowledged events and unlocks for retry',async()=>{
 const phone=new Device(),c=phone.coordinator();await c.sync(before);phone.snooze();
 const acknowledge=phone.acknowledgeEvents.bind(phone);phone.acknowledgeEvents=async()=>{};
 await assert.rejects(c.clearAll(clearData));
 assert(await db.get('profiles','profile'));
 phone.acknowledgeEvents=acknowledge;await c.clearAll(clearData);
 assert.equal(phone.journal.length,0);
});

async function load(atTime:number){
 const engine=new runtime.AlarmRuntimeEngine('validation',()=>atTime);
 await engine.reconcile();
 return engine;
}
for(const minutes of [5,30,31,48*60])test('B10 restore at +'+minutes+' minutes uses the inclusive 30-minute window',async()=>{
 await load(at);played.length=0;
 const engine=await load(at+minutes*minute);
 assert.equal(!!engine.view.session,minutes<=30);
 assert.equal(played.length,minutes<=30?1:0);
 assert.equal(!!(await db.get('runtime','active-session')),minutes<=30);
 assert.equal(engine.view.logs[0].actualTriggerAt,at);
 assert.equal(engine.view.logs[0].status,minutes<=30?'ringing':'missed');
});
for(const [name,edit] of Object.entries(edits))test('B10 stale ring after '+name+' remains in history only',async()=>{
 await load(at);played.length=0;await edit();
 const engine=await load(at+5*minute);
 assert.equal(!!engine.view.session,false);
 assert.equal(played.length,0);
 assert.equal(await db.get('runtime','active-session'),undefined);
 assert.equal(engine.view.logs[0].status,'stopped');
 assert.equal(engine.view.logs[0].actualTriggerAt,at);
});
test('B10 paused two days later clears the persisted session even without current occurrences',async()=>{
 await load(at);await saveGlobalAlarmState(db,true);played.length=0;
 const engine=await load(at+48*60*minute);
 assert.equal(!!engine.view.session,false);assert.equal(played.length,0);
 assert.equal(await db.count('alarmLogs'),1);assert.equal(await db.get('runtime','active-session'),undefined);
});
test('B10 mixed session only resumes the remaining eligible member with its own sound',async()=>{
 await db.put('alarms',{...alarm,id:'z',ringtone:{kind:'builtin',id:'pulse'}});
 const original=await load(at);assert.equal(original.view.session?.occurrences.length,2);
 await db.delete('alarms','wake');
 const engine=await load(at+5*minute);
 assert.deepEqual(engine.view.session?.occurrences.map(o=>o.sourceAlarmId),['z']);
 assert.equal(engine.view.session?.sound.id,'pulse');
 assert.equal(engine.view.logs.length,2);
 const saved=await db.get('runtime','active-session');
 assert(saved&&'session' in saved&&saved.session.occurrences.length===1);
});
test('B10 a late joiner retains its own recovery window after the first member expires',async()=>{
 await db.put('alarms',{...alarm,id:'later',time:'06:35'});
 const engine=await load(at);
 await engine.reconcile(at+5*minute);
 assert.equal(engine.view.session?.occurrences.length,2);
 const recovered=await load(at+31*minute);
 assert.deepEqual(recovered.view.session?.occurrences.map(o=>o.sourceAlarmId),['later']);
 assert.equal(recovered.view.session?.startedAt,at+5*minute);
 assert.equal(recovered.view.session?.joinedCount,0);
 assert.equal(recovered.view.logs.find(l=>l.occurrence.sourceAlarmId==='wake')?.status,'missed');
});
test('B10 restored second ring counts its grace period from the snooze due time',async()=>{
 const first=await load(at);await first.snooze();
 await load(at+5*minute);
 const resumed=await load(at+35*minute);
 assert.equal(resumed.view.session?.occurrences.length,1);
 const expired=await load(at+36*minute);
 assert.equal(expired.view.session,undefined);
 assert.equal(expired.view.logs[0]?.snoozed,true);
});
for(const snoozed of [false,true])test('B10 suspended PWA closes '+(snoozed?'snooze':'active ring')+' without deleting history',async()=>{
 const engine=await load(at);if(snoozed)await engine.snooze();
 await runtime.discardPausedSession('validation');
 assert.equal(await db.get('runtime','active-session'),undefined);
 const [log]=await db.getAll('alarmLogs');assert.equal(log.snoozed,snoozed);assert.equal(log.status,'stopped');
 const reloaded=await load(at+5*minute);
 assert.equal(reloaded.view.session,undefined);
});
