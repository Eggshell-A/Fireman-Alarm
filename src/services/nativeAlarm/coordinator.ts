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
import {buildNativeAlarmPlan,diffNativePlan,type NativeAlarmPlan,type NativePlanDiff} from '../../domain/nativeAlarm/plan';
import {assessNativeHealth,type NativeAlarmHealth} from '../../domain/nativeAlarm/health';
import {mergeNativeJournal} from '../../domain/nativeAlarm/journal';
import {nativeDeliveryGaps} from '../../domain/nativeAlarm/delivery';
import type {NativeAlarmAdapter} from './adapter';
import {Capacitor} from '@capacitor/core';
import type {NativeAlarmEvent} from '../../domain/nativeAlarm/journal';

export interface NativeDiagnostics {plan?:NativeAlarmPlan;actualIds:string[];diff?:NativePlanDiff;journalCount:number;journal?:NativeAlarmEvent[];error?:string}
export class NativeAlarmCoordinator {
 reminderStatus='尚未同步';health?:NativeAlarmHealth;diagnostics:NativeDiagnostics={actualIds:[],journalCount:0};logs:AlarmLogEntry[]=[];
 private busy=false;private pending=false;private retryTimer?:number;private listeners=new Set<()=>void>();
 constructor(private adapter:NativeAlarmAdapter,private space:DatabaseNamespace='live'){}
 subscribe(listener:()=>void){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
 private emit(){for(const listener of this.listeners)listener();}
 async sync(now=Date.now()){
  if(this.busy){this.pending=true;return;}this.busy=true;
  try{const db=await openAppDatabase(this.space);let occurrences:EffectiveAlarmOccurrence[];let reminders:NativeReminder[]=[];let previousPlan:NativeAlarmPlan|undefined;
   try{const snapshot=await readCalendarSnapshot(db);const today=hongKongToday(new Date(now));const days=Array.from({length:24},(_,i)=>finalScheduleResolver.resolve(addDays(today,i-3),snapshot.profile,snapshot.overrides));const settings=await db.get('notifications','notifications')??defaultNotifications;reminders=buildReminderPlan(days,settings,now);occurrences=getEffectiveAlarmOccurrences(days,snapshot.alarms,snapshot.profile.globalAlarmState?.globallyPaused===true);this.logs=await db.getAll('alarmLogs');previousPlan=(await db.get('nativePlan','desired'))?.plan;}finally{db.close();}
   const plan=buildNativeAlarmPlan(occurrences,now),caps=await this.adapter.getCapabilities(),actual=await this.adapter.listScheduled();
   const futureActual=actual.filter(a=>a.triggerInstant>now&&!a.catchUp&&!a.test);
   const diff=diffNativePlan(plan.alarms,futureActual);this.diagnostics={plan,actualIds:actual.map(a=>a.nativeId),diff,journalCount:0};
   const journal=await this.adapter.readEventJournal();this.diagnostics.journalCount=journal.length;this.diagnostics.journal=journal;
   if(journal.length){const db2=await openAppDatabase(this.space);try{const existing=await db2.getAll('alarmLogs');this.logs=mergeNativeJournal(existing,journal,occurrences);const tx=db2.transaction('alarmLogs','readwrite');for(const log of this.logs)await tx.store.put(log);await tx.done;}finally{db2.close();}await this.adapter.acknowledgeEvents(journal.map(x=>x.eventId));}
   if(caps.permission==='authorized'){
    const gaps=nativeDeliveryGaps(previousPlan?.alarms??[],new Set(occurrences.map(o=>o.occurrenceId)),this.logs,new Set(actual.map(a=>a.nativeId)),now);
    if(gaps.missed.length){const db3=await openAppDatabase(this.space);try{const tx=db3.transaction('alarmLogs','readwrite');for(const alarm of gaps.missed){const log:AlarmLogEntry={id:alarm.occurrenceId,occurrence:alarm.occurrenceSnapshot,scheduledTrigger:alarm.occurrenceSnapshot.triggerDateTime,snoozed:false,missed:true,status:'missed',updatedAt:now,runtimeSource:caps.platform==='ios'?'native-ios':'native-android'};await tx.store.put(log);this.logs.push(log);}await tx.done;}finally{db3.close();}}
    if(diff.add.length||diff.update.length||diff.cancel.length||diff.metadata.length)await this.adapter.syncAlarmPlan(plan,diff);
    for(const alarm of gaps.catchUp)await this.adapter.scheduleCatchUp({...alarm,triggerInstant:now+1500,occurrenceVersion:`catch-up-${now}`,catchUp:true});
    const db4=await openAppDatabase(this.space);try{await db4.put('nativePlan',{id:'desired',plan,syncedAt:now});}finally{db4.close();}
   }
   const after=(await this.adapter.listScheduled()).filter(a=>a.triggerInstant>now&&!a.catchUp&&!a.test),remaining=diffNativePlan(plan.alarms,after);
   this.health=assessNativeHealth(plan,after.length,remaining,caps,now,caps.permission==='authorized'?'已同步':'需要授權');
   if(this.adapter.syncReminders){try{if(caps.notification==='authorized'||!reminders.length){await this.adapter.syncReminders(reminders);this.reminderStatus=`已排程 ${reminders.length} 個提醒`; }else{await this.adapter.syncReminders([]);this.reminderStatus='提醒需要通知權限';}}catch(error){this.reminderStatus=`提醒同步失敗：${String(error)}`;}}
   this.logs.sort((a,b)=>b.scheduledTrigger-a.scheduledTrigger);this.diagnostics.actualIds=after.map(a=>a.nativeId);this.diagnostics.diff=remaining;this.diagnostics.error=undefined;if(this.retryTimer)clearTimeout(this.retryTimer);this.retryTimer=undefined;
  }catch(e){const error=String(e);this.diagnostics.error=error;const platform=Capacitor.getPlatform()==='android'?'android':'ios';this.health={state:'Error',capabilities:this.health?.capabilities??{platform,mode:platform==='ios'?'ios-notification':'android-exact',permission:'not-requested',notification:'not-requested',soundAvailable:false},desiredCount:this.diagnostics.plan?.alarms.length??0,scheduledCount:this.diagnostics.actualIds.length,diff:this.diagnostics.diff??{add:[],update:[],metadata:[],cancel:[]},lastSyncResult:`Error: ${error}`};if(!error.includes('請先完成個人設定')&&!this.retryTimer)this.retryTimer=window.setTimeout(()=>{this.retryTimer=undefined;void this.sync();},60000);}finally{this.busy=false;this.emit();if(this.pending){this.pending=false;void this.sync();}}
 }
 async requestReminderAuthorization(){if(!this.adapter.requestReminderAuthorization)throw new Error('此裝置尚不支援本機提醒');await this.adapter.requestReminderAuthorization();await this.sync();}
 async requestAuthorization(){await this.adapter.requestAuthorization();await this.sync();}
 async clearAll(){if(this.adapter.syncReminders)await this.adapter.syncReminders([]);for(const alarm of await this.adapter.listScheduled())await this.adapter.cancel(alarm.nativeId);const events=await this.adapter.readEventJournal();await this.adapter.acknowledgeEvents(events.map(x=>x.eventId));const db=await openAppDatabase(this.space);try{await db.delete('nativePlan','desired');}finally{db.close();}this.health=undefined;this.diagnostics={actualIds:[],journalCount:0};this.emit();}
 async test(){const now=Date.now(),date=hongKongToday(new Date(now));const occurrence:EffectiveAlarmOccurrence={occurrenceId:`native-test-${now}`,sourceAlarmId:'test',workItemId:'test',scheduleDate:date,triggerDate:date,triggerDateTime:now+60000,alarmLabel:'測試原生鬧鐘',alarmType:'normal',workType:'Normal Duty',workStartTime:'09:00',workEndTime:'09:00',workEndNextDay:true,sound:{kind:'builtin',id:'default'},vibration:true,verificationStatus:'verified',snoozeMinutes:5,maxSnoozes:1,test:true};const alarm={occurrenceId:occurrence.occurrenceId,nativeId:crypto.randomUUID(),sourceAlarmId:'test',workItemId:'test',scheduleDate:date,triggerInstant:now+60000,hongKongDateTime:new Date(now+60000).toISOString(),label:'測試原生鬧鐘',workType:'Normal Duty' as const,soundKey:'default',vibration:true,snoozeMinutes:5 as const,maxSnoozes:1 as const,verificationStatus:'verified' as const,display:{workStartTime:'',workEndTime:'',workEndNextDay:false},occurrenceVersion:'test',metadataVersion:'test',occurrenceSnapshot:occurrence,test:true};await this.adapter.scheduleTestAlarm(alarm);}
}
