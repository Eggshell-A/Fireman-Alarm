import {validateAlarm,validateTime,specialAlarmBeforeStart} from '../domain/alarms';
export {builtinSounds,validateAlarm,validateTime} from '../domain/alarms';
import type {IDBPDatabase} from 'idb';
import type {AlarmConfig,NotificationConfig,UserProfile} from '../domain/types';
import type {AppSchema,DatabaseNamespace} from '../storage/schema';
import {stores} from '../storage/schema';
import {openAppDatabase} from '../storage/db';
import {validateProfile} from './operations';
export const defaultNotifications:NotificationConfig={id:'notifications',tomorrowDuty:{enabled:false,time:'20:00'},doubleRotaReminder:{enabled:false,time:'20:00'}};
export function newAlarm(number:number):AlarmConfig{return {id:crypto.randomUUID(),name:`上班鬧鐘 ${number}`,time:'07:00',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1};}
export function isOnboardingComplete(profile:unknown):profile is UserProfile{
 try{const p=profile as UserProfile;validateProfile(p);return p.setupCompleted===true&&typeof p.tutorialCompleted==='boolean'&&['light','dark'].includes(p.theme);}catch{return false;}
}
export function validateNotifications(n:NotificationConfig){if(n.id!=='notifications')throw new Error('通知設定無效');for(const reminder of [n.tomorrowDuty,n.doubleRotaReminder]){validateTime(reminder.time);if(typeof reminder.enabled!=='boolean')throw new Error('提醒開關無效');}}
export function identityChanged(a:UserProfile,b:UserProfile){return a.team!==b.team||a.rota.primary!==b.rota.primary||a.rota.secondary.number!==b.rota.secondary.number||a.rota.secondary.suffix!==b.rota.secondary.suffix;}
export interface SettingsSnapshot {profile?:UserProfile;alarms:AlarmConfig[];notifications:NotificationConfig;identityLocked:boolean}
export async function readSettings(db:IDBPDatabase<AppSchema>):Promise<SettingsSnapshot>{
 const tx=db.transaction(['profiles','alarms','notifications','overrides','history'],'readonly');
 const [profile,alarms,notifications,operations,history]=await Promise.all([tx.objectStore('profiles').get('profile'),tx.objectStore('alarms').getAll(),tx.objectStore('notifications').get('notifications'),tx.objectStore('overrides').count(),tx.objectStore('history').count()]);await tx.done;
 return {profile,alarms:alarms.sort((a,b)=>a.time.localeCompare(b.time)||a.id.localeCompare(b.id)),notifications:notifications??structuredClone(defaultNotifications),identityLocked:operations>0||history>0};
}
export async function completeSetup(db:IDBPDatabase<AppSchema>,profile:UserProfile,alarms:AlarmConfig[],notifications:NotificationConfig,{skipAlarms=false}={}){
 if(!isOnboardingComplete(profile))throw new Error('首次設定未完成或個人資料無效');
 if(!skipAlarms){
  if(!alarms.length)throw new Error('請建立至少一個上班鬧鐘；可確認後關閉');
  alarms.forEach(validateAlarm);
  if(new Set(alarms.map(a=>a.id)).size!==alarms.length)throw new Error('鬧鐘 ID 重複');
  validateNotifications(notifications);
 }
 const tx=db.transaction(['profiles','alarms','notifications','overrides','history'],'readwrite');
 try{
  const existing=await tx.objectStore('profiles').get('profile');
  if(isOnboardingComplete(existing))throw new Error('另一個分頁已完成設定，請重新載入');
  const count=(await tx.objectStore('overrides').count())+(await tx.objectStore('history').count());
  if(count&&(!existing||identityChanged(existing,profile)))throw new Error('已有操作／歷史，不能改變身份；請先重設 App');
  // Incomplete onboarding may contain partial alarm settings; finish with the reviewed draft atomically.
  if(!skipAlarms){
   await tx.objectStore('alarms').clear();
   for(const a of alarms)await tx.objectStore('alarms').add(a);
   await tx.objectStore('notifications').put(notifications);
  }
  await tx.objectStore('profiles').put(profile);
  await tx.done;
 }catch(e){try{tx.abort();}catch{}await tx.done.catch(()=>{});throw e;}
}
export class LastAlarmConfirmationRequired extends Error {constructor(){super('你即將關閉最後一個上班鬧鐘。之後即使系統判斷為 Duty，也不會有任何一般上班鬧鐘響起。確定繼續？');}}
export async function saveAlarm(db:IDBPDatabase<AppSchema>,alarm:AlarmConfig,confirmedLast=false){
 validateAlarm(alarm);
 const tx=db.transaction(['alarms','overrides'],'readwrite');
 const alarms=tx.objectStore('alarms');
 try{const all=await alarms.getAll();const old=all.find(a=>a.id===alarm.id);
 if(old?.enabled&&!alarm.enabled&&!all.some(a=>a.id!==alarm.id&&a.enabled)&&!confirmedLast)throw new LastAlarmConfirmationRequired();
 if(old?.time!==alarm.time){
  for(const op of await tx.objectStore('overrides').getAll()){
   if(op.status!=='active'||op.type!=='special-duty'||op.alarm.mode!=='existing-alarm'||!op.alarm.alarmIds.includes(alarm.id))continue;
   if(!specialAlarmBeforeStart(op,alarm.time)){
    throw new Error(`${op.date} 的 ${op.dutyType||'Special Duty'} 於 ${op.startTime??'09:00'} 開始。請選擇較早的時間或先更改該活動的鬧鐘。原時間已保留。`);
   }
  }
 }
 await alarms.put(alarm);await tx.done;
 }catch(e){try{tx.abort();}catch{}await tx.done.catch(()=>{});throw e;}
}
export async function deleteAlarm(db:IDBPDatabase<AppSchema>,id:string){
 const tx=db.transaction(['alarms','overrides'],'readwrite');
 const overrides=tx.objectStore('overrides');
 for(const op of await overrides.getAll()){
  if(op.type!=='special-duty'&&op.type!=='dsoa')continue;
  const selected=op.alarm;
  if(selected?.mode!=='existing-alarm'||!selected.alarmIds.includes(id))continue;
  const remaining=selected.alarmIds.filter(alarmId=>alarmId!==id);
  await overrides.put({...op,alarm:remaining.length?{...selected,alarmIds:remaining}:{mode:'unconfigured'}});
 }
 await tx.objectStore('alarms').delete(id);
 await tx.done;
}
export async function saveNotifications(db:IDBPDatabase<AppSchema>,n:NotificationConfig){validateNotifications(n);await db.put('notifications',n);}
export async function savePreference(db:IDBPDatabase<AppSchema>,patch:Partial<Pick<UserProfile,'theme'|'tutorialCompleted'|'countdownEnabled'|'alarmPauseAccepted'|'identityLockAccepted'>>){
 if(patch.countdownEnabled!==undefined&&typeof patch.countdownEnabled!=='boolean')throw new Error('倒數開關無效');
 if(patch.theme!==undefined&&!['light','dark'].includes(patch.theme))throw new Error('外觀設定無效');
 if(patch.tutorialCompleted!==undefined&&typeof patch.tutorialCompleted!=='boolean')throw new Error('教學狀態無效');
 const tx=db.transaction('profiles','readwrite');const p=await tx.store.get('profile');if(!p){await tx.done;throw new Error('請先完成設定');}
 await tx.store.put({...p,...patch});await tx.done;
}
/** Clear user records only. Bundled baseline and offline app assets are not user records. */
export async function resetAllUserData(){
 for(const namespace of ['live','demo','validation'] as DatabaseNamespace[]){const db=await openAppDatabase(namespace);try{const tx=db.transaction(stores,'readwrite');for(const name of stores)await tx.objectStore(name).clear();await tx.done;}finally{db.close();}}
}

/** Separate persistent pause flag; never rewrites individual alarm settings. */
export async function saveGlobalAlarmState(db:IDBPDatabase<AppSchema>,globallyPaused:boolean){
 if(typeof globallyPaused!=='boolean')throw new Error('鬧鐘暫停設定無效');
 const tx=db.transaction('profiles','readwrite');const p=await tx.store.get('profile');
 if(!p){await tx.done;throw new Error('請先完成設定');}
 await tx.store.put({...p,globalAlarmState:{globallyPaused}});await tx.done;
}
