import {openAppDatabase} from '../../storage/db';
import type {DatabaseNamespace} from '../../storage/schema';
import {addDays} from '../../domain/clock';
import {buildReminderPlan,type NativeReminder} from '../../domain/nativeAlarm/reminders';
import {defaultNotifications} from '../settings';
import {hongKongToday} from '../../domain/schedule/calendarView';
import {finalScheduleResolver} from '../schedule';
import {readCalendarSnapshot} from '../calendar';
import {getEffectiveAlarmOccurrences} from '../../domain/alarmRuntime/occurrences';
import type {AlarmLogEntry,EffectiveAlarmOccurrence} from '../../domain/alarmRuntime/types';
import {buildNativeAlarmPlan,reconcileNativePlan,toNativePlannedAlarm,type NativeAlarmPlan,type NativePlanDiff} from '../../domain/nativeAlarm/plan';
import {assessNativeHealth,type NativeAlarmHealth} from '../../domain/nativeAlarm/health';
import {mergeNativeJournal} from '../../domain/nativeAlarm/journal';
import {nativeDeliveryGaps} from '../../domain/nativeAlarm/delivery';
import type {NativeAlarmAdapter} from './adapter';
import {Capacitor} from '@capacitor/core';
import type {NativeAlarmEvent} from '../../domain/nativeAlarm/journal';

