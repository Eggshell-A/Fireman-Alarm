import assert from 'node:assert/strict';
import {createECDH, randomBytes} from 'node:crypto';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {test} from 'node:test';
import {createPushService} from './web-push.mjs';

const startsAt = Date.parse('2027-01-07T00:00:00Z');
const testKey = createECDH('prime256v1').generateKeys().toString('base64url');
const subscription = endpoint => ({
  endpoint,
  keys: {p256dh: testKey, auth: randomBytes(16).toString('base64url')},
});
const appleSubscription = subscription('https://web.push.apple.com/test-push-subscription');

async function fixture(t, send = async () => {}, isPaused = () => false) {
  const directory = await mkdtemp(join(tmpdir(), 'fireman-push-test-'));
  const options = {publicKey: testKey, distPath: directory, dbPath: join(directory, 'queue.sqlite'),
    send, isPaused, now: () => clock};
  let clock = startsAt;
  let service = createPushService(options);
  t.after(async () => {
    service.close();
    await rm(directory, {recursive: true, force: true});
  });
  return {
    advance(ms) {clock += ms;},
    async runDue() {await service.runDue();},
    reopen() {
      service.close();
      service = createPushService(options);
    },
    async request(method, url, body, token) {
      const request = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
      request.method = method;
      request.url = url;
      request.headers = {...(body === undefined ? {} : {'content-type': 'application/json'}),
        ...(token ? {authorization: `Bearer ${token}`} : {})};
      return await new Promise((resolve, reject) => {
        let status, headers;
        const response = {
          writeHead(code, values) {status = code; headers = values;},
          end(data) {
            const type = headers?.['Content-Type'];
            const text = data?.toString() ?? '';
            resolve({status, headers, body: type?.startsWith('application/json') ? JSON.parse(text) : text});
          },
        };
        service.handleRequest(request, response).catch(reject);
      });
    },
    directory,
  };
}

const register = (app, sub = appleSubscription) =>
  app.request('POST', '/api/web-push/register', {subscription: sub});
const replace = (app, token, jobs) => app.request('PUT', '/api/web-push/schedule', {jobs}, token);
const job = (id, at) => ({id, at, date: '2027-01-07'});

test('a paused service rejects old clients, stops dispatch mid-batch and still accepts withdrawal', async t => {
  let paused = false;
  const delivered = [];
  const app = await fixture(t, async (_sub, payload) => {
    delivered.push(payload.id);
    paused = true;
  }, () => paused);
  const {body: {token}} = await register(app);
  await replace(app, token, [job('first', startsAt), job('second', startsAt)]);
  await app.runDue();
  await app.runDue();
  assert.deepEqual(delivered, ['first']);
  assert.equal((await app.request('GET', '/api/web-push/config')).status, 503);
  assert.equal((await register(app)).status, 503);
  assert.equal((await replace(app, token, [])).status, 503);
  assert.equal((await app.request('DELETE', '/api/web-push/schedule', undefined, token)).status, 204);
  paused = false;
  await app.runDue();
  assert.deepEqual(delivered, ['first']);
  assert.equal((await replace(app, token, [])).status, 401);
});

test('a device can register without an invite code, and schedule updates require its token', async t => {
  const app = await fixture(t);
  const config = await app.request('GET', '/api/web-push/config');
  assert.deepEqual(config.body, {publicKey: testKey});
  assert.equal(config.headers['Cache-Control'], 'no-store');
  const registered = await register(app);
  assert.equal(registered.status, 201);
  assert.equal((await register(app, {})).status, 400);
  assert.equal((await register(app, subscription('https://web.push.apple.com.example.net/test'))).status, 400);
  assert.equal((await register(app, subscription('https://web.push.apple.com:8443/test'))).status, 400);
  assert.equal((await register(app, subscription('https://attacker@web.push.apple.com/test'))).status, 400);
  assert.equal((await register(app, subscription('http://127.0.0.1:8080/test'))).status, 400);
  assert.match(registered.body.token, /^[a-f0-9]{64}$/);
  assert.equal((await replace(app, 'f'.repeat(64), [])).status, 401);
  assert.equal((await replace(app, registered.body.token, [job('too far', startsAt + 31 * 86_400_000)])).status, 400);
});

