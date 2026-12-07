import {cleanupOutdatedCaches,precacheAndRoute} from 'workbox-precaching';
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const data=event.notification.data||{};
 const url=new URL('/',self.location.origin);
 url.searchParams.set('alarm',data.occurrenceId||'');
 url.searchParams.set('scheduleDate',data.scheduleDate||'');
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const client=windows.find(c=>new URL(c.url).origin===self.location.origin);
  if(client){await client.focus();client.postMessage({type:'ALARM_WAKE',occurrenceId:data.occurrenceId,scheduleDate:data.scheduleDate});}
  else await self.clients.openWindow(url.href);
 })());
});
