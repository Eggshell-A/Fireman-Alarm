import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile, realpath} from 'node:fs/promises';
import {resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {openPushStore} from './push-store.mjs';
import {fail, maxBody, reminderLifetime, tokenPattern, validateSchedule, scheduleReceipt, validateSubscription} from './push-validation.mjs';
import {pwaAlarmsPaused} from '../src/pwaAlarmPolicy.js';

const noCache = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'};

function respond(response, status, body) {
  if (body === undefined) {
    response.writeHead(status, noCache);
    response.end();
    return;
  }
  response.writeHead(status, {...noCache, 'Content-Type': 'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
}

async function jsonBody(request) {
  const type = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw fail(415);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= maxBody) chunks.push(chunk);
  }
  if (size > maxBody) throw fail(413);
  try {
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw fail(400);
    return payload;
  } catch {
    throw fail(400);
  }
}

const contentTypes = new Map(Object.entries({
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  webmanifest: 'application/manifest+json',
  png: 'image/png',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
}));

async function serveAsset(request, response, pathname, root) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return respond(response, 405);
  if (!root) return respond(response, 404);
  const path = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  const resolved = resolve(root, `.${path}`);
  const type = contentTypes.get(resolved.split('.').at(-1));
  if (!resolved.startsWith(root + sep) || !type) return respond(response, 404);
  let data;
  try {
    const actual = await realpath(resolved);
    if (!actual.startsWith(root + sep)) return respond(response, 404);
    data = await readFile(actual);
  } catch {
    return respond(response, 404);
  }
  response.writeHead(200, {
    'Content-Type': type,
    'Content-Length': data.byteLength,
    'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(request.method === 'HEAD' ? undefined : data);
}

export function createPushService({publicKey, dbPath, distPath, send, now = Date.now, isPaused = () => pwaAlarmsPaused}) {
  const store = openPushStore(dbPath);
  const root = distPath ? realpath(distPath).catch(() => undefined) : Promise.resolve(undefined);
  let running;

  async function handleRequest(request, response) {
    try {
      const pathname = new URL(request.url, 'http://localhost').pathname;
      if (!pathname.startsWith('/api/')) {
        await serveAsset(request, response, pathname, await root);
        return;
      }
      if (pathname === '/api/web-push/config') {
        if (isPaused()) throw fail(503);
        return request.method === 'GET' ? respond(response, 200, {publicKey}) : respond(response, 405);
      }
      if (pathname === '/api/web-push/register') {
        if (request.method !== 'POST') return respond(response, 405);
        if (isPaused()) throw fail(503);
        const body = await jsonBody(request);
        if (isPaused()) throw fail(503);
        const token = store.register(validateSubscription(body.subscription));
        return respond(response, 201, {token});
      }
      if (pathname === '/api/web-push/schedule') {
        const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
        if (!token || !tokenPattern.test(token)) throw fail(401);
        if (request.method === 'DELETE') {
          store.remove(token);
          return respond(response, 204);
        }
        if (request.method !== 'PUT') return respond(response, 405);
        if (isPaused()) throw fail(503);
        const schedule = validateSchedule(await jsonBody(request), now());
        if (isPaused()) throw fail(503);
        const retained = store.replace(token, schedule.jobs, schedule.endpoint);
        return respond(response, 200, scheduleReceipt(schedule, retained));
      }
      return respond(response, 404);
    } catch (error) {
      const status = error.httpStatus ?? (error instanceof URIError ? 400 : 500);
      if (status === 500) console.error('Web Push request failed.');
      if (!response.headersSent) respond(response, status, {error: status});
    }
  }

  async function deliverPending() {
    if (isPaused()) return;
    store.prune(now());
    const deliver = async () => {
      for (let i = 0; i < 16; i++) {
        if (isPaused()) return;
        const job = store.claim(now());
        if (!job) return;
        const secondsLeft = Math.max(1, Math.ceil((job.at + reminderLifetime - now()) / 1000));
        try {
          await send(job.subscription, {type: 'duty-reminder', id: job.id, date: job.date}, secondsLeft);
          store.finish(job);
        } catch (error) {
          if (error.statusCode === 404 || error.statusCode === 410) {
            store.expire(job);
          } else if (!error.statusCode || [408, 429].includes(error.statusCode) || error.statusCode >= 500) {
            const retry = now() + Math.min(120_000, 15_000 * 2 ** (job.attempts - 1));
            store.finish(job, retry < job.at + reminderLifetime ? retry : undefined);
          } else {
            store.finish(job);
          }
        }
      }
    };
    await Promise.all(Array.from({length: 4}, deliver));
  }

  return {
    handleRequest,
    runDue() {
      running ??= deliverPending().finally(() => {running = undefined;});
      return running;
    },
    async stop() {
      await running;
      store.close();
    },
    close() {store.close();},
  };
}

async function start() {
  const {
    PUSH_VAPID_PUBLIC_KEY: publicKey,
    PUSH_VAPID_PRIVATE_KEY: privateKey,
    PUSH_VAPID_SUBJECT: subject,
    PUSH_DB_PATH,
    PORT = '4174',
    HOST = '127.0.0.1',
  } = process.env;
  if (!publicKey || !privateKey || !subject) {
    throw new Error('Set the Web Push VAPID keys and a public VAPID contact.');
  }
  const distPath = await realpath(fileURLToPath(new URL('../dist/', import.meta.url)));
  const dbPath = resolve(PUSH_DB_PATH ?? 'tmp/web-push.sqlite');
  if (dbPath.startsWith(distPath + sep)) throw new Error('Keep the push database outside the web root.');
  const {default: webPush} = await import('web-push');
  webPush.setVapidDetails(subject, publicKey, privateKey);
  const push = createPushService({
    publicKey, dbPath, distPath,
    send(subscription, payload, ttl) {
      const topic = createHash('sha256').update(payload.id).digest('base64url').slice(0, 32);
      return webPush.sendNotification(subscription, JSON.stringify(payload), {
        TTL: ttl,
        timeout: 10_000,
        topic,
      });
    },
  });
  const server = createServer({requestTimeout: 15_000, headersTimeout: 10_000}, push.handleRequest);
  const poll = () => void push.runDue().catch(() => console.error('Web Push scheduler failed.'));
  const timer = setInterval(poll, 15_000);
  server.listen(Number(PORT), HOST, () => {
    console.log(`Serving Fireman Alarm and Web Push on ${HOST}:${PORT}`);
    poll();
  });
  const stop = () => {
    clearInterval(timer);
    server.close(() => void push.stop());
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  start().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