test('changing or deleting the schedule replaces pending reminders without sending another device’s data', async t => {
  const deliveries = [];
  const app = await fixture(t, async (sub, payload) => deliveries.push({endpoint: sub.endpoint, payload}));
  const {body: {token}} = await register(app);
  const other = subscription('https://fcm.googleapis.com/fcm/send/other-device');
  const {body: {token: otherToken}} = await register(app, other);
  for (const [key, id] of [[token, 'old-shift'], [otherToken, 'other-shift']]) {
    assert.deepEqual((await replace(app, key, [job(id, startsAt + 60_000)])).body, {scheduled: 1});
  }
  const receipt = await replace(app, token, [job('new-shift', startsAt + 120_000)]);
  assert.deepEqual(receipt.body, {scheduled: 1});
  app.advance(60_000);
  await app.runDue();
  assert.deepEqual(deliveries, [{endpoint: other.endpoint, payload: {type: 'duty-reminder', id: 'other-shift', date: '2027-01-07'}}]);
  assert.equal((await app.request('DELETE', '/api/web-push/schedule', undefined, token)).status, 204);
  app.advance(60_000);
  await app.runDue();
  assert.equal(deliveries.length, 1);
});

test('pending work survives a restart, and an accepted reminder is not rescheduled under the same ID', async t => {
  const delivered = [];
  const app = await fixture(t, async (_sub, payload) => delivered.push(payload.id));
  const {body: {token}} = await register(app);
  const reminder = job('retained', startsAt + 60_000);
  await replace(app, token, [reminder]);
  app.reopen();
  app.advance(60_000);
  await app.runDue();
  await replace(app, token, [reminder]);
  app.reopen();
  await app.runDue();
  assert.deepEqual(delivered, ['retained']);
});

test('an invalid replacement leaves the old schedule intact, and retries stop at the reminder deadline', async t => {
  const attempted = [];
  const app = await fixture(t, async (_sub, payload) => {
    attempted.push(payload.id);
    if (attempted.length === 1) throw Object.assign(new Error('try later'), {statusCode: 503});
  });
  const {body: {token}} = await register(app);
  const reminders = [job('retry', startsAt + 60_000), job('stale', startsAt + 120_000)];
  await replace(app, token, reminders);
  const invalid = await replace(app, token, [{...reminders[0], date: '2027-02-30'}]);
  assert.equal(invalid.status, 400);
  app.advance(60_000);
  await app.runDue();
  app.advance(30_000);
  await app.runDue();
  app.advance(11 * 60_000);
  await app.runDue();
  assert.deepEqual(attempted, ['retry', 'retry']);
});

test('expired push subscriptions are removed and re-registering rotates the device token', async t => {
  const attempted = [];
  const app = await fixture(t, async (_sub, payload) => {
    attempted.push(payload.id);
    throw Object.assign(new Error('expired endpoint'), {statusCode: 410});
  });
  const {body: {token: oldToken}} = await register(app);
  await replace(app, oldToken, [job('abandoned', startsAt + 30_000)]);
  const {body: {token}} = await register(app);
  assert.notEqual(oldToken, token);
  assert.equal((await replace(app, oldToken, [])).status, 401);
  await replace(app, token, [job('expiry', startsAt + 60_000), job('next-alarm', startsAt + 120_000)]);
  app.advance(180_000);
  await app.runDue();
  assert.deepEqual(attempted, ['expiry']);
  assert.equal((await replace(app, token, [])).status, 401);
});

test('static web app is served from its own root and runtime data cannot be downloaded', async t => {
  const dist = await mkdtemp(join(tmpdir(), 'fireman-push-static-test-'));
  await writeFile(join(dist, 'index.html'), '<title>消防輪值</title>');
  const app = createPushService({publicKey: testKey, distPath: dist, dbPath: ':memory:', send: async () => {}});
  t.after(async () => {
    app.close();
    await rm(dist, {recursive: true, force: true});
  });
  for (const [url, expected] of [['/', 200], ['/../server/web-push.mjs', 404], ['/%2F..%2Fpackage.json', 404], ['/tmp/web-push.sqlite', 404]]) {
    const request = Readable.from([]);
    request.method = 'GET';
    request.url = url;
    request.headers = {};
    let status;
    await app.handleRequest(request, {writeHead(code) {status = code;}, end() {}});
    assert.equal(status, expected);
  }
});
