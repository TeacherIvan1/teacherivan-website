import test, { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mintEphemeralToken } from '../services/geminiAuth.js';

describe('mintEphemeralToken — Gemini-only, server-enforced model', () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalLiveModel = process.env.GEMINI_LIVE_MODEL;

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalApiKey;
    }
    if (originalLiveModel === undefined) {
      delete process.env.GEMINI_LIVE_MODEL;
    } else {
      process.env.GEMINI_LIVE_MODEL = originalLiveModel;
    }
  });

  it('fails clearly with no fallback provider when GEMINI_API_KEY is missing or placeholder', async () => {
    delete process.env.GEMINI_API_KEY;
    await assert.rejects(() => mintEphemeralToken(), /GEMINI_API_KEY is not configured/);

    process.env.GEMINI_API_KEY = 'your_gemini_api_key_here';
    await assert.rejects(() => mintEphemeralToken(), /GEMINI_API_KEY is not configured/);
  });

  it('takes no client model override argument', () => {
    assert.strictEqual(mintEphemeralToken.length, 0);
  });
});
