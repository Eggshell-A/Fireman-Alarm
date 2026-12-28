import {pwaAlarmsPaused} from './pwaAlarmPolicy.js';
import {cleanupOutdatedCaches,precacheAndRoute} from 'workbox-precaching';
// Match the cached shell while leaving the original deep link in location.search.
precacheAndRoute(self.__WB_MANIFEST,{
 ignoreURLParametersMatching:[/^(dutyReminderDate|alarm|scheduleDate)$/,/^utm_/,/^fbclid$/],
 cleanURLs:false
});
cleanupOutdatedCaches();
// An already in-transit reminder can outlive server cancellation.
self.addEventListener('push',event=>{
 if(pwaAlarmsPaused)return;
 let payload;
 try{payload=event.data?.json();}catch{}
 const date=payload?.type==='duty-reminder'&&/^\d{4}-\d{2}-\d{2}$/.test(payload.date)?payload.date:undefined;
 const title='消防輪值 · 上班提醒';
 const body=date?`${date} 有當值安排，點按查看。`:'點按查看當值安排。';
 event.waitUntil(self.registration.showNotification(title,{
  body,icon:'/icon-192.png',tag:typeof payload?.id==='string'?payload.id:undefined,
  data:{type:'duty-reminder',date}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const data=event.notification.data||{};
 const url=new URL('/',self.location.origin);
 const webDuty=data.type==='duty-reminder';
 if(webDuty){
  if(data.date)url.searchParams.set('dutyReminderDate',data.date);
 }else{
  url.searchParams.set('alarm',data.occurrenceId||'');
  url.searchParams.set('scheduleDate',data.scheduleDate||'');
 }
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const client=windows.find(c=>new URL(c.url).origin===self.location.origin);
  if(client){await client.focus();client.postMessage(webDuty?{type:'WEB_DUTY_OPEN',date:data.date}:{type:'ALARM_WAKE',occurrenceId:data.occurrenceId,scheduleDate:data.scheduleDate});}
  else await self.clients.openWindow(url.href);
 })());
});

// A waiting worker should only interrupt the settings page that opted in.
// Workbox's autoUpdate registration reloads it on activation.
self.addEventListener('message',event=>{
 if(event.data?.type!=='ACTIVATE_IF_ALONE'||!event.source)return;
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  if(windows.length!==1||windows[0].id!==event.source.id){
   event.source.postMessage({type:'UPDATE_BLOCKED'});
   return;
  }
  await self.skipWaiting();
 })());
});
