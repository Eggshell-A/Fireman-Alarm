import {openAppDatabase} from '../../storage/db';
import type {IDBPTransaction} from 'idb';
import type {AppSchema,DatabaseNamespace} from '../../storage/schema';
import type {AlarmConfig} from '../../domain/types';
import type {EffectiveAlarmOccurrence,RingSession,RuntimeRecord,AlarmLogEntry,RuntimeSessionRecord,RuntimeMetaRecord} from '../../domain/alarmRuntime/types';
import {getEffectiveAlarmOccurrences} from '../../domain/alarmRuntime/occurrences';
import {canSnooze,dueDecision,mergeRing,SNOOZE_MS} from '../../domain/alarmRuntime/lifecycle';
import {addDays} from '../../domain/clock';
import {hongKongToday} from '../../domain/schedule/calendarView';
import {readCalendarSnapshot} from '../calendar';
import {finalScheduleResolver} from '../schedule';
import {AlarmAudioAdapter,AlarmNotificationAdapter,testOccurrence,VibrationAdapter} from './adapters';
import {webPushOwnsOccurrence} from '../webPush/client';

export interface RuntimeView {session?:RingSession;records:RuntimeRecord[];logs:AlarmLogEntry[];next?:{occurrence:EffectiveAlarmOccurrence;at:number};audioBlocked:boolean;leader:boolean;testSnoozed?:boolean;demoVibrationUnavailable?:boolean;error?:string}
type Listener=(view:RuntimeView)=>void;
const leaseMs=12000;
type RuntimeTransaction=IDBPTransaction<AppSchema,('runtime'|'alarmLogs')[],'readwrite'>;

function runtimeLog(record:RuntimeRecord,now:number):AlarmLogEntry{
 return {id:record.id,occurrence:record.occurrence,scheduledTrigger:record.occurrence.triggerDateTime,actualTriggerAt:record.actualTriggerAt,snoozeDueAt:record.snoozeDueAt,stoppedAt:record.stoppedAt,snoozed:record.snoozedOnce,missed:record.status==='missed',status:record.status,updatedAt:now,runtimeSource:'pwa'};
}

async function finishInactive(tx:RuntimeTransaction,record:RuntimeRecord,now:number,missed=false){
 const ended:RuntimeRecord=missed?{...record,status:'missed',missedAt:now}:{...record,status:'stopped',stoppedAt:now};
 await tx.objectStore('runtime').put(ended);
 await tx.objectStore('alarmLogs').put(runtimeLog(ended,now));
 return ended;
}

/** A suspended browser must not start the scheduler just to clear a previous session. */
export async function discardPausedSession(space:DatabaseNamespace){
 const db=await openAppDatabase(space);
 try{
  const tx=db.transaction(['runtime','alarmLogs'],'readwrite');
  const now=Date.now();
  for(const record of await tx.objectStore('runtime').getAll()){
   if('status' in record&&(record.status==='ringing'||record.status==='snoozed'))await finishInactive(tx,record,now);
  }
  await tx.objectStore('runtime').delete('active-session');
  await tx.done;
 }finally{db.close();}
}

/** Recheck each saved member before playing it again. A follower only filters its view. */
async function restoreSession(session:RingSession,byId:Map<string,RuntimeRecord>,eligible:Set<string>,now:number,tx?:RuntimeTransaction){
 const valid:EffectiveAlarmOccurrence[]=[];
 for(const occurrence of session.occurrences){
  const record=byId.get(occurrence.occurrenceId);
  if(record?.status!=='ringing'||record.sessionId!==session.id)continue;
  const decision=dueDecision(record.snoozeDueAt??occurrence.triggerDateTime,now);
  if(eligible.has(record.id)&&decision==='ring')valid.push(occurrence);
  else if(tx)byId.set(record.id,await finishInactive(tx,record,now,decision==='missed'));
 }
 if(valid.length&&valid.length===session.occurrences.length)return session;
 if(!valid.length){
  if(tx)await tx.objectStore('runtime').delete('active-session');
  return undefined;
 }
 const startedAt=byId.get(valid[0].occurrenceId)?.actualTriggerAt??session.startedAt;
 const restored={...session,startedAt,occurrences:valid,sound:valid[0].sound,joinedCount:Math.min(session.joinedCount,valid.length-1)};
 if(tx)await tx.objectStore('runtime').put({id:'active-session',session:restored});
 return restored;
}

