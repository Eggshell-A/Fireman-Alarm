import {createHash} from 'node:crypto';
import webPush from 'web-push';

export async function sendWebPush(subscription, payload, ttl, env) {
  const topic = createHash('sha256').update(payload.id).digest('base64url').slice(0, 32);
  const request = webPush.generateRequestDetails(subscription, JSON.stringify(payload), {
    TTL: ttl,
    topic,
    vapidDetails: {
      publicKey: env.PUSH_VAPID_PUBLIC_KEY,
      privateKey: env.PUSH_VAPID_PRIVATE_KEY,
      subject: env.PUSH_VAPID_SUBJECT,
    },
  });

  const headers = new Headers(request.headers);
  headers.delete('Content-Length');
  const response = await fetch(request.endpoint, {
    method: request.method,
    headers,
    body: request.body,
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  await response.body?.cancel().catch(() => {});
  if (!response.ok) {
    throw Object.assign(new Error(`Push service responded with HTTP ${response.status}`), {
      statusCode: response.status,
    });
  }
}
