import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createVoiceRouter } from './voice.js';
import { synthesizeDeepgramSegment } from '../services/deepgramVoiceService.js';

async function withVoiceServer(
  routerDeps: Parameters<typeof createVoiceRouter>[0],
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use('/api/voice', createVoiceRouter(routerDeps));

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral port');
    }
    await run(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test('synthesizeDeepgramSegment routes persona and language to the configured Aura-2 model', async () => {
  const seenModels: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    seenModels.push(url.searchParams.get('model') || '');
    return new Response(Buffer.from([1, 2, 3, 4]), { status: 200 });
  };
  const noopReserve = async () => ({ month: '2026-12', costMicros: 100 });

  const ivanEs = await synthesizeDeepgramSegment({
    text: 'Buen intento.',
    persona: 'teacher-ivan',
    language: 'es',
    apiKey: 'dg-test-key',
    fetchImpl: fakeFetch,
    reserveUsageImpl: noopReserve,
  });
  const ivanEn = await synthesizeDeepgramSegment({
    text: 'Take your time.',
    persona: 'teacher-ivan',
    language: 'en',
    apiKey: 'dg-test-key',
    fetchImpl: fakeFetch,
    reserveUsageImpl: noopReserve,
  });
  const emmaEs = await synthesizeDeepgramSegment({
    text: 'Muy bien.',
    persona: 'emma',
    language: 'es',
    apiKey: 'dg-test-key',
    fetchImpl: fakeFetch,
    reserveUsageImpl: noopReserve,
  });
  const emmaAlt = await synthesizeDeepgramSegment({
    text: 'Take your time.',
    persona: 'emma',
    language: 'en',
    useAuditionAlternative: true,
    apiKey: 'dg-test-key',
    fetchImpl: fakeFetch,
    reserveUsageImpl: noopReserve,
  });

  assert.deepStrictEqual(seenModels, [
    'aura-2-sirio-es',
    'aura-2-aries-en',
    'aura-2-estrella-es',
    'aura-2-helena-en',
  ]);
  assert.strictEqual(ivanEs.model, 'aura-2-sirio-es');
  assert.strictEqual(ivanEn.model, 'aura-2-aries-en');
  assert.strictEqual(emmaEs.model, 'aura-2-estrella-es');
  assert.strictEqual(emmaAlt.model, 'aura-2-helena-en');
});

test('POST /api/voice/speak returns 204 when DEEPGRAM_API_KEY is missing and 403 without AI consent', async () => {
  await withVoiceServer(
    { hasApiKey: () => false },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/voice/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-AI-Consent': 'teacher-ivan-ai-v2' },
        body: JSON.stringify({ persona: 'teacher-ivan', segments: [{ text: 'Hola', language: 'es' }] }),
      });
      assert.strictEqual(res.status, 204);
    },
  );

  await withVoiceServer(
    { hasApiKey: () => true },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/voice/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona: 'emma', segments: [{ text: 'Hello', language: 'en' }] }),
      });
      assert.strictEqual(res.status, 403);
    },
  );
});

test('POST /api/voice/speak preserves segment order for mixed Spanish explanations and English examples', async () => {
  const calls: Array<{ persona?: string | null; language?: string | null; text: string }> = [];
  await withVoiceServer(
    {
      hasApiKey: () => true,
      readBudget: async () => ({ month: '2026-12', estimatedUsd: 1.0, monthlyBudgetUsd: 25, chars: 0, seconds: 0 } as never),
      synthesizeSegment: async ({ text, persona, language }) => {
        calls.push({ text, persona, language });
        return {
          persona: persona === 'emma' ? 'emma' : 'teacher-ivan',
          language: language === 'es' ? 'es' : 'en',
          model: language === 'es' ? 'aura-2-estrella-es' : 'aura-2-vesta-en',
          audio: Buffer.from([calls.length, 0, 1, 0]),
        };
      },
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/voice/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-AI-Consent': 'teacher-ivan-ai-v2' },
        body: JSON.stringify({
          persona: 'emma',
          segments: [
            { text: 'Dijiste:', language: 'es' },
            { text: 'I am agree.', language: 'en' },
            { text: 'En inglés, agree ya es un verbo.', language: 'es' },
          ],
        }),
      });
      assert.strictEqual(res.status, 200);
      const data = (await res.json()) as {
        persona: string;
        segments: Array<{ language: string; model: string; audioBase64: string }>;
      };
      assert.strictEqual(data.persona, 'emma');
      assert.deepStrictEqual(
        calls.map((c) => c.language),
        ['es', 'en', 'es'],
      );
      assert.deepStrictEqual(
        data.segments.map((s) => s.model),
        ['aura-2-estrella-es', 'aura-2-vesta-en', 'aura-2-estrella-es'],
      );
    },
  );
});

test('POST /api/voice/speak handles explicit English feedback, budget cap (429), and provider failure (503)', async () => {
  await withVoiceServer(
    {
      hasApiKey: () => true,
      readBudget: async () => ({ month: '2026-12', estimatedUsd: 0.5, monthlyBudgetUsd: 25, chars: 0, seconds: 0 } as never),
      synthesizeSegment: async () => {
        throw new Error('Upstream 503');
      },
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/voice/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-AI-Consent': 'teacher-ivan-ai-v2' },
        body: JSON.stringify({
          persona: 'teacher-ivan',
          segments: [{ text: 'Nice effort today.', language: 'en' }],
        }),
      });
      assert.strictEqual(res.status, 503);
      const body = (await res.json()) as { code: string };
      assert.strictEqual(body.code, 'VOICE_UNAVAILABLE');
    },
  );

  await withVoiceServer(
    {
      hasApiKey: () => true,
      readBudget: async () => ({ month: '2026-12', estimatedUsd: 25, monthlyBudgetUsd: 25, chars: 0, seconds: 0 } as never),
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/voice/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-AI-Consent': 'teacher-ivan-ai-v2' },
        body: JSON.stringify({
          persona: 'teacher-ivan',
          segments: [{ text: 'Good work.', language: 'en' }],
        }),
      });
      assert.strictEqual(res.status, 429);
      const body = (await res.json()) as { code: string };
      assert.strictEqual(body.code, 'VOICE_BUDGET_REACHED');
    },
  );
});
