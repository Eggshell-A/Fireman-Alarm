import {openAppDatabase} from '../../storage/db';
import {readCalendarSnapshot} from '../calendar';
import {finalScheduleResolver} from '../schedule';
import {buildWebPushSchedule} from './schedule';

const deviceKey='fire-rota-web-push-device';
const api='/api/web-push/';
export const webPushChange='web-push-change';
export const webPushDeviceKey=deviceKey;
let status:'pending'|'synced'|'retry'='pending';
let queue:Promise<unknown>=Promise.resolve();

export function webPushEnabled(){return Boolean(localStorage.getItem(deviceKey));}
export function webPushStatus(){return status;}
function publish(next:typeof status){status=next;window.dispatchEvent(new Event(webPushChange));}

export function supportsWebPush(){
 return window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
}
async function request(path:string,options:RequestInit={}){
 return fetch(api+path,{cache:'no-store',signal:AbortSignal.timeout(10000),...options});
}
export async function prepareWebPush(){
 const response=await request('config');
 if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw new Error('此網址未提供鎖屏提醒。');
 const {publicKey}=await response.json() as {publicKey?:string};
 if(!publicKey)throw new Error('此網址未提供鎖屏提醒。');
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
async function updateSchedule(token:string){
 const db=await openAppDatabase('live');
 try{
  const snapshot=await readCalendarSnapshot(db);
  const jobs=buildWebPushSchedule(finalScheduleResolver,snapshot);
  const response=await request('schedule',{
   method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({jobs})
  });
  if(response.status===401||response.status===404||response.status===410){
   localStorage.removeItem(deviceKey);
   publish('pending');
   throw new Error('請重新開啟鎖屏提醒。');
  }
  if(!response.ok)throw new Error('鎖屏提醒未能同步，請稍後重試。');
  publish('synced');
 }finally{db.close();}
}
export function refreshWebPush(){
 if(!webPushEnabled())return Promise.resolve();
 return serialize(async()=>{
  const token=localStorage.getItem(deviceKey);
  if(!token)return;
  try{
   if(Notification.permission==='denied'){await removeSchedule(token);return;}
   await updateSchedule(token);
  }catch{publish(webPushEnabled()?'retry':'pending');}
 });
}

export async function enableWebPush(prepared:Awaited<ReturnType<typeof prepareWebPush>>){
 // Safari requires subscribing directly inside the tap handler.
 const subscription=await prepared.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:prepared.key});
 return serialize(async()=>{
  const response=await request('register',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:subscription.toJSON()})
  });
  if(!response.ok)throw new Error('暫時無法開啟鎖屏提醒，請稍後重試。');
  const {token}=await response.json() as {token?:string};
  if(!token)throw new Error('暫時無法開啟鎖屏提醒。');
  localStorage.setItem(deviceKey,token);
  publish('pending');
  try{await updateSchedule(token);}catch(error){publish('retry');throw error;}
 });
}

async function removeSchedule(token:string){
 const response=await request('schedule',{method:'DELETE',headers:{Authorization:`Bearer ${token}`}});
 if(!response.ok&&response.status!==401&&response.status!==404&&response.status!==410)throw new Error('未能關閉鎖屏提醒，請連線後重試。');
 localStorage.removeItem(deviceKey);
 publish('pending');
}
export function disableWebPush(){
 if(!webPushEnabled())return Promise.resolve();
 return serialize(async()=>{
  const token=localStorage.getItem(deviceKey);
  if(token)await removeSchedule(token);
 });
}
