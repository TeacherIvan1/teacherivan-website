import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  DEFAULT_STT_ENDPOINTING_MS,
  DEFAULT_UTTERANCE_END_MS,
  INCOMPLETE_CLAUSE_GRACE_MS,
  VoiceTurnAccumulator,
  isFillerOrNoiseOnly,
  looksLikeIncompleteClause,
} from './voiceTurnEndpoint.js';

describe('VoiceTurnEndpoint - Turn Detection & Pause Tolerance', () => {
  it('defaults STT endpointing and utterance end >= 1500ms', () => {
    assert.ok(DEFAULT_STT_ENDPOINTING_MS >= 1500);
    assert.ok(DEFAULT_UTTERANCE_END_MS >= 1500);
    assert.ok(INCOMPLETE_CLAUSE_GRACE_MS >= 500);
  });

  it('buffers a 1-second mid-sentence pause ("Last weekend I ... went to the market") into one reply', async () => {
    let nowMs = 1_000;
    const committed: Array<{ text: string; sttFinalMs: number }> = [];
    const scheduled: Array<{ id: number; fn: () => void; at: number }> = [];
    let nextTimerId = 1;

    const acc = new VoiceTurnAccumulator({
      incompleteGraceMs: 650,
      now: () => nowMs,
      setTimer: (fn, ms) => {
        const id = nextTimerId++;
        scheduled.push({ id, fn, at: nowMs + ms });
        return id as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimer: (id) => {
        const idx = scheduled.findIndex((t) => t.id === (id as unknown as number));
        if (idx !== -1) scheduled.splice(idx, 1);
      },
      onCommit: (text, sttFinalMs) => {
        committed.push({ text, sttFinalMs });
      },
    });

    acc.onSpeechStarted();
    acc.onTranscriptResult({
      text: 'Last weekend I',
      isFinal: true,
      speechFinal: true,
    });

    // Incomplete clause ("... I") must NOT fire immediately
    assert.strictEqual(committed.length, 0);
    assert.strictEqual(looksLikeIncompleteClause('Last weekend I'), true);

    // Learner resumes speaking after 1 second (before/without premature reply)
    nowMs += 1_000;
    acc.onSpeechStarted();
    assert.strictEqual(scheduled.length, 0);

    acc.onTranscriptResult({
      text: 'went to the market.',
      isFinal: true,
      speechFinal: true,
    });

    assert.strictEqual(committed.length, 1);
    assert.strictEqual(committed[0].text, 'Last weekend I went to the market.');
    assert.strictEqual(committed[0].sttFinalMs, 1_000);
    acc.dispose();
  });

  it('commits immediately on a clear completed utterance', () => {
    const committed: string[] = [];
    const acc = new VoiceTurnAccumulator({
      onCommit: (text) => committed.push(text),
    });

    acc.onSpeechStarted();
    acc.onTranscriptResult({
      text: 'I live in Sucre and work remotely.',
      isFinal: true,
      speechFinal: true,
    });

    assert.deepStrictEqual(committed, ['I live in Sucre and work remotely.']);
    acc.dispose();
  });

  it('ignores background noise and isolated hesitation fillers until real speech arrives', () => {
    const committed: string[] = [];
    const acc = new VoiceTurnAccumulator({
      incompleteGraceMs: 0,
      onCommit: (text) => committed.push(text),
    });

    assert.strictEqual(isFillerOrNoiseOnly('um...'), true);
    assert.strictEqual(isFillerOrNoiseOnly('[noise] hmm'), true);
    assert.strictEqual(isFillerOrNoiseOnly('I agree.'), false);

    acc.onTranscriptResult({ text: '[noise]', isFinal: true, speechFinal: true });
    acc.onTranscriptResult({ text: 'um', isFinal: true, speechFinal: true });
    acc.onUtteranceEnd();
    assert.strictEqual(committed.length, 0);

    acc.onTranscriptResult({ text: 'I work at a school.', isFinal: true, speechFinal: true });
    assert.strictEqual(committed.length, 1);
    assert.ok(committed[0].includes('I work at a school.'));
    acc.dispose();
  });

  it('triggers interruption immediately when learner speaks >= 2 real words while tutor is playing', () => {
    let interrupted = 0;
    const committed: string[] = [];
    const acc = new VoiceTurnAccumulator({
      onInterrupt: () => interrupted++,
      onCommit: (text) => committed.push(text),
    });

    // Filler noise should NOT interrupt the tutor
    acc.onTranscriptResult({
      text: 'uh',
      isFinal: false,
      isTutorPlaying: true,
    });
    assert.strictEqual(interrupted, 0);

    // Clear 2+ word barge-in DOES interrupt immediately and captures the learner's reply
    acc.onTranscriptResult({
      text: 'Actually wait a second.',
      isFinal: true,
      speechFinal: true,
      isTutorPlaying: true,
    });
    assert.strictEqual(interrupted, 1);
    assert.deepStrictEqual(committed, ['Actually wait a second.']);
    acc.dispose();
  });
});
