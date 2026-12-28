import {openAppDatabase} from '../../storage/db';
import {readCalendarSnapshot} from '../calendar';
import {finalScheduleResolver} from '../schedule';
import {buildWebPushSchedule,type WebPushJob} from './schedule';
import {GRACE_MS} from '../../domain/alarmRuntime/lifecycle';
import {pwaAlarmsPaused} from '../../pwaAlarmPolicy.js';

const deviceKey='fire-rota-web-push-device';
const coverageKey=deviceKey+'-coverage';
const cancelKey=deviceKey+'-cancel';
const api='/api/web-push/';
export const webPushChange='web-push-change';
export const webPushDeviceKey=deviceKey;
type Status='idle'|'pending'|'synced'|'retry'|'unknown'|'cancelling'|'cleared';
type Suspension='idle'|'cleared'|'retry';
let status:Status='idle';
let queue:Promise<unknown>=Promise.resolve();

interface Coverage {jobs:WebPushJob[];confirmedAt?:number;uncertain?:boolean}
function coverage():Coverage{
 try{
  const saved=JSON.parse(localStorage.getItem(coverageKey)??'null') as Coverage|null;
  if(saved&&Array.isArray(saved.jobs))return saved;
 }catch{}
 return {jobs:[]};
}
function remember(state:Coverage){
 localStorage.setItem(coverageKey,JSON.stringify(state));
}
function recent(jobs:WebPushJob[]){
 const now=Date.now();
 return jobs.filter(job=>job.at<=now&&job.at>=now-GRACE_MS);
}
// Shared with other tabs and restored after a reload. Only an actual job may
// suppress the local trigger. Keep possible deliveries through local catch-up.
export function webPushOwnsOccurrence(o:{scheduleDate:string;triggerDateTime:number}){
 if(pwaAlarmsPaused||o.triggerDateTime<Date.now()-GRACE_MS)return false;
 return coverage().jobs.some(job=>job.date===o.scheduleDate&&job.at===o.triggerDateTime);
}
export function webPushEnabled(){return Boolean(localStorage.getItem(deviceKey));}
export function webPushStatus():Status{
 if(!webPushEnabled())return status==='cleared'?'cleared':'idle';
 if(status==='idle'||status==='cleared')return coverage().uncertain?'unknown':'pending';
 return status;
}
export function webPushLastSync(){return coverage().confirmedAt;}
function publish(next:Status){status=next;window.dispatchEvent(new Event(webPushChange));}

export function supportsWebPush(){
 return !pwaAlarmsPaused&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
}
async function request(path:string,options:RequestInit={}){
 if(navigator.onLine===false)throw new Error('請連線後重試。');
 return fetch(api+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),...options});
}
async function readJson(response:Response){
 if(!response.ok||response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'){
  throw new Error('未能確認鎖屏提醒服務的回覆。');
 }
 return response.json();
}
export async function prepareWebPush(){
 if(pwaAlarmsPaused)throw new Error('PWA 鬧鐘已暫停。');
 const {publicKey}=await readJson(await request('config'));
 if(typeof publicKey!=='string'||!publicKey)throw new Error('此網址未提供鎖屏提醒。');
 const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),char=>char.charCodeAt(0));
 const registration=await navigator.serviceWorker.getRegistration();
 if(!registration?.active)throw new Error('請重新開啟消防輪值，再試一次。');
 return {registration,key};
}

function serialize<T>(action:()=>Promise<T>){
 const run=()=>navigator.locks?navigator.locks.request(deviceKey,action):action();
 const result=queue.then(run,run);
 queue=result.catch(()=>undefined);
 return result;
}

function forgetDevice(token:string){
 if(localStorage.getItem(deviceKey)!==token)return;
 const jobs=recent(coverage().jobs);
 if(jobs.length&&!pwaAlarmsPaused)remember({jobs});
 else localStorage.removeItem(coverageKey);
 localStorage.removeItem(cancelKey);
 localStorage.removeItem(deviceKey);
}

async function removeSchedule(token:string){
 // A failed withdrawal must survive reload and be retried before any PUT.
 localStorage.setItem(cancelKey,'1');
 const response=await request('schedule',{method:'DELETE',headers:{Authorization:`Bearer ${token}`}});
 if(response.status!==204)throw new Error('未能確認已關閉鎖屏提醒，請連線後重試。');
 forgetDevice(token);
 publish('cleared');
}

