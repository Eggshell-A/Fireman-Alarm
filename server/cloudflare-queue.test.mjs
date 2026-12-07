import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {openCloudflarePushQueue} from './cloudflare-queue.mjs';

function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 return openCloudflarePushQueue({sql:{exec(statement,...params){
  const query=db.prepare(statement);
  return {toArray:()=>query.all(...params)};
 }},transactionSync(callback){
  db.exec('BEGIN IMMEDIATE');
  try{const result=callback();db.exec('COMMIT');return result;}
  catch(error){db.exec('ROLLBACK');throw error;}
 }});
}
const now=Date.parse('2027-01-07T08:00:00Z');
const sub=endpoint=>({endpoint,keys:{p256dh:'test',auth:'test'}});
const a=sub('https://web.push.apple.com/test-a'), b=sub('https://web.push.apple.com/test-b');
const reminder=(id,at)=>({id,at,date:'2027-01-07'});

test('only the nearest pending reminder is armed and its replacement is atomic',t=>{
 const queue=fixture(t);
 const token=queue.register(a);
 assert.equal(queue.nextAlarm(),null);
 assert(queue.replace(token,[reminder('old',now),reminder('next',now+1_000)]));
 assert.equal(queue.nextAlarm(),now);
 assert(queue.replace(token,[reminder('new',now+2_000)]));
 assert.equal(queue.nextAlarm(),now+2_000);
 assert.deepEqual(queue.claimDue(now),[]);
 const [claimed]=queue.claimDue(now+2_000);
 assert.equal(claimed.id,'new');
 assert.equal(queue.nextAlarm(),now+32_000,'the lease also schedules crash recovery');
 queue.finish(claimed);
 assert.equal(queue.nextAlarm(),now+602_000,'the completed ID is retained until its delivery window expires');
 assert(queue.replace(token,[reminder('new',now+2_000)]));
 assert.deepEqual(queue.claimDue(now+2_001),[]);
 queue.claimDue(now+602_000);
 assert.equal(queue.nextAlarm(),null);
});

test('the alarm claims independent subscriptions, retries and stops after revocation',t=>{
 const queue=fixture(t);
 const t1=queue.register(a),t2=queue.register(b);
 assert(queue.replace(t1,[reminder('a1',now),reminder('a2',now)]));
 assert(queue.replace(t2,[reminder('b1',now)]));
 const jobs=queue.claimDue(now);
 assert.deepEqual(jobs.map(job=>job.id),['a1','b1']);
 assert.equal(queue.nextAlarm(),now+30_000,'a later reminder waits for its subscription lease');
 queue.finish(jobs[0],now+15_000);
 queue.remove(t2);
 assert(!queue.isLeased(jobs[1]));
 assert.equal(queue.claimDue(now)[0].id,'a2');
 const replacement=queue.register(a);
 assert(!queue.replace(t1,[reminder('obsolete',now+60_000)]));
 assert(queue.replace(replacement,[reminder('new',now+2_000)]));
 queue.expire(jobs[0]);
 assert.equal(queue.claimDue(now+2_000)[0].id,'new','a late delivery failure cannot revoke a new subscription');
});

test('retry leases and expired jobs are bounded',t=>{
 const queue=fixture(t);
 const token=queue.register(a);
 queue.replace(token,[reminder('expiry',now)]);
 const [first]=queue.claimDue(now);
 assert.equal(first.attempts,1);
 queue.finish(first,now+15_000);
 assert.deepEqual(queue.claimDue(now+14_999),[]);
 const [second]=queue.claimDue(now+15_000);
 assert.equal(second.attempts,2);
 assert.equal(queue.claimDue(now+600_000).length,0);
 assert.equal(queue.nextAlarm(),null);
});
