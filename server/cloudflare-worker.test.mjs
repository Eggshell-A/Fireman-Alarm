import assert from 'node:assert/strict';
import {createECDH, randomBytes} from 'node:crypto';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import webPush from 'web-push';

const durable = 'data:text/javascript,export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}}';
const policy = 'data:text/javascript,export let pwaAlarmsPaused=true;export function set(value){pwaAlarmsPaused=value}';
const hook = registerHooks({resolve(specifier, context, next) {
  if (specifier === 'cloudflare:workers') return {shortCircuit:true, url:durable};
  if (specifier.endsWith('/pwaAlarmPolicy.js')) return {shortCircuit:true, url:policy};
  return next(specifier, context);
}});
const {default: worker, PushQueue} = await import('./cloudflare-worker.mjs');
const {set: pause} = await import(policy);
hook.deregister();

test('Cloudflare blocks registration, schedules and armed alarms during suspension but keeps DELETE functional', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let armed = null, calls = 0;
  const storage = {
    sql:{exec:(sql,...params)=>({toArray:()=>db.prepare(sql).all(...params)})},
    transactionSync(callback) {
      db.exec('BEGIN IMMEDIATE');
      try {const result = callback(); db.exec('COMMIT'); return result;}
      catch(error) {db.exec('ROLLBACK'); throw error;}
    },
    async getAlarm(){return armed;},
    async deleteAlarm(){armed = null;},
    async setAlarm(at){armed = at;},
  };
  const keys = webPush.generateVAPIDKeys();
  const env = {PUSH_VAPID_PRIVATE_KEY:keys.privateKey,PUSH_VAPID_PUBLIC_KEY:keys.publicKey,
    PUSH_VAPID_SUBJECT:'mailto:team@example.invalid',PUSH_QUEUE:{getByName:()=>queue}};
  const queue = new PushQueue({storage,blockConcurrencyWhile:async action=>action()}, env);
  const subscription = {endpoint:'https://web.push.apple.com/test',
    keys:{p256dh:createECDH('prime256v1').generateKeys().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
  const at = Date.parse('2027-01-07T00:10Z');
  t.mock.method(Date,'now',()=>at);
  t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response(null,{status:201});});
  const jobs = [{id:'first',at,date:'2027-01-07'}];
  const request = (path,method,body,token) => worker.fetch(new Request('https://example.invalid/api/web-push/'+path,{
    method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)
  }),env);

  pause(false);
  const {token} = await (await request('register','POST',{subscription})).json();
  assert.equal((await request('schedule','PUT',{jobs},token)).status,200);
  assert.equal(armed,at);
  pause(true);
  await queue.alarm();
  assert.equal(calls,0);
  assert.equal(armed,null);
  assert.equal((await request('config','GET')).status,503);
  assert.equal((await request('register','POST',{subscription})).status,503);
  assert.equal((await request('schedule','PUT',{jobs},token)).status,503);
  assert.equal((await request('schedule','DELETE',undefined,token)).status,204);
  pause(false);
  await queue.alarm();
  assert.equal(calls,0);
  const fresh = await (await request('register','POST',{subscription})).json();
  const revision = crypto.randomUUID();
  const reply = await request('schedule','PUT',{jobs,revision,endpoint:subscription.endpoint},fresh.token);
  assert.deepEqual(await reply.json(),{scheduled:1,revision,retained:[]});
  await queue.alarm();
  assert.equal(calls,1);
});
