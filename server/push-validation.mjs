import {Buffer} from 'node:buffer';

export const reminderLifetime=10*60_000;
const maxSchedule = 30 * 86_400_000;
const maxJobs = 1000;
export const maxBody = 256 * 1024;
export const tokenPattern = /^[a-f0-9]{64}$/;
export function fail(status) {
  return Object.assign(new Error('Invalid push request'), {httpStatus: status});
}

function decodeKey(value, length) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw fail(400);
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.length !== length || decoded.toString('base64url') !== value) throw fail(400);
  return decoded;
}

export function validateSubscription(input) {
  if (typeof input?.endpoint !== 'string' || input.endpoint.length > 2048) throw fail(400);
  let url;
  try {url = new URL(input.endpoint);} catch {throw fail(400);}
  const host = url.hostname;
  const permitted = host.endsWith('.push.apple.com') ||
    host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com';
  if (!permitted || url.protocol !== 'https:' || url.port || url.username || url.password ||
      url.hash || url.pathname === '/') throw fail(400);

  const {p256dh, auth} = input.keys ?? {};
  if (decodeKey(p256dh, 65)[0] !== 4) throw fail(400);
  decodeKey(auth, 16);
  return {endpoint: url.href, keys: {p256dh, auth}};
}

function validDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function validateJobs(jobs, now) {
  if (!Array.isArray(jobs) || jobs.length > maxJobs) throw fail(400);
  const ids = new Set();
  const pending = [];
  for (const job of jobs) {
    if (typeof job?.id !== 'string' || !/^[\x21-\x7e]{1,160}$/.test(job.id) ||
        !Number.isSafeInteger(job.at) || job.at > now + maxSchedule || !validDate(job.date) ||
        (job.retainOnly !== undefined && job.retainOnly !== true) || ids.has(job.id)) throw fail(400);
    ids.add(job.id);
    if (job.at > now - reminderLifetime) {
      const entry = {id: job.id, at: job.at, date: job.date};
      if (job.retainOnly) entry.retainOnly = true;
      pending.push(entry);
    }
  }
  return pending;
}

export function validateSchedule({jobs, revision, endpoint}, now) {
  if (revision !== undefined && (typeof revision !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(revision) || typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048)) {
    throw fail(400);
  }
  return {jobs: validateJobs(jobs, now), revision, endpoint: revision ? endpoint : undefined};
}

export function scheduleReceipt({jobs, revision}, retained) {
  if (retained === false) throw fail(401);
  if (retained === null) throw fail(409); // The device token belongs to a different subscription.
  const scheduled = jobs.filter(job => !job.retainOnly).length;
  return revision ? {scheduled, revision, retained} : {scheduled};
}