export class AlarmRuntimeEngine {
 private space:DatabaseNamespace;private now:()=>number;private demoNow?:number;private listeners=new Set<Listener>();private timer?:number;private channel?:BroadcastChannel;private token=crypto.randomUUID();private audio=new AlarmAudioAdapter();private vibration=new VibrationAdapter();private notification=new AlarmNotificationAdapter();private working=false;private testSession?:RingSession;private testOccurrence?:EffectiveAlarmOccurrence;private testSnoozed=false;private testDue?:number;private currentSoundSession?:string;private suppressedSessions=new Set<string>();private fallbackSnoozes=new Map<string,RuntimeRecord>();
 view:RuntimeView={records:[],logs:[],audioBlocked:false,leader:false};
 constructor(space:DatabaseNamespace,now:()=>number=()=>Date.now()){this.space=space;this.now=now;}
 subscribe(listener:Listener){this.listeners.add(listener);listener(this.view);return()=>this.listeners.delete(listener);}
 private emit(){for(const l of this.listeners)l(this.view);}
 private leaseKey(){return `fire-rota-runtime-leader-${this.space}`;}
 private leader(){try{const now=this.now(),value=localStorage.getItem(this.leaseKey());const old=value?JSON.parse(value) as {token:string;until:number}:undefined;if(!old||old.until<now||old.token===this.token){localStorage.setItem(this.leaseKey(),JSON.stringify({token:this.token,until:now+leaseMs}));return true;}return false;}catch{return true;}}
 private broadcast(){this.channel?.postMessage('refresh');}
 start(){if(this.timer)return;try{this.channel=new BroadcastChannel(`fire-rota-runtime-${this.space}`);this.channel.onmessage=()=>void this.reconcile();}catch{}
  window.addEventListener('focus',this.onWake);window.addEventListener('pagehide',this.onPageHide);document.addEventListener('visibilitychange',this.onVisibility);navigator.serviceWorker?.addEventListener('message',this.onMessage);
  window.addEventListener('storage',this.onStorage);this.timer=window.setInterval(()=>void this.reconcile(),5000);void this.reconcile();}
 stop(){if(this.timer)clearInterval(this.timer);this.timer=undefined;window.removeEventListener('focus',this.onWake);window.removeEventListener('pagehide',this.onPageHide);document.removeEventListener('visibilitychange',this.onVisibility);navigator.serviceWorker?.removeEventListener('message',this.onMessage);window.removeEventListener('storage',this.onStorage);this.channel?.close();this.currentSoundSession=undefined;this.audio.stop();this.vibration.stop();this.releaseLease();}
 private releaseLease(){try{const v=localStorage.getItem(this.leaseKey());if(v&&JSON.parse(v).token===this.token)localStorage.removeItem(this.leaseKey());}catch{}}
 private onPageHide=()=>this.releaseLease();
 private onWake=()=>void this.reconcile();private onVisibility=()=>{if(document.visibilityState==='visible')void this.reconcile();};private onMessage=(e:MessageEvent)=>{if(e.data?.type==='ALARM_WAKE')void this.reconcile();};private onStorage=(e:StorageEvent)=>{if(e.key===this.leaseKey())void this.reconcile();};
 private async readOccurrences(now:number){const db=await openAppDatabase(this.space);try{const s=await readCalendarSnapshot(db);const today=hongKongToday(new Date(now));const previous=(await db.get('runtime','runtime-meta') as RuntimeMetaRecord|undefined)?.lastReconciledAt;const priorDate=previous?hongKongToday(new Date(previous)):today;const daysBack=Math.min(3700,Math.max(3,Math.round((Date.parse(`${today}T00:00:00Z`)-Date.parse(`${priorDate}T00:00:00Z`))/86400000)+2));const dates=Array.from({length:daysBack+37},(_,i)=>addDays(today,i-daysBack));const days=dates.map(d=>finalScheduleResolver.resolve(d,s.profile,s.overrides));return getEffectiveAlarmOccurrences(days,s.alarms,s.profile.globalAlarmState?.globallyPaused===true);}finally{db.close();}}
 async reconcile(nowArg?:number){const now=nowArg??(this.space==='demo'&&this.demoNow!==undefined?this.demoNow:this.now());if(this.space==='demo'&&nowArg!==undefined)this.demoNow=nowArg;if(this.working)return;this.working=true;try{
  const isLeader=this.leader();let occurrences:EffectiveAlarmOccurrence[]=[];try{occurrences=await this.readOccurrences(now);}catch(e){this.view={...this.view,error:String(e),leader:isLeader};this.emit();return;}
  const db=await openAppDatabase(this.space);try{
   const tx=db.transaction(['runtime','alarmLogs'],'readwrite');const all=await tx.objectStore('runtime').getAll();const previous=(all.find(x=>x.id==='runtime-meta') as RuntimeMetaRecord|undefined)?.lastReconciledAt;const records=all.filter((x):x is RuntimeRecord=>x.id!=='active-session'&&x.id!=='runtime-meta');const byId=new Map(records.map(r=>[r.id,r]));for(const [id,r] of this.fallbackSnoozes)byId.set(id,r);let session=(all.find(x=>x.id==='active-session') as RuntimeSessionRecord|undefined)?.session;if(session&&this.suppressedSessions.has(session.id))session=undefined;
   // Keep a continuously playing session's snapshot, but never trust it after a restart.
   const eligible=new Set(occurrences.map(o=>o.occurrenceId));
   if(session&&session.id!==this.currentSoundSession)session=await restoreSession(session,byId,eligible,now,isLeader?tx:undefined);
   if(isLeader)for(const record of byId.values()){
    if(record.status!=='snoozed'||eligible.has(record.id))continue;
    byId.set(record.id,await finishInactive(tx,record,now));
    this.fallbackSnoozes.delete(record.id);
   }
   const due:EffectiveAlarmOccurrence[]=[];
   if(isLeader)for(const o of occurrences){
    const old=byId.get(o.occurrenceId);
    if(old&&old.status!=='snoozed')continue;
    const at=old?.snoozeDueAt??o.triggerDateTime;const decision=dueDecision(at,now);
    if(decision==='future')continue;
    if(this.space==='live'&&!old&&webPushOwnsOccurrence(o))continue;
    if(decision==='missed'){if(!old&&(!previous||at<previous))continue;const record:RuntimeRecord={...(old??{id:o.occurrenceId,occurrence:o,snoozedOnce:false}),status:'missed',missedAt:now};await tx.objectStore('runtime').put(record);byId.set(record.id,record);await tx.objectStore('alarmLogs').put(runtimeLog(record,now));}
    else due.push(old?.occurrence??o);
   }
   if(isLeader&&due.length){session=mergeRing(session,due,now);for(const o of due){const old=byId.get(o.occurrenceId);const record:RuntimeRecord={...(old??{id:o.occurrenceId,occurrence:o,snoozedOnce:false}),status:'ringing',actualTriggerAt:now,sessionId:session!.id};await tx.objectStore('runtime').put(record);byId.set(record.id,record);this.fallbackSnoozes.delete(record.id);await tx.objectStore('alarmLogs').put(runtimeLog(record,now));}await tx.objectStore('runtime').put({id:'active-session',session:session!});}
   if(isLeader)await tx.objectStore('runtime').put({id:'runtime-meta',lastReconciledAt:now});await tx.done;const logs=await db.getAll('alarmLogs');const next=occurrences.map(o=>({occurrence:o,at:byId.get(o.occurrenceId)?.status==='snoozed'?byId.get(o.occurrenceId)!.snoozeDueAt!:o.triggerDateTime})).filter(x=>x.at>now&&!['ringing','stopped','missed'].includes(byId.get(x.occurrence.occurrenceId)?.status??'')).sort((a,b)=>a.at-b.at)[0];
   if(this.testDue&&now>=this.testDue){if(dueDecision(this.testDue,now)==='ring'){this.testSession=mergeRing(undefined,this.testOccurrence?[this.testOccurrence]:[],now,true);}else this.testSession=undefined;this.testDue=undefined;}
   this.view={session:this.testSession??session,records:[...byId.values()],logs:logs.sort((a,b)=>b.scheduledTrigger-a.scheduledTrigger),next,audioBlocked:this.view.audioBlocked,leader:isLeader,testSnoozed:this.testSnoozed};this.emit();
   const active=this.view.session;if(active&&isLeader){if(this.currentSoundSession!==active.id){this.currentSoundSession=active.id;const played=await this.audio.play(active.sound.id);this.view={...this.view,audioBlocked:!played};this.vibration.start(active.occurrences[0].vibration);this.emit();if(!active.test)void this.notification.show(active);}}else{this.audio.stop();this.vibration.stop();this.currentSoundSession=undefined;}
   if(due.length)this.broadcast();
  }finally{db.close();}
 }finally{this.working=false;}}
 private actionNow(){return this.space==='demo'&&this.demoNow!==undefined?this.demoNow:this.now();}
 async test(alarm:AlarmConfig){this.audio.stop();this.vibration.stop();this.currentSoundSession=undefined;this.testSnoozed=false;this.testDue=undefined;this.testOccurrence=testOccurrence(alarm);this.testSession=mergeRing(undefined,[this.testOccurrence],this.now(),true);this.view={...this.view,session:this.testSession,testSnoozed:false};this.emit();await this.reconcile();}
 async retryAudio(){const session=this.view.session;if(!session)return;const ok=await this.audio.play(session.sound.id);this.view={...this.view,audioBlocked:!ok};this.emit();}
 clearDemoSimulation(){this.view={...this.view,demoVibrationUnavailable:false};this.emit();}
 async advanceDemo(minutes:number){if(this.space!=='demo'||this.demoNow===undefined)throw new Error('請先載入 Phase 8 Demo 情境');if(!Number.isInteger(minutes)||minutes<1||minutes>30)throw new Error('Demo 時間範圍無效');await this.reconcile(this.demoNow+minutes*60000);}
 simulateAutoplayBlocked(){if(this.space!=='demo'||!this.view.session)return;this.audio.stop();this.view={...this.view,audioBlocked:true};this.emit();}
 simulateVibrationUnavailable(){if(this.space!=='demo'||!this.view.session)return;this.vibration.stop();this.view={...this.view,demoVibrationUnavailable:true};this.emit();}
 async stopRing(){const session=this.view.session;if(!session)return;this.audio.stop();this.vibration.stop();this.currentSoundSession=undefined;this.suppressedSessions.add(session.id);this.view={...this.view,session:undefined};this.emit();if(session.test){this.testSession=undefined;this.testDue=undefined;return;}
  try{const db=await openAppDatabase(this.space);try{const tx=db.transaction(['runtime','alarmLogs'],'readwrite');for(const o of session.occurrences){const old=await tx.objectStore('runtime').get(o.occurrenceId) as RuntimeRecord|undefined;if(!old)continue;const record={...old,status:'stopped' as const,stoppedAt:this.actionNow()};await tx.objectStore('runtime').put(record);await tx.objectStore('alarmLogs').put(runtimeLog(record,this.actionNow()));}await tx.objectStore('runtime').delete('active-session');await tx.done;this.suppressedSessions.delete(session.id);}finally{db.close();}}catch(e){this.view={...this.view,error:`鬧鐘已停止，但紀錄暫時無法儲存：${String(e)}`};this.emit();}finally{this.broadcast();void this.reconcile();}}
 async snooze(){const session=this.view.session;if(!session||!canSnooze(session,this.view.records)||session.test&&this.testSnoozed)return;this.audio.stop();this.vibration.stop();this.currentSoundSession=undefined;this.suppressedSessions.add(session.id);this.view={...this.view,session:undefined};this.emit();if(session.test){this.testSnoozed=true;this.testOccurrence=session.occurrences[0];this.testSession=undefined;this.testDue=this.actionNow()+SNOOZE_MS;return;}for(const o of session.occurrences){const old=this.view.records.find(r=>r.id===o.occurrenceId);this.fallbackSnoozes.set(o.occurrenceId,{...(old??{id:o.occurrenceId,occurrence:o}),status:'snoozed',snoozedOnce:true,snoozeDueAt:this.actionNow()+SNOOZE_MS});}
  try{const db=await openAppDatabase(this.space);try{const tx=db.transaction(['runtime','alarmLogs'],'readwrite');for(const o of session.occurrences){const old=await tx.objectStore('runtime').get(o.occurrenceId) as RuntimeRecord|undefined;if(!old)continue;const record={...old,status:'snoozed' as const,snoozedOnce:true,snoozeDueAt:this.actionNow()+SNOOZE_MS};this.fallbackSnoozes.set(record.id,record);await tx.objectStore('runtime').put(record);await tx.objectStore('alarmLogs').put(runtimeLog(record,this.actionNow()));}await tx.objectStore('runtime').delete('active-session');await tx.done;this.suppressedSessions.delete(session.id);for(const o of session.occurrences)this.fallbackSnoozes.delete(o.occurrenceId);}finally{db.close();}}catch(e){this.view={...this.view,error:`已停止響鈴，但貪睡狀態暫時無法儲存：${String(e)}`};this.emit();}finally{this.broadcast();void this.reconcile();}}
}
