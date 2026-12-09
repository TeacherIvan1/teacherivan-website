import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import authRouter from './auth.js';
import privacyRouter from './privacy.js';
import { requireMobileAiAccess } from '../middleware/mobileAi.js';
import { userStore } from '../services/userStore.js';

test('privacy routes require a real account session and report failed delivery', async (t) => {
  const app = express();
  app.use(express.json());
  app.use('/auth', authRouter);
  app.use('/privacy', privacyRouter);
  app.post('/voice', requireMobileAiAccess, (_req, res) => { res.sendStatus(204); });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  const user = userStore.upsertUser({ fullName: 'Privacy Tester', email: 'privacy-review@example.test', dateOfBirth: '1990-01-01' });
  const jwt = userStore.createSessionToken(user.id);
  const headers = { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' };
  assert.equal(userStore.verifySessionToken(Buffer.from(`${user.id}:student`).toString('base64')), null);
  assert.equal((await fetch(`${base}/auth/me?email=${encodeURIComponent(user.email)}`)).status, 401);
  assert.equal((await fetch(`${base}/auth/sync`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user }),
  })).status, 401);
  assert.equal((await fetch(`${base}/auth/ack-plan-notification`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email }),
  })).status, 401);
  const me = await fetch(`${base}/auth/me`, { headers });
  assert.equal(me.status, 200);
  assert.equal(Object.hasOwn((await me.json()).user, 'password'), false);

  const requests: string[] = [];
  let deliveryStatus = 503;
  app.post('/mail-test', (req, res) => {
    requests.push(req.body.type);
    res.sendStatus(deliveryStatus);
  });
  const env = { ...process.env };
  t.after(() => {
    for (const name of ['SMTP_HOST', 'RESEND_API_KEY', 'EMAIL_WEBHOOK_URL', 'MOBILE_AI_ENABLED']) {
      if (env[name] === undefined) delete process.env[name];
      else process.env[name] = env[name];
    }
  });
  delete process.env.SMTP_HOST;
  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_WEBHOOK_URL = `${base}/mail-test`;
  const submit = (route: string, body: object, signedIn = true) => fetch(`${base}/privacy/${route}`, {
    method: 'POST',
    headers: signedIn ? headers : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal((await submit('account', { type: 'delete_account' }, false)).status, 401);
  assert.equal((await submit('account', { type: 'delete_account' })).status, 503);
  deliveryStatus = 200;
  assert.equal((await submit('account', { type: 'delete_account' })).status, 202);
  assert.equal((await submit('report-ai', { type: 'report_ai_content', note: 'Offensive response' }, false)).status, 202);
  assert.deepEqual(requests, ['privacy_request', 'privacy_request', 'ai_content_report']);

  const voiceHeaders = { ...headers, Origin: 'capacitor://app.teacherivan.com' };
  delete process.env.MOBILE_AI_ENABLED;
  assert.equal((await fetch(`${base}/voice`, { method: 'POST', headers: voiceHeaders })).status, 403);
  process.env.MOBILE_AI_ENABLED = 'true';
  assert.equal((await fetch(`${base}/voice`, { method: 'POST', headers: voiceHeaders })).status, 403);
  assert.equal((await fetch(`${base}/voice`, {
    method: 'POST', headers: { ...voiceHeaders, 'X-AI-Consent': 'teacher-ivan-ai-v2' },
  })).status, 204);
  const minor = userStore.upsertUser({ fullName: 'Minor Tester', email: 'privacy-age@example.test', dateOfBirth: '2020-01-01' });
  assert.equal((await fetch(`${base}/voice`, {
    method: 'POST',
    headers: { ...voiceHeaders, Authorization: `Bearer ${userStore.createSessionToken(minor.id)}`, 'X-AI-Consent': 'teacher-ivan-ai-v2' },
  })).status, 403);
});
