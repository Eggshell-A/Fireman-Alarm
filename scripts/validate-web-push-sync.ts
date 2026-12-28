import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import 'fake-indexeddb/auto';
import {registerHooks} from 'node:module';
import {Readable} from 'node:stream';
import {createECDH,randomBytes} from 'node:crypto';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {openAppDatabase} from '../src/storage/db';
import {demoProfile} from '../src/services/demo';
import {finalScheduleResolver} from '../src/services/schedule';
import {buildWebPushSchedule} from '../src/services/webPush/schedule';
// @ts-expect-error The push server is native ESM JavaScript.
import {openPushStore} from '../server/push-store.mjs';
// @ts-expect-error The push server is native ESM JavaScript.
import {openCloudflarePushQueue} from '../server/cloudflare-queue.mjs';
// @ts-expect-error The push server is native ESM JavaScript.
import {validateJobs} from '../server/push-validation.mjs';

const date='2027-01-07',at=Date.parse('2027-01-07T00:10:00Z');
const alarm={id:'a',name:'Test',time:'08:10',enabled:true,ringtone:{kind:'builtin',id:'default'},vibration:false,snoozeMinutes:5,maxSnoozes:1} as const;
const snapshot={profile:demoProfile,overrides:[],alarms:[alarm]};
const id='duty-2027-01-07-'+at;
const sub={endpoint:'https://web.push.apple.com/test',keys:{p256dh:'test',auth:'test'}};
const plan=(time:number,profile=demoProfile)=>validateJobs(buildWebPushSchedule(finalScheduleResolver,{...snapshot,profile},time),time);
function cloud(){
 const db=new DatabaseSync(':memory:');
 const queue=openCloudflarePushQueue({
  sql:{exec:(sql:string,...args:string[])=>({toArray:()=>db.prepare(sql).all(...args)})},
  transactionSync(action:()=>void){
   db.exec('BEGIN IMMEDIATE');
   try{const value=action();db.exec('COMMIT');return value;}
   catch(error){db.exec('ROLLBACK');throw error;}
  }
 });
 return {...queue,claim:(time:number)=>queue.claimDue(time)[0],close:()=>db.close()};
}

for(const [backend,open] of Object.entries({Node:()=>openPushStore(':memory:'),Cloudflare:cloud})){
 for(const scenario of ['pending','retry','cancelled','paused','new','expired']){
  test(backend+' resync within grace / '+scenario,t=>{
   const queue=open();t.after(()=>queue.close());
   const token=queue.register(sub);
   if(scenario!=='new')assert(queue.replace(token,plan(at-60_000)));
   if(scenario==='retry'){
    const first=queue.claim(at);assert.equal(first.id,id);queue.finish(first,at+15_000);
   }
   for(const time of [at+2000,at+3000])assert(queue.replace(token,plan(time)));
   if(scenario==='paused')assert(queue.replace(token,plan(at+5000,{...demoProfile,globalAlarmState:{globallyPaused:true}})));
   if(scenario==='cancelled')assert(queue.replace(token,[]));
   if(scenario==='retry')assert.equal(queue.claim(at+14_999),undefined);
   const job=queue.claim(scenario==='expired'?at+600_000:at+30_000);
   if(scenario==='pending'||scenario==='retry'){
    assert.equal(job?.id,id);
    assert.equal(job.attempts,scenario==='retry'?2:1);
    queue.finish(job);
    assert(queue.replace(token,plan(at+32_000)));
    assert.equal(queue.claim(at+35_000),undefined);
   }else assert.equal(job,undefined);
  });
 }
}

// Flip the shared build policy only in this isolated test process.
const policy='data:text/javascript,export let pwaAlarmsPaused=true;export function set(value){pwaAlarmsPaused=value}';
const hook=registerHooks({resolve(specifier,context,next){
 if(specifier.endsWith('/pwaAlarmPolicy.js'))return {shortCircuit:true,url:policy};
 return next(specifier,context);
}});
const setPolicy=(await import(policy)).set as (value:boolean)=>void;
const client=await import('../src/services/webPush/client');
const {AlarmRuntimeEngine}=await import('../src/services/alarmRuntime/engine');
const {WebPushPanel}=await import('../src/features/settings/WebPushPanel');
const panel=()=>renderToStaticMarkup(createElement(WebPushPanel));
// @ts-expect-error The push server is native ESM JavaScript.
const {createPushService}=await import('../server/web-push.mjs');
hook.deregister();