export interface NativeDiagnostics {plan?:NativeAlarmPlan;actualIds:string[];diff?:NativePlanDiff;journalCount:number;journal?:NativeAlarmEvent[];error?:string}
export class NativeAlarmCoordinator {
 reminderStatus='尚未同步';health?:NativeAlarmHealth;diagnostics:NativeDiagnostics={actualIds:[],journalCount:0};logs:AlarmLogEntry[]=[];
 private inFlight?:Promise<void>;private pending?:number;private resetting?:Promise<void>;
 private generation=0;
 private unconfirmedIds=new Set<string>();
 private testWrites=new Map<string,Promise<void>>();
 private retryTimer?:number;private listeners=new Set<()=>void>();
 constructor(private adapter:NativeAlarmAdapter,private space:DatabaseNamespace='live'){}
 subscribe(listener:()=>void){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
 private emit(){for(const listener of this.listeners)listener();}
 private cancelRetry(){
  if(this.retryTimer!==undefined)clearTimeout(this.retryTimer);
  this.retryTimer=undefined;
 }
 sync(now=Date.now()):Promise<void>{
  if(this.resetting)return Promise.resolve();
  if(this.inFlight){this.pending=now;return this.inFlight;}
  this.inFlight=this.syncOnce(now).finally(()=>{
   this.inFlight=undefined;
   const next=this.pending;this.pending=undefined;
   if(this.resetting)return;
   this.emit();
   if(next!==undefined)void this.sync(next);
  });
  return this.inFlight;
 }
 private async syncOnce(now:number){
  try{const db=await openAppDatabase(this.space);let occurrences:EffectiveAlarmOccurrence[];let reminders:NativeReminder[]=[];let previousPlan:NativeAlarmPlan|undefined;
   try{const snapshot=await readCalendarSnapshot(db);const today=hongKongToday(new Date(now));const days=Array.from({length:24},(_,i)=>finalScheduleResolver.resolve(addDays(today,i-3),snapshot.profile,snapshot.overrides));const settings=await db.get('notifications','notifications')??defaultNotifications;reminders=buildReminderPlan(days,settings,now);occurrences=getEffectiveAlarmOccurrences(days,snapshot.alarms,snapshot.profile.globalAlarmState?.globallyPaused===true);this.logs=await db.getAll('alarmLogs');previousPlan=(await db.get('nativePlan','desired'))?.plan;}finally{db.close();}
   const plan=buildNativeAlarmPlan(occurrences,now),caps=await this.adapter.getCapabilities(),actual=await this.adapter.listScheduled();
   const eligible=new Set(occurrences.map(o=>o.occurrenceId));
   const {diff}=reconcileNativePlan(plan,actual,eligible);this.diagnostics={plan,actualIds:actual.map(a=>a.nativeId),diff,journalCount:0};
   const journal=await this.adapter.readEventJournal();this.diagnostics.journalCount=journal.length;this.diagnostics.journal=journal;
   if(this.resetting)return;
   if(journal.length){const db2=await openAppDatabase(this.space);try{const existing=await db2.getAll('alarmLogs');this.logs=mergeNativeJournal(existing,journal,occurrences);const tx=db2.transaction('alarmLogs','readwrite');for(const log of this.logs)await tx.store.put(log);await tx.done;}finally{db2.close();}await this.adapter.acknowledgeEvents(journal.map(x=>x.eventId));}
   if(caps.permission==='authorized'){
    const gaps=nativeDeliveryGaps(previousPlan?.alarms??[],eligible,this.logs,new Set(actual.map(a=>a.nativeId)),now);
    if(gaps.missed.length){const db3=await openAppDatabase(this.space);try{const tx=db3.transaction('alarmLogs','readwrite');for(const alarm of gaps.missed){const log:AlarmLogEntry={id:alarm.occurrenceId,occurrence:alarm.occurrenceSnapshot,scheduledTrigger:alarm.occurrenceSnapshot.triggerDateTime,snoozed:false,missed:true,status:'missed',updatedAt:now,runtimeSource:caps.platform==='ios'?'native-ios':'native-android'};await tx.store.put(log);this.logs.push(log);}await tx.done;}finally{db3.close();}}
    if(this.resetting)return;
    if(diff.add.length||diff.update.length||diff.cancel.length||diff.metadata.length){
     // A partial write may finish after a reset starts, before the desired plan is saved.
     for(const alarm of [...diff.add,...diff.update])this.unconfirmedIds.add(alarm.nativeId);
     await this.adapter.syncAlarmPlan(plan,diff);
    }
    for(const alarm of gaps.catchUp){
     if(this.resetting)return;
     await this.adapter.scheduleCatchUp({...alarm,triggerInstant:now+1500,occurrenceVersion:`catch-up-${now}`,catchUp:true});
    }
    if(this.resetting)return;
    const db4=await openAppDatabase(this.space);try{await db4.put('nativePlan',{id:'desired',plan,syncedAt:now});}finally{db4.close();}
   }
   const {scheduled:after,snoozeTimes,diff:remaining}=reconcileNativePlan(plan,await this.adapter.listScheduled(),eligible);
   if(this.resetting)return;
   if(caps.permission==='authorized')this.unconfirmedIds.clear();
   this.health=assessNativeHealth(plan,after.length,remaining,caps,now,caps.permission==='authorized'?'已同步':'需要授權');
   if(snoozeTimes.length){
    this.health.desiredCount+=snoozeTimes.length;
    this.health.nextAlarmAt=Math.min(this.health.nextAlarmAt??Infinity,...snoozeTimes);
   }
   if(this.adapter.syncReminders){try{if(caps.notification==='authorized'||!reminders.length){await this.adapter.syncReminders(reminders);this.reminderStatus=`已排程 ${reminders.length} 個提醒`; }else{await this.adapter.syncReminders([]);this.reminderStatus='提醒需要通知權限';}}catch(error){this.reminderStatus=`提醒同步失敗：${String(error)}`;}}
   this.logs.sort((a,b)=>b.scheduledTrigger-a.scheduledTrigger);this.diagnostics.actualIds=after.map(a=>a.nativeId);this.diagnostics.diff=remaining;this.diagnostics.error=undefined;this.cancelRetry();
  }catch(e){
   if(this.resetting)return;
   this.recordError(e);
   const generation=this.generation;
   if(!String(e).includes('請先完成個人設定')&&this.retryTimer===undefined)this.retryTimer=window.setTimeout(()=>{
    if(generation!==this.generation)return;
    this.retryTimer=undefined;void this.sync();
   },60000);
  }
 }
 private recordError(e:unknown){
  const error=String(e);this.diagnostics.error=error;
  const platform=Capacitor.getPlatform()==='android'?'android':'ios';
  this.health={state:'Error',capabilities:this.health?.capabilities??{platform,mode:platform==='ios'?'ios-notification':'android-exact',permission:'not-requested',notification:'not-requested',soundAvailable:false},desiredCount:this.diagnostics.plan?.alarms.length??0,scheduledCount:this.diagnostics.actualIds.length,diff:this.diagnostics.diff??{add:[],update:[],metadata:[],cancel:[]},lastSyncResult:`Error: ${error}`};
 }
 async requestReminderAuthorization(){
  if(this.resetting)return;
  if(!this.adapter.requestReminderAuthorization)throw new Error('此裝置尚不支援本機提醒');
  const generation=this.generation;
  await this.adapter.requestReminderAuthorization();
  if(generation===this.generation)await this.sync();
 }
 async requestAuthorization(){
  if(this.resetting)return;
  const generation=this.generation;
  await this.adapter.requestAuthorization();
  if(generation===this.generation)await this.sync();
 }
 /** Keep wake, retry and pending syncs out until native cleanup and the settings transaction finish. */
 clearAll(resetData?:()=>Promise<void>):Promise<void>{
  if(this.resetting)return this.resetting;
  this.generation++;this.pending=undefined;this.cancelRetry();
  this.resetting=this.clearAfterSync(resetData)
   .catch(error=>{this.recordError(error);throw error;})
   .finally(()=>{this.resetting=undefined;this.emit();});
  return this.resetting;
 }
 private async clearAfterSync(resetData?:()=>Promise<void>){
  await this.inFlight;
  await Promise.allSettled(this.testWrites.values());
  const db=await openAppDatabase(this.space);
  try{
   const saved=(await db.get('nativePlan','desired'))?.plan.alarms??[];
   const listed=await this.adapter.listScheduled();
   const ids=new Set([...this.testWrites.keys(),...this.unconfirmedIds,...this.diagnostics.actualIds,...listed.map(a=>a.nativeId),...saved.map(a=>a.nativeId)]);
   for(const id of ids)await this.adapter.cancel(id);
   await this.adapter.syncReminders?.([]);
   if((await this.adapter.listScheduled()).length)throw new Error('裝置仍保留鬧鐘，請重試重設');
   const events=await this.adapter.readEventJournal();
   await this.adapter.acknowledgeEvents(events.map(x=>x.eventId));
   if((await this.adapter.readEventJournal()).length)throw new Error('裝置仍保留鬧鐘事件，請重試重設');
   if(resetData)await resetData();
   else await db.delete('nativePlan','desired');
  }finally{db.close();}
  this.health=undefined;this.diagnostics={actualIds:[],journalCount:0};
  this.reminderStatus='尚未同步';this.logs=[];this.unconfirmedIds.clear();this.testWrites.clear();
 }
 async test(){
  if(this.resetting)return;
  const now=Date.now(),date=hongKongToday(new Date(now));
  const occurrence:EffectiveAlarmOccurrence={occurrenceId:`native-test-${now}`,sourceAlarmId:'test',workItemId:'test',scheduleDate:date,triggerDate:date,triggerDateTime:now+60000,alarmLabel:'測試原生鬧鐘',alarmType:'normal',workType:'Normal Duty',workStartTime:'09:00',workEndTime:'09:00',workEndNextDay:true,sound:{kind:'builtin',id:'default'},vibration:true,verificationStatus:'verified',snoozeMinutes:5,maxSnoozes:1,test:true};
  const alarm={...toNativePlannedAlarm(occurrence),nativeId:crypto.randomUUID()};
  // iOS test deliveries are not returned by listScheduled().
  const write=this.adapter.scheduleTestAlarm(alarm);
  this.testWrites.set(alarm.nativeId,write);
  await write;
 }
}
