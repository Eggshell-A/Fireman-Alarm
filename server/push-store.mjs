import {createHash, randomBytes} from 'node:crypto';
import {closeSync, mkdirSync, openSync} from 'node:fs';
import {dirname} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

import {reminderLifetime} from './push-validation.mjs';
const sendLease = 30_000;
const digest = token => createHash('sha256').update(token).digest('hex');

export function openPushStore(path) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), {recursive: true, mode: 0o700});
    closeSync(openSync(path, 'a', 0o600));
  }
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      endpoint TEXT NOT NULL UNIQUE,
      subscription TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      id TEXT NOT NULL,
      at INTEGER NOT NULL,
      date TEXT NOT NULL,
      retry_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      lease_until INTEGER,
      finished INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (device_id, id)
    );
    CREATE INDEX IF NOT EXISTS jobs_due ON jobs(finished, retry_at);
  `);

  const transaction = fn => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  const byToken = db.prepare('SELECT id, endpoint FROM devices WHERE token_hash = ?');
  const register = db.prepare(`
    INSERT INTO devices (token_hash, endpoint, subscription) VALUES (?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET token_hash = excluded.token_hash, subscription = excluded.subscription
    RETURNING id
  `);
  const cancelPending = db.prepare('DELETE FROM jobs WHERE device_id = ? AND finished = 0');
  const listJobs = db.prepare('SELECT id, finished FROM jobs WHERE device_id = ?');
  const removePending = db.prepare('DELETE FROM jobs WHERE device_id = ? AND id = ? AND finished = 0');
  const saveJob = db.prepare(`
    INSERT INTO jobs (device_id, id, at, date, retry_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(device_id, id) DO UPDATE SET at = excluded.at, date = excluded.date, retry_at = excluded.retry_at, attempts = 0
    WHERE finished = 0 AND lease_until IS NULL AND (jobs.at <> excluded.at OR jobs.date <> excluded.date)
  `);
  const deleteByToken = db.prepare('DELETE FROM devices WHERE token_hash = ?');
  const nextJob = db.prepare(`
    SELECT j.device_id AS deviceId, j.id, j.at, j.date, j.attempts, d.subscription, d.token_hash AS tokenHash
    FROM jobs j JOIN devices d ON d.id = j.device_id
    WHERE j.finished = 0 AND j.retry_at <= ? AND j.at > ? AND (j.lease_until IS NULL OR j.lease_until <= ?)
      AND NOT EXISTS (SELECT 1 FROM jobs active
                      WHERE active.device_id = j.device_id AND active.finished = 0 AND active.lease_until > ?)
    ORDER BY j.retry_at, j.at, j.device_id, j.id LIMIT 1
  `);
  const claimJob = db.prepare('UPDATE jobs SET lease_until = ?, attempts = attempts + 1 WHERE device_id = ? AND id = ?');
  const finishJob = db.prepare(`
    UPDATE jobs SET finished = ?, retry_at = ?, lease_until = NULL
    WHERE device_id = ? AND id = ? AND lease_until = ?
  `);
  const deleteExpired = db.prepare('DELETE FROM jobs WHERE at <= ?');
  const expireDevice = db.prepare('DELETE FROM devices WHERE id = ? AND token_hash = ?');

  return {
    register(subscription) {
      return transaction(() => {
        const token = randomBytes(32).toString('hex');
        const {id} = register.get(digest(token), subscription.endpoint, JSON.stringify(subscription));
        cancelPending.run(id);
        return token;
      });
    },
    replace(token, jobs, endpoint) {
      return transaction(() => {
        const device = byToken.get(digest(token));
        if (!device) return false;
        if (endpoint && device.endpoint !== endpoint) return null;
        const incoming = new Set(jobs.map(job => job.id));
        const previous = listJobs.all(device.id);
        for (const {id, finished} of previous) {
          if (!finished && !incoming.has(id)) removePending.run(device.id, id);
        }
        for (const job of jobs) {
          if (!job.retainOnly) saveJob.run(device.id, job.id, job.at, job.date, job.at);
        }
        const existing = new Set(previous.map(job => job.id));
        return jobs.filter(job => job.retainOnly && existing.has(job.id)).map(job => job.id);
      });
    },
    remove(token) {deleteByToken.run(digest(token));},
    prune(now) {deleteExpired.run(now - reminderLifetime);},
    claim(now) {
      return transaction(() => {
        const job = nextJob.get(now, now - reminderLifetime, now, now);
        if (!job) return undefined;
        const leaseUntil = now + sendLease;
        claimJob.run(leaseUntil, job.deviceId, job.id);
        return {...job, subscription: JSON.parse(job.subscription), leaseUntil, attempts: job.attempts + 1};
      });
    },
    finish(job, retryAt) {
      finishJob.run(retryAt === undefined ? 1 : 0, retryAt ?? job.at, job.deviceId, job.id, job.leaseUntil);
    },
    expire(job) {expireDevice.run(job.deviceId, job.tokenHash);},
    close() {db.close();},
  };
}
