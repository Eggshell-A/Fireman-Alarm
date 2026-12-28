import {createHash,randomBytes} from 'node:crypto';
import {reminderLifetime} from './push-validation.mjs';

const leaseMs=30_000;
const alarmBatchSize=4;
const hash=value=>createHash('sha256').update(value).digest('hex');

export function openCloudflarePushQueue(storage){
 const query=(sql,...params)=>storage.sql.exec(sql,...params).toArray();
 const transaction=callback=>storage.transactionSync(callback);
 query(`CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  endpoint TEXT NOT NULL UNIQUE,
  subscription TEXT NOT NULL
 )`);
 query(`CREATE TABLE IF NOT EXISTS jobs (
  device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  at INTEGER NOT NULL,
  date TEXT NOT NULL,
  retry_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER,
  finished INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (device_id,id)
 )`);
 query('CREATE INDEX IF NOT EXISTS jobs_due ON jobs(finished,retry_at)');

 return {
  register(subscription){
   const token=randomBytes(32).toString('hex');
   transaction(()=>{
    const [{id}]=query(`INSERT INTO devices (token_hash,endpoint,subscription) VALUES (?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET token_hash=excluded.token_hash,subscription=excluded.subscription
     RETURNING id`,hash(token),subscription.endpoint,JSON.stringify(subscription));
    query('DELETE FROM jobs WHERE device_id=? AND finished=0',id);
   });
   return token;
  },
  replace(token,jobs,endpoint){
   return transaction(()=>{
    const [device]=query('SELECT id,endpoint FROM devices WHERE token_hash=?',hash(token));
    if(!device)return false;
    if(endpoint&&device.endpoint!==endpoint)return null;
    const incoming=new Set(jobs.map(job=>job.id));
    const previous=query('SELECT id,finished FROM jobs WHERE device_id=?',device.id);
    for(const {id,finished} of previous){
     if(!finished&&!incoming.has(id))query('DELETE FROM jobs WHERE device_id=? AND id=?',device.id,id);
    }
    for(const job of jobs){
     if(job.retainOnly)continue;
     query(`INSERT INTO jobs (device_id,id,at,date,retry_at) VALUES (?,?,?,?,?)
      ON CONFLICT(device_id,id) DO UPDATE SET at=excluded.at,date=excluded.date,retry_at=excluded.retry_at,attempts=0
      WHERE finished=0 AND lease_until IS NULL AND (jobs.at<>excluded.at OR jobs.date<>excluded.date)`,
     device.id,job.id,job.at,job.date,job.at);
    }
    const existing=new Set(previous.map(job=>job.id));
    return jobs.filter(job=>job.retainOnly&&existing.has(job.id)).map(job=>job.id);
   });
  },
  remove(token){query('DELETE FROM devices WHERE token_hash=?',hash(token));},
  nextAlarm(){
   const [{at}]=query(`WITH leases AS (
     SELECT device_id,MAX(lease_until) AS until FROM jobs WHERE finished=0 GROUP BY device_id
    ), deadlines AS (
     SELECT j.at+? AS at FROM jobs j
     UNION ALL
     SELECT MAX(j.retry_at,COALESCE(l.until,j.retry_at)) FROM jobs j
     LEFT JOIN leases l ON l.device_id=j.device_id WHERE j.finished=0
    )
    SELECT MIN(at) AS at FROM deadlines`,reminderLifetime);
   return at;
  },
  claimDue(now){
   return transaction(()=>{
    query('DELETE FROM jobs WHERE at<=?',now-reminderLifetime);
    const jobs=[];
    for(let index=0;index<alarmBatchSize;index++){
     const [job]=query(`SELECT j.device_id AS deviceId,j.id,j.at,j.date,j.attempts,d.subscription,d.token_hash AS tokenHash
      FROM jobs j JOIN devices d ON d.id=j.device_id
      WHERE j.finished=0 AND j.retry_at<=? AND NOT EXISTS (
       SELECT 1 FROM jobs active WHERE active.device_id=j.device_id AND active.finished=0 AND active.lease_until>?
      )
      ORDER BY j.retry_at,j.at,j.device_id,j.id LIMIT 1`,now,now);
     if(!job)break;
     const leaseUntil=now+leaseMs;
     query('UPDATE jobs SET lease_until=?,attempts=attempts+1 WHERE device_id=? AND id=?',leaseUntil,job.deviceId,job.id);
     jobs.push({...job,subscription:JSON.parse(job.subscription),leaseUntil,attempts:job.attempts+1});
    }
    return jobs;
   });
  },
  isLeased(job){
   return Boolean(query(`SELECT 1 FROM jobs j JOIN devices d ON d.id=j.device_id
    WHERE j.device_id=? AND j.id=? AND j.lease_until=? AND d.token_hash=?`,job.deviceId,job.id,job.leaseUntil,job.tokenHash).length);
  },
  finish(job,retryAt){
   query(`UPDATE jobs SET finished=?,retry_at=?,lease_until=NULL
    WHERE device_id=? AND id=? AND lease_until=? AND EXISTS (SELECT 1 FROM devices WHERE id=? AND token_hash=?)`,
   retryAt===undefined?1:0,retryAt??job.at,job.deviceId,job.id,job.leaseUntil,job.deviceId,job.tokenHash);
  },
  expire(job){query('DELETE FROM devices WHERE id=? AND token_hash=?',job.deviceId,job.tokenHash);}
 };
}
