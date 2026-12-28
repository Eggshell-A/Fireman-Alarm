import {DurableObject} from 'cloudflare:workers';
import {openCloudflarePushQueue} from './cloudflare-queue.mjs';
import {sendWebPush} from './cloudflare-sender.mjs';
import {fail,maxBody,reminderLifetime,tokenPattern,validateSchedule,scheduleReceipt,validateSubscription} from './push-validation.mjs';
import {pwaAlarmsPaused} from '../src/pwaAlarmPolicy.js';

const apiPath='/api/web-push/';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>Response.json(data,{headers,status});
const methodNotAllowed=()=>json({error:405},405);

async function jsonBody(request){
 const type=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
 if(type!=='application/json')throw fail(415);
 if(Number(request.headers.get('content-length'))>maxBody)throw fail(413);
 if(!request.body)throw fail(400);
 const reader=request.body.getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let text='',bytes=0;
 try{
  while(true){
   const {value,done}=await reader.read();
   if(done)break;
   bytes+=value.byteLength;
   if(bytes>maxBody){await reader.cancel();throw fail(413);}
   text+=decoder.decode(value,{stream:true});
  }
  const body=JSON.parse(text+decoder.decode());
  if(!body||typeof body!=='object'||Array.isArray(body))throw fail(400);
  return body;
 }catch(error){throw fail(error.httpStatus??400);}
 finally{reader.releaseLock();}
}

function configured(env){
 return Boolean(env.PUSH_VAPID_PUBLIC_KEY&&env.PUSH_VAPID_PRIVATE_KEY&&env.PUSH_VAPID_SUBJECT);
}

export class PushQueue extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);
  this.queue=openCloudflarePushQueue(ctx.storage);
 }

 // Complete storage changes and arm the next wake-up before releasing the input gate.
 async mutate(callback){
  return this.ctx.blockConcurrencyWhile(async()=>{
   const current=await this.ctx.storage.getAlarm();
   const result=callback();
   const next=pwaAlarmsPaused?null:this.queue.nextAlarm();
   if(next!==current){
    if(next===null)await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
   }
   return result;
  });
 }

 async fetch(request){
  try{
   const pathname=new URL(request.url).pathname;
   if(pathname===apiPath+'register'){
    if(request.method!=='POST')return methodNotAllowed();
    if(pwaAlarmsPaused||!configured(this.env))throw fail(503);
    const body=await jsonBody(request);
    const subscription=validateSubscription(body.subscription);
    const token=await this.mutate(()=>pwaAlarmsPaused?undefined:this.queue.register(subscription));
    if(!token)throw fail(503);
    return json({token},201);
   }
   if(pathname===apiPath+'schedule'){
    const token=/^Bearer (.+)$/.exec(request.headers.get('Authorization')??'')?.[1];
    if(!token||!tokenPattern.test(token))throw fail(401);
    if(request.method==='DELETE'){
     await this.mutate(()=>this.queue.remove(token));
     return new Response(null,{status:204,headers});
    }
    if(request.method!=='PUT')return methodNotAllowed();
    if(pwaAlarmsPaused||!configured(this.env))throw fail(503);
    const schedule=validateSchedule(await jsonBody(request),Date.now());
    const retained=await this.mutate(()=>pwaAlarmsPaused?undefined:this.queue.replace(token,schedule.jobs,schedule.endpoint));
    if(retained===undefined)throw fail(503);
    return json(scheduleReceipt(schedule,retained));
   }
   return json({error:404},404);
  }catch(error){
   const status=error.httpStatus??500;
   if(status===500)console.error('Web Push request failed.');
   return json({error:status},status);
  }
 }

 async alarm(){
  const jobs=await this.mutate(()=>pwaAlarmsPaused?[]:this.queue.claimDue(Date.now()));
  await Promise.all(jobs.map(async job=>{
   if(pwaAlarmsPaused||!this.queue.isLeased(job))return;
   const remaining=job.at+reminderLifetime-Date.now();
   if(remaining<=0){await this.mutate(()=>this.queue.finish(job));return;}
   try{
    await sendWebPush(job.subscription,{type:'duty-reminder',id:job.id,date:job.date},Math.ceil(remaining/1000),this.env);
    await this.mutate(()=>this.queue.finish(job));
   }catch(error){
    const status=error.statusCode;
    await this.mutate(()=>{
     if(status===404||status===410){this.queue.expire(job);return;}
     const retry=Date.now()+Math.min(120_000,15_000*2**(job.attempts-1));
     const transient=!status||status===408||status===429||status>=500;
     this.queue.finish(job,transient&&retry<job.at+reminderLifetime?retry:undefined);
    });
   }
  }));
 }
}

export default {
 async fetch(request,env){
  const pathname=new URL(request.url).pathname;
  if(pathname===apiPath+'config'){
   if(request.method!=='GET')return methodNotAllowed();
   return !pwaAlarmsPaused&&configured(env)?json({publicKey:env.PUSH_VAPID_PUBLIC_KEY}):json({error:503},503);
  }
  if(pathname===apiPath+'register'||pathname===apiPath+'schedule'){
   if(pwaAlarmsPaused&&request.method!=='DELETE')return json({error:503},503);
   return env.PUSH_QUEUE.getByName('reminders').fetch(request);
  }
  if(pathname.startsWith('/api/'))return json({error:404},404);
  return env.ASSETS.fetch(request);
 }
};
