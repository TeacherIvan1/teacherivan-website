import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readVoiceBudget, reserveVoiceUsage, voiceCharge, VoiceBudgetExceeded, voiceMonth } from './voiceBudget.js';
import { splitVoiceSentences, buildValidContents, compactVoiceInstruction } from './deepgramVoiceService.js';

test('voice budget reserves batches serially and never crosses the local cap', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'ti-voice-budget-'));
  const settings = { VOICE_USAGE_PATH: process.env.VOICE_USAGE_PATH, VOICE_MONTHLY_BUDGET_USD: process.env.VOICE_MONTHLY_BUDGET_USD };
  t.after(() => {
    for (const [key, value] of Object.entries(settings)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(directory, { recursive: true, force: true });
  });
  process.env.VOICE_USAGE_PATH = join(directory, 'usage.json');
  process.env.VOICE_MONTHLY_BUDGET_USD = '0.003';
  assert.equal(voiceCharge(10, 0), 1284);
  assert.equal(voiceCharge(0, 50), 1500);
  const results = await Promise.allSettled([reserveVoiceUsage(10, 0), reserveVoiceUsage(0, 50), reserveVoiceUsage(0, 8)]);
  assert.deepEqual(results.map(({ status }) => status), ['fulfilled', 'fulfilled', 'rejected']);
  assert.ok(results[2].status === 'rejected' && results[2].reason instanceof VoiceBudgetExceeded);
  const usage = await readVoiceBudget();
  assert.equal(usage.sttSeconds, 10);
  assert.equal(usage.ttsCharacters, 50);
  assert.equal(usage.warning, true);
  assert.equal(JSON.parse(readFileSync(process.env.VOICE_USAGE_PATH, 'utf8'))[voiceMonth()].costMicros, 2784);
});

test('voice synthesis receives full sentences and preserves the unfinished tail', () => {
  assert.deepEqual(splitVoiceSentences('Say “I went.” What did you'), [['Say “I went.”'], 'What did you']);
  assert.deepEqual(splitVoiceSentences('Where did you go? Great! '), [['Where did you go?', 'Great!'], '']);
  assert.deepEqual(
    splitVoiceSentences('Nice job talking about your coding hobby, and what project are you building', true),
    [['Nice job talking about your coding hobby,'], 'and what project are you building']
  );
});

test('buildValidContents merges consecutive same-role turns and ensures alternating turns ending on user', () => {
  const normalized = buildValidContents([
    { role: 'model', parts: [{ text: 'Stray greeting' }] },
    { role: 'user', parts: [{ text: 'Hello' }] },
    { role: 'user', parts: [{ text: 'Can you hear me?' }] },
    { role: 'model', parts: [{ text: 'Yes, I hear you.' }] },
    { role: 'user', parts: [{ text: 'Great!' }] },
    { role: 'model', parts: [{ text: 'Dangling model reply' }] },
  ]);
  assert.deepEqual(normalized, [
    { role: 'user', parts: [{ text: 'Hello Can you hear me?' }] },
    { role: 'model', parts: [{ text: 'Yes, I hear you.' }] },
    { role: 'user', parts: [{ text: 'Great!' }] },
  ]);
});

test('compactVoiceInstruction collapses blank lines/whitespace and caps instruction length', () => {
  const verbose = 'Line 1   with   spaces\n\n\n   Line 2  \n' + 'x'.repeat(2000);
  const compact = compactVoiceInstruction(verbose, 120);
  assert.ok(compact.startsWith('Line 1 with spaces\nLine 2\n'));
  assert.ok(compact.length <= 120);
});
