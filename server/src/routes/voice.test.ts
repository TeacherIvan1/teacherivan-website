import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import WebSocket from 'ws';
import voiceRouter, { attachVoiceStream } from './voice.js';
import { userStore } from '../services/userStore.js';
import { splitVoiceSentences } from '../services/deepgramVoiceService.js';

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
