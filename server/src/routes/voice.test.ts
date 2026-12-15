import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import WebSocket from 'ws';
import voiceRouter, { attachVoiceStream, getVoiceCapacityStats } from './voice.js';
import { userStore } from '../services/userStore.js';
import { splitVoiceSentences, computeAdaptiveHedgeDelay, resolveBridgePersona } from '../services/deepgramVoiceService.js';

test('paid voice tickets bind to the origin, expire on use, and resume without a second quota charge', async (t) => {
  const app = express();
  app.use(express.json());
  app.use('/api/voice', voiceRouter);
  const server = app.listen(0, '127.0.0.1');
  const origin = 'https://teacherivan.com';
  attachVoiceStream(server, [origin]);
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const root = `127.0.0.1:${address.port}`;
  const env = { ...process.env };
  process.env.DEEPGRAM_API_KEY = 'test-deepgram-placeholder';
  process.env.GEMINI_API_KEY = 'test-gemini-placeholder';
  process.env.VOICE_MONTHLY_BUDGET_USD = '10';
  process.env.VOICE_USAGE_PATH = join(tmpdir(), `ti-voice-ticket-${randomUUID()}.json`);
  t.after(() => {
    server.close();
    for (const name of ['DEEPGRAM_API_KEY', 'GEMINI_API_KEY', 'VOICE_MONTHLY_BUDGET_USD', 'VOICE_USAGE_PATH']) {
      if (env[name] === undefined) delete process.env[name];
      else process.env[name] = env[name];
    }
  });
  const user = userStore.upsertUser({ fullName: 'Voice Test Student', email: 'voice-review@example.test' });
  const sessionsBefore = user.dailySessionsUsed ?? 0;
  const jwt = userStore.createSessionToken(user.id);
  const request = (body: object, consent = true, signedIn = true) => fetch(`http://${root}/api/voice/session`, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      ...(signedIn ? { Authorization: `Bearer ${jwt}` } : {}),
      ...(consent ? { 'X-AI-Consent': 'teacher-ivan-ai-v2' } : {}),
    },
    body: JSON.stringify(body),
  });
  assert.equal((await request({}, true, false)).status, 204);
  assert.equal((await request({}, false)).status, 403);
  const response = await request({});
  assert.equal(response.status, 200);
  const ticket = await response.json();

  const rejected = new WebSocket(`ws://${root}/api/voice/stream`, `ti-voice.${ticket.token}`, { origin: 'https://example.test' });
  await assert.rejects(once(rejected, 'open'), /403/);
  const connection = new WebSocket(`ws://${root}/api/voice/stream`, `ti-voice.${ticket.token}`, { origin });
  t.after(() => connection.terminate());
  await once(connection, 'open');
  const message = once(connection, 'message');
  connection.send(JSON.stringify({ type: 'setup', instruction: 'Practice conversational English', voice: 'Aoede' }));
  assert.deepEqual(JSON.parse(String((await message)[0])), { type: 'ready' });
  assert.equal((await request({ resume: ticket.resume })).status, 409);

  const replay = new WebSocket(`ws://${root}/api/voice/stream`, `ti-voice.${ticket.token}`, { origin });
  await assert.rejects(once(replay, 'open'), /403/);
  const ended = once(connection, 'close');
  connection.close();
  await ended;
  const resumed = await request({ resume: ticket.resume });
  assert.equal(resumed.status, 200);
  assert.equal((await resumed.json()).resume, ticket.resume);
  assert.equal(userStore.findById(user.id)?.dailySessionsUsed, sessionsBefore + 1);
  process.env.VOICE_MONTHLY_BUDGET_USD = '0';
  assert.equal((await request({ resume: ticket.resume })).status, 429);
});

test('splitVoiceSentences streams first natural clause (>=20 chars, >=4 words) without buffering full turn', () => {
  const [tooShortChunks] = splitVoiceSentences('Sure, let us try that example right now', true);
  assert.deepEqual(tooShortChunks, []);
  const [clauses, tail] = splitVoiceSentences('That sounds really good, tell me more about your day', true);
  assert.deepEqual(clauses, ['That sounds really good,']);
  assert.equal(tail, 'tell me more about your day');
});

