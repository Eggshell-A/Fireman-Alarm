import assert from 'node:assert/strict';
import {createECDH, randomBytes} from 'node:crypto';
import {test} from 'node:test';
import ece from 'http_ece';
import webPush from 'web-push';

const {publicKey, privateKey} = webPush.generateVAPIDKeys();
const env = {
  PUSH_VAPID_PUBLIC_KEY: publicKey,
  PUSH_VAPID_PRIVATE_KEY: privateKey,
  PUSH_VAPID_SUBJECT: 'mailto:notifications@example.com',
};
const deviceKey = createECDH('prime256v1');
deviceKey.generateKeys();
const authSecret = randomBytes(16);
const subscription = {
  endpoint: 'https://web.push.apple.com/test-subscription',
  keys: {p256dh: deviceKey.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url')},
};
const payload = {type: 'duty-reminder', id: 'duty-2026-12-07-1796601600000', date: '2026-12-07'};

test('Worker sender encrypts the reminder and posts it without following redirects', async t => {
  const {sendWebPush} = await import('./cloudflare-sender.mjs');
  const mockedFetch = t.mock.method(globalThis, 'fetch', async (endpoint, options) => {
    const headers = new Headers(options.headers);
    assert.equal(endpoint, subscription.endpoint);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.signal.aborted, false);
    assert.equal(headers.get('TTL'), '300');
    assert.match(headers.get('Authorization'), /^vapid t=[^,]+, k=/);
    assert.equal(headers.get('Content-Encoding'), 'aes128gcm');
    assert.match(headers.get('Topic'), /^[\w-]{32}$/);
    const plaintext = ece.decrypt(Buffer.from(options.body), {version: 'aes128gcm', privateKey: deviceKey, authSecret});
    assert.deepEqual(JSON.parse(plaintext.toString()), payload);
    return new Response(null, {status: 201});
  });
  await sendWebPush(subscription, payload, 300, env);
  assert.equal(mockedFetch.mock.callCount(), 1);
});

test('Worker sender exposes HTTP status for queue cleanup and retries', async t => {
  const {sendWebPush} = await import('./cloudflare-sender.mjs');
  for (const status of [410, 429, 503]) {
    const mock = t.mock.method(globalThis, 'fetch', async () => new Response('Push service error', {status}));
    await assert.rejects(sendWebPush(subscription, payload, 300, env), {statusCode: status});
    mock.mock.restore();
  }
});
