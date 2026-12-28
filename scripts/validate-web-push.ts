import assert from 'node:assert/strict';
import {atHongKong} from '../src/domain/clock';
import {demoProfile} from '../src/services/demo';
import {finalScheduleResolver} from '../src/services/schedule';
import {buildWebPushSchedule} from '../src/services/webPush/schedule';
import {parseDateKey} from '../src/domain/validation/date';
import type {AlarmConfig,ManualOverride} from '../src/domain/types';

const date=parseDateKey('2027-01-07');
const now=atHongKong(date,'07:00');
const alarm:AlarmConfig={id:'private-id',name:'Private label',time:'08:10',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:true,snoozeMinutes:5,maxSnoozes:1};
const alarms=[alarm,{...alarm,id:'second'},{...alarm,id:'disabled',time:'08:30',enabled:false}];
const snapshot={profile:demoProfile,overrides:[],alarms};
const schedule=buildWebPushSchedule(finalScheduleResolver,snapshot,now);
assert.deepEqual(schedule.filter(job=>job.date===date),[{id:`duty-${date}-${atHongKong(date,'08:10')}`,date,at:atHongKong(date,'08:10')}]);
assert(schedule.every(job=>job.at>now&&job.at<now+28*86400000));
assert(!JSON.stringify(schedule).includes('Private'));
// Exercise both edges of the horizon even when these dates are normally Off.
const horizon=buildWebPushSchedule(finalScheduleResolver,{...snapshot,alarms:[],overrides:
 ['2027-02-03','2027-02-04'].map(day=>({
  id:day,type:'special-duty',status:'active',date:parseDateKey(day),startTime:'09:00',endTime:'17:00',endNextDay:false,
  alarm:{mode:'custom',config:{...alarm,time:'07:00'}}
 }))},now);
assert.deepEqual(horizon.map(job=>job.at),[now+27*86400000]);
for(const type of ['sick-leave','alarm-off'] as const){
 const overrides:ManualOverride[]=[{id:type,type,date,status:'active'}];
 assert(!buildWebPushSchedule(finalScheduleResolver,{...snapshot,overrides},now).some(job=>job.date===date),type);
}
const moved:ManualOverride={id:'cd',type:'change-duty',sourceDate:date,targetDate:parseDateKey('2027-01-08'),counterpartyTeam:'B',status:'active'};
const changed=buildWebPushSchedule(finalScheduleResolver,{...snapshot,overrides:[moved]},now);
assert(!changed.some(job=>job.date===date));
assert(changed.some(job=>job.date===moved.targetDate));
assert.deepEqual(buildWebPushSchedule(finalScheduleResolver,{...snapshot,profile:{...demoProfile,globalAlarmState:{globallyPaused:true}}},now),[]);
console.log('Web Push plan: minimal data, deduplication, rolling horizon, changed shifts and suppression passed');

// Run the shipped worker's handlers without contacting a browser push service.
const {readFileSync}=await import('node:fs');
const {runInNewContext}=await import('node:vm');
const handlers=new Map<string,(event:unknown)=>void>();
const displayed:{title:string;options:NotificationOptions}[]=[];
const opened:string[]=[];
const appUrl='https://fire-rota.example';
const worker=readFileSync(new URL('../src/sw.js',import.meta.url),'utf8').split('\n').filter(line=>!line.startsWith('import ')).join('\n');
function loadWorker(pwaAlarmsPaused:boolean){
runInNewContext(worker,{
 pwaAlarmsPaused,
 URL,precacheAndRoute:()=>{},cleanupOutdatedCaches:()=>{},
 self:{
  addEventListener:(name:string,handler:(event:unknown)=>void)=>handlers.set(name,handler),
  registration:{showNotification:async(title:string,options:NotificationOptions)=>{displayed.push({title,options});}},
  location:{origin:appUrl},
  clients:{matchAll:async()=>[],openWindow:async(url:string)=>{opened.push(url);}},
 }
});
}
loadWorker(false);
let pending:Promise<unknown>|undefined;
const waitUntil=(promise:Promise<unknown>)=>{pending=promise;};
handlers.get('push')!({data:{json:()=>({type:'duty-reminder',id:'test-1',date})},waitUntil});
await pending;
assert.equal(displayed[0]?.title,'消防輪值 · 上班提醒');
assert.equal(displayed[0]?.options.tag,'test-1');
assert.equal(displayed[0]?.options.data.date,date);
handlers.get('notificationclick')!({notification:{data:displayed[0]?.options.data,close:()=>{}},waitUntil});
await pending;
assert.equal(opened[0],`${appUrl}/?dutyReminderDate=${date}`);
handlers.get('push')!({data:{json:()=>{throw new Error('malformed');}},waitUntil});
await pending;
assert.equal(displayed.length,2,'show a visible notification even if the delivery payload is unreadable');
console.log('Web Push worker: visible notification, duplicate tag and duty link passed');

loadWorker(true);
handlers.get('push')!({data:{json:()=>({type:'duty-reminder',id:'legacy',date})},waitUntil});
await pending;
assert.equal(displayed.length,2,'do not display a paused duty notification');
console.log('Paused worker ignored pending duty push');
