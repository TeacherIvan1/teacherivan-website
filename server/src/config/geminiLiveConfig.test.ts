import test, { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_GEMINI_LIVE_MODEL,
  GEMINI_LIVE_PROVIDER,
  GEMINI_LIVE_VOICES,
  getGeminiLiveModel,
  resetGeminiLiveConfigWarning,
} from './geminiLiveConfig.js';

describe('geminiLiveConfig — centralized voice model & voices', () => {
  const originalModel = process.env.GEMINI_LIVE_MODEL;

  afterEach(() => {
    if (originalModel === undefined) {
      delete process.env.GEMINI_LIVE_MODEL;
    } else {
      process.env.GEMINI_LIVE_MODEL = originalModel;
    }
    resetGeminiLiveConfigWarning();
  });

  it('defaults exclusively to gemini-live-1 and preserves Achird / Sulafat voices', () => {
    delete process.env.GEMINI_LIVE_MODEL;
    assert.strictEqual(ACTIVE_GEMINI_LIVE_MODEL, 'gemini-live-1');
    assert.strictEqual(GEMINI_LIVE_PROVIDER, 'gemini-live');
    assert.strictEqual(getGeminiLiveModel(), 'gemini-live-1');
    assert.deepStrictEqual(GEMINI_LIVE_VOICES, {
      'teacher-ivan': 'Achird',
      emma: 'Sulafat',
    });
  });

  it('ignores deprecated gemini-2.5* overrides so stale env vars cannot downgrade voice', () => {
    resetGeminiLiveConfigWarning();
    process.env.GEMINI_LIVE_MODEL = 'gemini-2.5-flash-native-audio-latest';
    assert.strictEqual(getGeminiLiveModel(), 'gemini-live-1');

    resetGeminiLiveConfigWarning();
    process.env.GEMINI_LIVE_MODEL = 'models/gemini-2.5-flash';
    assert.strictEqual(getGeminiLiveModel(), 'gemini-live-1');
  });

  it('allows explicit gemini-live-* overrides and strips leading models/ prefix', () => {
    process.env.GEMINI_LIVE_MODEL = 'models/gemini-live-1';
    assert.strictEqual(getGeminiLiveModel(), 'gemini-live-1');
  });
});