const target={scheduleDate:date,triggerDateTime:at};
const subscription={...sub,keys:{p256dh:createECDH('prime256v1').generateKeys().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
const pushSub={...subscription,toJSON:()=>subscription};
let current:typeof pushSub|null=pushSub;
let subscribed=0;
const registration={active:true,pushManager:{subscribe:async()=>{subscribed++;return pushSub;},getSubscription:async()=>current}};
const prepared={registration,key:new Uint8Array(65)} as unknown as Awaited<ReturnType<typeof client.prepareWebPush>>;
const local=new Map<string,string>();
const permission={permission:'granted'};
const browser={serviceWorker:{getRegistration:async()=>registration},onLine:true};
for(const [key,value] of Object.entries({
 navigator:browser,window:Object.assign(new EventTarget(),{isSecureContext:true,PushManager:{},Notification:permission}),Notification:permission,
 document:{visibilityState:'visible'},Audio:class {play(){}pause(){}},
 localStorage:{getItem:(k:string)=>local.get(k)??null,setItem:(k:string,v:string)=>local.set(k,v),removeItem:(k:string)=>local.delete(k)}
}))Object.defineProperty(globalThis,key,{value,configurable:true});

test('suspension blocks subscription and retries only DELETE until a 204 is confirmed',async()=>{
 setPolicy(true);
 let response=new Response('<html/>');
 const requests:string[]=[];
 globalThis.fetch=async(_,options)=>{requests.push(options?.method??'GET');return response;};
 await assert.rejects(client.prepareWebPush());
 await assert.rejects(client.enableWebPush(prepared));
 assert.equal(subscribed,0);
 assert.equal(requests.length,0);
 assert.equal(await client.suspendWebPush(),'idle');
 const token='b'.repeat(64);
 local.set(client.webPushDeviceKey,token);
 browser.onLine=false;
 assert.equal(await client.suspendWebPush(),'retry');
 assert.equal(requests.length,0);
 browser.onLine=true;
 globalThis.fetch=async()=>{throw new Error('connection interrupted');};
 assert.equal(await client.suspendWebPush(),'retry');
 assert.equal(local.get(client.webPushDeviceKey),token);
 globalThis.fetch=async(_,options)=>{requests.push(options?.method??'GET');return response;};
 for(const status of [200,401,404,503]){
  response=new Response('<html/>',{status});
  assert.equal(await client.suspendWebPush(),'retry');
  assert.equal(local.get(client.webPushDeviceKey),token);
  assert.equal(client.webPushStatus(),'retry');
 }
 response=new Response(null,{status:204});
 await client.refreshWebPush();
 assert.equal(client.webPushStatus(),'cleared');
 assert.equal(client.webPushEnabled(),false);
 assert.deepEqual(requests,['DELETE','DELETE','DELETE','DELETE','DELETE']);
 assert.doesNotMatch(panel(),/Safari|開啟鎖屏提醒/);
});

for(const scenario of ['503','HTML','wrong-count','wrong-revision','401','lost','permission','missing','changed','offline-cancel','pause','delivered']){
 test('device handover / '+scenario,async t=>{
  setPolicy(false);
  local.clear();current=pushSub;permission.permission='granted';browser.onLine=true;
  let now=at-60_000;
  t.mock.method(Date,'now',()=>now);
  const db=await openAppDatabase('live');t.after(()=>db.close());
  await db.put('profiles',demoProfile);await db.put('alarms',alarm);
  await db.clear('runtime');await db.clear('alarmLogs');
  const engine=new AlarmRuntimeEngine('live',()=>now);
  async function foregroundRings(){
   await engine.reconcile();
   assert.equal(engine.view.error,undefined);
   assert.equal(engine.view.leader,true);
   return engine.view.session?.occurrences.some(o=>o.scheduleDate===date)??false;
  }
  const delivered:string[]=[];
  const server=createPushService({publicKey:'test',dbPath:':memory:',now:()=>now,send:async(_:unknown,payload:{id:string})=>delivered.push(payload.id)});
  t.after(()=>server.stop());
  let intercept=true;
  globalThis.fetch=async(url,options={})=>{
   const method=options.method;
   if(intercept&&method==='PUT'){
    if(scenario==='503'||scenario==='401')return new Response(null,{status:Number(scenario)});
    if(scenario==='HTML')return new Response('<html/>');
    const {jobs,revision}=JSON.parse(String(options.body));
    if(scenario==='wrong-count')return Response.json({scheduled:0,revision});
    if(scenario==='wrong-revision')return Response.json({scheduled:jobs.length,revision:'other'});
   }
   const stream=Object.assign(Readable.from(options.body?[Buffer.from(String(options.body))]:[]),{
    method:method??'GET',url,headers:Object.fromEntries(new Headers(options.headers))
   });
   let status=0,headers={},body;
   await server.handleRequest(stream,{
    writeHead(code:number,data:HeadersInit){status=code;headers=data;},
    end(data:string){body=data;}
   });
   if(intercept&&scenario==='lost'&&method==='PUT')throw new Error('Lost response');
   return new Response(body,{status,headers});
  };
  const enabling=client.enableWebPush(prepared);
  if(['503','HTML','wrong-count','wrong-revision','401','lost'].includes(scenario)){
   await assert.rejects(enabling);
   if(scenario==='401'){
    assert.equal(client.webPushEnabled(),false);
    assert.equal(client.webPushOwnsOccurrence(target),false);
    return;
   }
   if(scenario==='503'){
    assert.equal(client.webPushStatus(),'retry');
    assert.equal(client.webPushOwnsOccurrence(target),false);
    now=at+2000;
    assert.equal(await foregroundRings(),true);
   }else assert.equal(client.webPushStatus(),'unknown');
   if(scenario==='lost'||scenario==='HTML'){
    assert.equal(client.webPushOwnsOccurrence(target),true);
    now=at+2000;
    assert.equal(await foregroundRings(),false);
    assert.match(panel(),/未能確認|結果未明/);
   }
   intercept=false;
   await client.refreshWebPush();
  }else await enabling;
  assert.equal(client.webPushStatus(),'synced');
  assert.match(panel(),/最後同步|上次同步/);
  const fallback=scenario==='503'||scenario==='HTML';
  assert.equal(client.webPushOwnsOccurrence(target),!fallback);
  if(scenario==='HTML')assert.equal(await foregroundRings(),true,'replay confirms an uncertain job was never queued');
  assert.equal(client.webPushOwnsOccurrence({...target,triggerDateTime:at+60_000}),false);
  if(scenario==='permission'||scenario==='missing'||scenario==='changed'){
   if(scenario==='permission')permission.permission='default';
   else if(scenario==='changed')current={...pushSub,endpoint:pushSub.endpoint+'-other'};
   else current=null;
   await client.refreshWebPush();
   assert.equal(client.webPushEnabled(),false);
   assert.equal(client.webPushOwnsOccurrence(target),false);
  }
  if(scenario==='offline-cancel'){
   browser.onLine=false;
   await assert.rejects(client.disableWebPush());
   assert.equal(client.webPushStatus(),'cancelling');
   assert.equal(client.webPushEnabled(),true);
   browser.onLine=true;
   await client.refreshWebPush();
   assert.equal(client.webPushEnabled(),false);
  }
  if(scenario==='pause'){
   await db.put('profiles',{...demoProfile,globalAlarmState:{globallyPaused:true}});
   browser.onLine=false;
   await client.refreshWebPush();
   assert.notEqual(client.webPushStatus(),'synced');
   browser.onLine=true;
   await client.refreshWebPush();
   assert.equal(client.webPushOwnsOccurrence(target),false);
  }
  now=at+30_000;await server.runDue();
  const cancelled=['pause','permission','missing','changed','offline-cancel'].includes(scenario);
  assert.deepEqual(delivered,cancelled||fallback?[]:[id]);
  if(scenario==='delivered'){
   await client.disableWebPush();
   assert.equal(client.webPushOwnsOccurrence(target),true,'no fallback ring immediately after push');
   assert.equal(await foregroundRings(),false);
  }
 });
}
