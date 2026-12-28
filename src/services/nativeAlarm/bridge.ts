import {Capacitor,registerPlugin} from '@capacitor/core';
import type {NativeReminder} from '../../domain/nativeAlarm/reminders';
import type {NativeAlarmAdapter} from './adapter';
import {diffNativePlan,type NativeAlarmPlan,type NativePlannedAlarm,type NativePlanDiff,type NativeScheduledAlarm} from '../../domain/nativeAlarm/plan';
import {assessNativeHealth,type NativeCapabilities,type NativeAlarmHealth} from '../../domain/nativeAlarm/health';
import type {NativeAlarmEvent} from '../../domain/nativeAlarm/journal';

interface NativeAlarmPlugin {
 setAppearance(data:{theme:'light'|'dark'}):Promise<void>;
 getCapabilities():Promise<NativeCapabilities>;
 requestReminderAuthorization():Promise<void>;
 syncReminders(data:{reminders:NativeReminder[]}):Promise<void>;
 requestAuthorization():Promise<NativeCapabilities>;
 listScheduled():Promise<{alarms:NativeScheduledAlarm[]}>;
 applyDiff(data:{plan:NativeAlarmPlan;diff:NativePlanDiff}):Promise<void>;
 cancel(data:{nativeId:string}):Promise<void>;
 snooze(data:{nativeId:string}):Promise<void>;
 stop(data:{nativeId:string}):Promise<void>;
 readEventJournal():Promise<{events:NativeAlarmEvent[]}>;
 acknowledgeEvents(data:{eventIds:string[]}):Promise<void>;
 scheduleTestAlarm(data:{alarm:NativePlannedAlarm}):Promise<void>;
 scheduleCatchUp(data:{alarm:NativePlannedAlarm}):Promise<void>;
}
const plugin=registerPlugin<NativeAlarmPlugin>('NativeAlarm');
export function isNativeRuntime(){return Capacitor.isNativePlatform();}
export function syncNativeAppearance(theme:'light'|'dark'){if(Capacitor.getPlatform()==='ios')void plugin.setAppearance({theme}).catch(error=>console.error('Unable to update appearance',error));}
export function runtimeSource(){return isNativeRuntime()?'native':'pwa';}
export function createNativeAlarmAdapter():NativeAlarmAdapter{
 if(!isNativeRuntime())throw new Error('只可在原生 App 使用 Native Alarm');
 let lastHealth:NativeAlarmHealth|undefined;
 return {
  ...(Capacitor.getPlatform()==='ios'?{requestReminderAuthorization:()=>plugin.requestReminderAuthorization(),syncReminders:async(reminders:NativeReminder[])=>{await plugin.syncReminders({reminders});}}:{}),
  getCapabilities:()=>plugin.getCapabilities(),requestAuthorization:()=>plugin.requestAuthorization(),
  listScheduled:async()=>(await plugin.listScheduled()).alarms,
  syncAlarmPlan:async(plan,diff)=>{await plugin.applyDiff({plan,diff});},
  cancel:async nativeId=>{await plugin.cancel({nativeId});},snooze:async nativeId=>{await plugin.snooze({nativeId});},stop:async nativeId=>{await plugin.stop({nativeId});},
  reconcile:async plan=>{const caps=await plugin.getCapabilities();const actual=await plugin.listScheduled();lastHealth=assessNativeHealth(plan,actual.alarms.length,diffNativePlan(plan.alarms,actual.alarms),caps,Date.now(),'已核對 OS 排程');return lastHealth;},
  getHealth:async()=>lastHealth,readEventJournal:async()=>(await plugin.readEventJournal()).events,
  acknowledgeEvents:async eventIds=>{await plugin.acknowledgeEvents({eventIds});},scheduleTestAlarm:async alarm=>{await plugin.scheduleTestAlarm({alarm});},scheduleCatchUp:async alarm=>{await plugin.scheduleCatchUp({alarm});}
 };
}