test('enforces MAX_CONCURRENT_VOICE_SESSIONS cap and adaptive LLM hedge thresholds', async (t) => {
  const app = express();
  app.use(express.json());
  app.use('/api/voice', voiceRouter);
  const server = app.listen(0, '127.0.0.1');
  const origin = 'https://teacherivan.com';
  attachVoiceStream(server, [origin]);
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const root = `127.0.0.1:${address.port}`;

  const saved = {
    DEEPGRAM_API_KEY: process.env.DEEPGRAM_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    VOICE_MONTHLY_BUDGET_USD: process.env.VOICE_MONTHLY_BUDGET_USD,
    MAX_CONCURRENT_VOICE_SESSIONS: process.env.MAX_CONCURRENT_VOICE_SESSIONS,
    VOICE_USAGE_PATH: process.env.VOICE_USAGE_PATH,
  };
  process.env.DEEPGRAM_API_KEY = 'test-deepgram-placeholder';
  process.env.GEMINI_API_KEY = 'test-gemini-placeholder';
  process.env.VOICE_MONTHLY_BUDGET_USD = '25';
  process.env.MAX_CONCURRENT_VOICE_SESSIONS = '1';
  process.env.VOICE_USAGE_PATH = join(tmpdir(), `ti-voice-cap-${randomUUID()}.json`);
  t.after(() => {
    server.close();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const user1 = userStore.upsertUser({ fullName: 'Cap Tester 1', email: `cap1-${randomUUID()}@sample.test` });
  const user2 = userStore.upsertUser({ fullName: 'Cap Tester 2', email: `cap2-${randomUUID()}@sample.test` });
  const jwt1 = userStore.createSessionToken(user1.id);
  const jwt2 = userStore.createSessionToken(user2.id);

  const r1 = await fetch(`http://${root}/api/voice/session`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', Authorization: `Bearer ${jwt1}`, 'X-AI-Consent': 'teacher-ivan-ai-v2' },
    body: '{}',
  });
  assert.equal(r1.status, 200);
  const ticket1 = await r1.json();
  const ws1 = new WebSocket(`ws://${root}/api/voice/stream`, `ti-voice.${ticket1.token}`, { origin });
  t.after(() => ws1.terminate());
  await once(ws1, 'open');
  ws1.send(JSON.stringify({ type: 'setup', instruction: 'Test cap', voice: 'Puck' }));
  await once(ws1, 'message');

  assert.equal(getVoiceCapacityStats().activeSessions >= 1, true);
  const r2 = await fetch(`http://${root}/api/voice/session`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', Authorization: `Bearer ${jwt2}`, 'X-AI-Consent': 'teacher-ivan-ai-v2' },
    body: '{}',
  });
  assert.equal(r2.status, 503);
  assert.equal((await r2.json()).code, 'VOICE_SERVER_BUSY');

  ws1.close();
  await once(ws1, 'close');

  assert.equal(computeAdaptiveHedgeDelay(2, null), 1500);
  assert.equal(computeAdaptiveHedgeDelay(7, null), 2500);
  assert.equal(computeAdaptiveHedgeDelay(10, null), null);
  assert.equal(computeAdaptiveHedgeDelay(1, 5000), null);

  assert.equal(resolveBridgePersona({ persona: 'emma', voice: 'Achird' }), 'emma');
  assert.equal(resolveBridgePersona({ voice: 'Sulafat' }), 'emma');
  assert.equal(resolveBridgePersona({ voice: 'Aoede' }), 'emma');
  assert.equal(resolveBridgePersona({ voice: 'Achird' }), 'teacher-ivan');
  assert.equal(resolveBridgePersona({ persona: 'teacher-ivan', voice: 'Puck' }), 'teacher-ivan');
});
