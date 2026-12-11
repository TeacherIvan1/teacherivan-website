import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import express from 'express';
import WebSocket, { WebSocketServer } from 'ws';

const CONCURRENT_USERS = 30;
const FRAMES_PER_USER = 50; // 1.0s of 20ms PCM frames per concurrent tester
const FRAME_INTERVAL_MS = 20;
const FRAME_BYTES = 640; // 320 samples * 2 bytes (16 kHz mono linear16)

async function main() {
  const usageFile = join(tmpdir(), `ti-voice-load-${randomUUID()}.json`);
  const userDataDir = join(tmpdir(), `ti-voice-load-users-${randomUUID()}`);

  const mockSttServer = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(mockSttServer, 'listening');
  const mockAddr = mockSttServer.address();
  assert.ok(mockAddr && typeof mockAddr === 'object');

  let mockFramesReceived = 0;
  mockSttServer.on('connection', (sock) => {
    sock.on('message', (_data, binary) => {
      if (binary) mockFramesReceived++;
    });
  });

  process.env.NODE_ENV = 'development';
  process.env.DISABLE_GOOGLE_SHEETS_SYNC = 'true';
  process.env.USER_DATA_DIR = userDataDir;
  process.env.DEEPGRAM_STT_URL = `ws://127.0.0.1:${mockAddr.port}/v1/listen`;
  process.env.DEEPGRAM_API_KEY = 'load-test-deepgram-placeholder';
  process.env.GEMINI_API_KEY = 'load-test-gemini-placeholder';
  process.env.VOICE_MONTHLY_BUDGET_USD = '25';
  process.env.MAX_CONCURRENT_VOICE_SESSIONS = String(CONCURRENT_USERS);
  process.env.VOICE_USAGE_PATH = usageFile;

  const [{ default: voiceRouter, attachVoiceStream, getVoiceCapacityStats }, { userStore }] = await Promise.all([
    import('../src/routes/voice.js'),
    import('../src/services/userStore.js'),
  ]);

  const app = express();
  app.use(express.json());
  app.use('/api/voice', voiceRouter);
  const httpServer = app.listen(0, '127.0.0.1');
  const origin = 'https://teacherivan.com';
  attachVoiceStream(httpServer, [origin]);
  await once(httpServer, 'listening');
  const serverAddr = httpServer.address();
  assert.ok(serverAddr && typeof serverAddr === 'object');
  const root = `127.0.0.1:${serverAddr.port}`;

  const loopHistogram = monitorEventLoopDelay({ resolution: 10 });
  loopHistogram.enable();
  const sockets = [];

  try {
    const startMs = Date.now();
    const sessions = await Promise.all(
      Array.from({ length: CONCURRENT_USERS }, async (_, index) => {
        const user = userStore.upsertUser({
          fullName: `Load Tester ${index + 1}`,
          email: `load-tester-${index + 1}-${randomUUID()}@sample.test`,
          plan: 'executive',
        });
        const jwt = userStore.createSessionToken(user.id);
        const ticketRes = await fetch(`http://${root}/api/voice/session`, {
          method: 'POST',
          headers: {
            Origin: origin,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${jwt}`,
            'X-AI-Consent': 'teacher-ivan-ai-v2',
          },
          body: '{}',
        });
        assert.equal(ticketRes.status, 200, `User ${index + 1} expected 200 ticket, got ${ticketRes.status}`);
        const ticket = await ticketRes.json();

        const ws = new WebSocket(`ws://${root}/api/voice/stream`, `ti-voice.${ticket.token}`, { origin });
        sockets.push(ws);
        await once(ws, 'open');
        const readyPromise = once(ws, 'message');
        ws.send(JSON.stringify({ type: 'setup', instruction: 'Speak naturally for 1 minute.', voice: 'Puck' }));
        const [raw] = await readyPromise;
        assert.deepEqual(JSON.parse(String(raw)), { type: 'ready' });
        return ws;
      })
    );

    const midStats = getVoiceCapacityStats();
    assert.equal(midStats.activeSessions, CONCURRENT_USERS);

    // 31st user should hit the configured concurrency cap cleanly (503 VOICE_SERVER_BUSY)
    const overflowUser = userStore.upsertUser({
      fullName: 'Overflow Tester',
      email: `overflow-${randomUUID()}@sample.test`,
      plan: 'executive',
    });
    const overflowJwt = userStore.createSessionToken(overflowUser.id);
    const overflowRes = await fetch(`http://${root}/api/voice/session`, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        Authorization: `Bearer ${overflowJwt}`,
        'X-AI-Consent': 'teacher-ivan-ai-v2',
      },
      body: '{}',
    });
    assert.equal(overflowRes.status, 503);
    assert.equal((await overflowRes.json()).code, 'VOICE_SERVER_BUSY');

    // Stream 50 binary PCM frames (1.0s @ 20ms) concurrently across all 30 users
    const pcmFrame = Buffer.alloc(FRAME_BYTES, 1);
    for (let f = 0; f < FRAMES_PER_USER; f++) {
      for (const ws of sessions) {
        if (ws.readyState === WebSocket.OPEN) ws.send(pcmFrame);
      }
      await new Promise((r) => setTimeout(r, FRAME_INTERVAL_MS));
    }

    await new Promise((r) => setTimeout(r, 150));

    // Close all 30 sessions cleanly
    await Promise.all(
      sessions.map(async (ws) => {
        if (ws.readyState === WebSocket.OPEN) {
          const closed = once(ws, 'close');
          ws.close();
          await closed;
        }
      })
    );
    await new Promise((r) => setTimeout(r, 50));

    const endStats = getVoiceCapacityStats();
    assert.equal(endStats.activeSessions, 0, 'Expected zero active sessions after teardown');
    assert.ok(
      mockFramesReceived >= CONCURRENT_USERS * FRAMES_PER_USER * 0.9,
      `Expected >=90% PCM frames forwarded (got ${mockFramesReceived})`
    );

    const rssMb = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
    const p99LoopLagMs = Math.round((loopHistogram.percentile(99) / 1e6) * 100) / 100;
    console.log(
      JSON.stringify(
        {
          ok: true,
          concurrentUsers: CONCURRENT_USERS,
          overflowBlockedWith503: true,
          framesForwardedToMockStt: mockFramesReceived,
          expectedFrames: CONCURRENT_USERS * FRAMES_PER_USER,
          rssMb,
          p99EventLoopLagMs: p99LoopLagMs,
          elapsedMs: Date.now() - startMs,
          finalActiveSessions: endStats.activeSessions,
        },
        null,
        2
      )
    );
  } finally {
    loopHistogram.disable();
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.terminate();
      }
    }
    httpServer.close();
    mockSttServer.close();
    rmSync(usageFile, { force: true });
    rmSync(userDataDir, { recursive: true, force: true });
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[voice:load-test] FAILED:', err);
    process.exit(1);
  });