export function suspendWebPush():Promise<Suspension>{
 return serialize(async()=>{
  const token=localStorage.getItem(deviceKey);
  if(!token)return status==='cleared'?'cleared':'idle';
  publish('pending');
  await removeSchedule(token);
  return 'cleared';
 }).catch(()=>{publish('retry');return 'retry' as const;});
}

async function updateSchedule(token:string){
 if(localStorage.getItem(cancelKey)){await removeSchedule(token);return;}
 const registration=await navigator.serviceWorker?.getRegistration();
 const subscription=registration?.active&&await registration.pushManager.getSubscription();
 if(typeof Notification==='undefined'||Notification.permission!=='granted'||!subscription?.endpoint){
  await removeSchedule(token);
  return;
 }
 const db=await openAppDatabase('live');
 const snapshot=await readCalendarSnapshot(db).finally(()=>db.close());
 const jobs=buildWebPushSchedule(finalScheduleResolver,snapshot);
 const future=jobs.filter(job=>!job.retainOnly);
 const previous=coverage();
 const revision=crypto.randomUUID();
 if(navigator.onLine===false)throw new Error('請連線後重試。');
 // Reserve only the proposed IDs while the PUT is in flight. An interrupted
 // response may mean the server committed. Replaying the plan reconciles it.
 const reserved=new Map([...previous.jobs,...future].map(job=>[job.id,job]));
 remember({...previous,jobs:[...reserved.values()],uncertain:true});
 const response=await request('schedule',{
  method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
  body:JSON.stringify({jobs,revision,endpoint:subscription.endpoint})
 });
 if(response.status===401||response.status===410){
  forgetDevice(token);
  throw new Error('請重新開啟鎖屏提醒。');
 }
 if(response.status===409){
  await removeSchedule(token);
  throw new Error('通知訂閱已變更，請重新開啟鎖屏提醒。');
 }
 if(!response.ok){
  remember(previous);
  throw new Error('鎖屏提醒未能同步，請稍後重試。');
 }
 const receipt=await readJson(response);
 const retainable=new Set(jobs.filter(job=>job.retainOnly).map(job=>job.id));
 if(receipt?.revision!==revision||receipt?.scheduled!==future.length||!Array.isArray(receipt.retained)||
    !receipt.retained.every((id:string)=>retainable.has(id))){
  throw new Error('未能核實鎖屏提醒的排程，請重新同步。');
 }
 const confirmed=new Set<string>(receipt.retained);
 const past=recent(previous.jobs).filter(job=>!retainable.has(job.id));
 remember({jobs:[...past,...jobs.filter(job=>!job.retainOnly||confirmed.has(job.id))],confirmedAt:Date.now()});
 publish('synced');
}

async function synchronize(token:string){
 publish('pending');
 try{await updateSchedule(token);}
 catch(error){
  publish(!webPushEnabled()?'idle':localStorage.getItem(cancelKey)?'cancelling':coverage().uncertain?'unknown':'retry');
  throw error;
 }
}
export async function refreshWebPush(){
 if(pwaAlarmsPaused){await suspendWebPush();return;}
 if(!webPushEnabled())return;
 await serialize(async()=>{
  const token=localStorage.getItem(deviceKey);
  if(token)await synchronize(token).catch(()=>undefined);
 });
}

export async function enableWebPush(prepared:Awaited<ReturnType<typeof prepareWebPush>>){
 if(pwaAlarmsPaused)throw new Error('PWA 鬧鐘已暫停。');
 // Safari requires subscribing directly inside the tap handler.
 const subscription=await prepared.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:prepared.key});
 return serialize(async()=>{
  const existing=localStorage.getItem(deviceKey);
  if(existing)return synchronize(existing);
  const response=await request('register',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:subscription.toJSON()})
  });
  const {token}=await readJson(response);
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw new Error('暫時無法開啟鎖屏提醒。');
  localStorage.setItem(deviceKey,token);
  await synchronize(token);
 });
}

export function disableWebPush(){
 return serialize(async()=>{
  const token=localStorage.getItem(deviceKey);
  if(!token)return;
  try{await removeSchedule(token);}
  catch(error){publish(pwaAlarmsPaused?'retry':'cancelling');throw error;}
 });
}
