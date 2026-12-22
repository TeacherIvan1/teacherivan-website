import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFeedbackSpeechSegments,
  buildRetryFeedbackSpeechSegments,
  resolveExplicitFeedbackLanguage,
} from './feedbackSpeech';
import {
  formatSegmentsForBilingualNarrator,
  getPersonaVoiceName,
  PERSONA_VOICE_CONFIG,
  PersonaVoicePlayer,
  type PersonaVoiceAudioSink,
} from '../audio/personaVoicePlayer';
import type { SessionReport } from './types';

function makeSampleReport(overrides: Partial<SessionReport> = {}): SessionReport {
  return {
    id: 'rep-1',
    createdAt: '2026-12-11T12:00:00.000Z',
    scenarioTitle: 'Everyday Confidence',
    scenarioCategory: 'Daily',
    level: 'A2',
    correctionMode: 'gentle',
    feedbackLanguage: 'es',
    levelExplanation: 'Nivel MCER estimado: A2. Es una muestra corta para orientar tu práctica.',
    summary: 'Respondiste con claridad al contar tu rutina.',
    strengths: ['Usaste vocabulario cotidiano claro.'],
    topErrors: [
      {
        original: 'I am agree.',
        corrected: 'I agree.',
        explanation: 'En inglés, "agree" ya es un verbo, así que no necesitas "am".',
      },
    ],
    practiceFocus: {
      mode: 'correction',
      originalEn: 'I am agree.',
      correctedEn: 'I agree.',
      targetPhraseEn: 'I agree.',
      explanation: 'En inglés, "agree" ya es un verbo, así que no necesitas "am".',
      followUpQuestionEn: 'Do you agree that mornings are calmer?',
      modelAnswerEn: 'Yes, I agree that mornings are calmer.',
    },
    vocabularyUsed: ['weekend', 'market'],
    nextExercise: 'Practica responder sobre tu fin de semana con verbos directos.',
    stats: {
      durationSeconds: 90,
      durationFormatted: '1:30',
      learnerTurns: 4,
      learnerWords: 48,
      estimatedWpm: 96,
    },
    pronunciationNote: 'Buena entonación.',
    ...overrides,
  };
}

function createFakeAudioSink(): PersonaVoiceAudioSink & {
  playedChunks: Array<{ base64: string; turnId?: number }>;
  interruptedCount: number;
} {
  const sink: PersonaVoiceAudioSink & {
    playedChunks: Array<{ base64: string; turnId?: number }>;
    interruptedCount: number;
  } = {
    playedChunks: [],
    interruptedCount: 0,
    initialize: () => {},
    resume: async () => {},
    playChunk: async (base64, turnId) => {
      sink.playedChunks.push({ base64, turnId });
    },
    playFloat32Buffer: async () => true,
    interrupt: () => {
      sink.interruptedCount++;
    },
    stop: () => {
      sink.interruptedCount++;
    },
  };
  return sink;
}

test('buildFeedbackSpeechSegments separates Spanish explanations and English examples in exact playback order', () => {
  const esSegments = buildFeedbackSpeechSegments(makeSampleReport({ feedbackLanguage: 'es' }));
  assert.deepStrictEqual(
    esSegments.map((s) => s.language),
    ['es', 'en', 'es', 'en', 'es'],
  );
  assert.ok(esSegments[0].text.includes('Respondiste con claridad'));
  assert.strictEqual(esSegments[1].text, 'I am agree.');
  assert.strictEqual(esSegments[2].text, 'Mejor:');
  assert.strictEqual(esSegments[3].text, 'I agree.');
  assert.ok(esSegments[4].text.includes('"agree" ya es un verbo'));

  // Explicit English feedback preference honors English without inferring from Spanish/English content
  assert.strictEqual(resolveExplicitFeedbackLanguage('es', 'en'), 'en');
  const enSegments = buildFeedbackSpeechSegments(makeSampleReport({ feedbackLanguage: 'en' }), 'en');
  assert.ok(enSegments.every((s) => s.language === 'en'));

  const politeReport = makeSampleReport({
    feedbackLanguage: 'es',
    topErrors: [],
    practiceFocus: {
      mode: 'polite_upgrade',
      originalEn: 'Can you give me one more towel?',
      correctedEn: 'Could I have an extra towel, please?',
      targetPhraseEn: 'Could I have an extra towel, please?',
      explanation: '"Can you give me one more towel?" es claro y correcto. Como opción más cortés, usa "Could I have an extra towel, please?".',
      followUpQuestionEn: 'Ask politely for an extra pillow using "Could I have..., please?"',
      modelAnswerEn: 'Could I have an extra towel, please?',
    },
  });
  const politeSegments = buildFeedbackSpeechSegments(politeReport);
  assert.deepStrictEqual(
    politeSegments.map((s) => s.language),
    ['es', 'en', 'es', 'en', 'es'],
  );
  assert.strictEqual(politeSegments[1].text, 'Can you give me one more towel?');
  assert.strictEqual(politeSegments[3].text, 'Could I have an extra towel, please?');

  const retrySegments = buildRetryFeedbackSpeechSegments({
    appliedTarget: true,
    feedback: 'Buen intento. Ahora sonó natural.',
    modelAnswerEn: 'Yes, I agree with you.',
    feedbackLanguage: 'es',
    generatedBy: 'gemini',
  });
  assert.deepStrictEqual(
    retrySegments.map((s) => ({ language: s.language, hasModel: s.text.includes('Yes, I agree') })),
    [
      { language: 'es', hasModel: false },
      { language: 'en', hasModel: true },
    ],
  );
});

interface FakeSocketHandle {
  sent: string[];
  onmessage: ((ev: { data: unknown }) => void) | null;
}

function createMockLiveSocketFactory(options: {
  onTurn?: (socket: FakeSocketHandle, promptText: string) => void;
  failOnOpen?: boolean;
}) {
  const created: FakeSocketHandle[] = [];
  class MockLiveSocket implements FakeSocketHandle {
    public readyState = 0;
    public binaryType = 'arraybuffer';
    public sent: string[] = [];
    public onopen: (() => void) | null = null;
    public onmessage: ((ev: { data: unknown }) => void) | null = null;
    public onerror: (() => void) | null = null;
    public onclose: (() => void) | null = null;
    constructor(public readonly url: string) {
      created.push(this);
      setTimeout(() => {
        if (options.failOnOpen) {
          this.readyState = 3;
          this.onerror?.();
          this.onclose?.();
          return;
        }
        this.readyState = 1;
        this.onopen?.();
      }, 2);
    }
    send(raw: string) {
      this.sent.push(raw);
      const parsed = JSON.parse(raw) as {
        setup?: unknown;
        clientContent?: { turns?: Array<{ parts?: Array<{ text?: string }> }> };
      };
      if (parsed.setup) {
        setTimeout(() => {
          this.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
        }, 2);
      } else if (parsed.clientContent) {
        const text = parsed.clientContent.turns?.[0]?.parts?.[0]?.text ?? '';
        options.onTurn?.(this, text);
      }
    }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
  }
  return {
    created,
    createWebSocket: (url: string) => new MockLiveSocket(url) as unknown as WebSocket,
  };
}

function makeTestToken() {
  return {
    token: 'auth_tokens/test-lesson-voice',
    expireTime: '2026-12-22T20:00:00.000Z',
    newSessionExpireTime: '2026-12-22T19:32:00.000Z',
    model: 'gemini-live-1',
    provider: 'gemini-live' as const,
    mintedAt: '2026-12-22T19:30:00.000Z',
  };
}

test('PersonaVoicePlayer.speakSegments uses Gemini Live 1 with thinkingLevel MINIMAL, preserves order, and handles interruption', async () => {
  const sink = createFakeAudioSink();
  let capturedPrompt = '';
  const mockWs = createMockLiveSocketFactory({
    onTurn: (socket, promptText) => {
      capturedPrompt = promptText;
      setTimeout(() => {
        socket.onmessage?.({
          data: JSON.stringify({
            serverContent: {
              modelTurn: { parts: [{ inlineData: { data: 'AAABAA==' } }] },
              turnComplete: true,
            },
          }),
        });
      }, 2);
    },
  });

  const player = new PersonaVoicePlayer({
    audioPlayer: sink,
    requestConsent: async () => true,
    requestToken: async () => makeTestToken(),
    createWebSocket: mockWs.createWebSocket,
  });

  const ok = await player.speakSegments(
    [
      { text: 'Dijiste:', language: 'es' },
      { text: 'I am agree.', language: 'en' },
      { text: 'Mejor usa I agree.', language: 'es' },
    ],
    'emma',
  );
  assert.strictEqual(ok, true);
  assert.ok(capturedPrompt.includes('Dijiste: "I am agree." Mejor usa I agree.'));
  assert.strictEqual(sink.playedChunks.length, 1);

  const setupFrame = JSON.parse(mockWs.created[0].sent[0]) as {
    setup: {
      model: string;
      generationConfig: {
        thinkingConfig?: { thinkingLevel?: string; thinkingBudget?: number };
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } };
      };
    };
  };
  assert.strictEqual(setupFrame.setup.model, 'models/gemini-live-1');
  assert.strictEqual(setupFrame.setup.generationConfig.thinkingConfig?.thinkingLevel, 'MINIMAL');
  assert.strictEqual(setupFrame.setup.generationConfig.thinkingConfig?.thinkingBudget, undefined);
  assert.strictEqual(setupFrame.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Sulafat');

  // Explicit interruption/stop increments interrupt counter and clears state cleanly
  player.stop();
  assert.ok(sink.interruptedCount >= 2);
  assert.strictEqual(player.getState().status, 'idle');
  player.disconnect();
});

test('PersonaVoicePlayer.speakSegments cancels superseded flight cleanly when interrupted by a second click', async () => {
  const sink = createFakeAudioSink();
  let turnNum = 0;
  const mockWs = createMockLiveSocketFactory({
    onTurn: (socket, promptText) => {
      turnNum++;
      if (turnNum === 1) {
        // Leave first turn hanging so second click supersedes it
        return;
      }
      setTimeout(() => {
        socket.onmessage?.({
          data: JSON.stringify({
            serverContent: {
              modelTurn: {
                parts: [{ inlineData: { data: promptText.includes('Second clip') ? 'AAACAA==' : 'AAAA' } }],
              },
              turnComplete: true,
            },
          }),
        });
      }, 2);
    },
  });

  const player = new PersonaVoicePlayer({
    audioPlayer: sink,
    requestConsent: async () => true,
    requestToken: async () => makeTestToken(),
    createWebSocket: mockWs.createWebSocket,
  });

  const firstPromise = player.speakSegments([{ text: 'First clip', language: 'en' }], 'teacher-ivan');
  await new Promise((r) => setTimeout(r, 15));
  const secondPromise = player.speakSegments([{ text: 'Second clip', language: 'en' }], 'teacher-ivan');

  const [firstOk, secondOk] = await Promise.all([firstPromise, secondPromise]);
  assert.strictEqual(firstOk, false);
  assert.strictEqual(secondOk, true);
  assert.deepStrictEqual(sink.playedChunks.map((c) => c.base64), ['AAACAA==']);
  player.disconnect();
});

test('PersonaVoicePlayer resolves verified character voices and surfaces recoverable error with no fallback provider', async () => {
  assert.strictEqual(PERSONA_VOICE_CONFIG['teacher-ivan'].voiceName, 'Achird');
  assert.strictEqual(PERSONA_VOICE_CONFIG.emma.voiceName, 'Sulafat');
  assert.strictEqual(getPersonaVoiceName('teacher-ivan'), 'Achird');
  assert.strictEqual(getPersonaVoiceName('emma'), 'Sulafat');

  const combined = formatSegmentsForBilingualNarrator([
    { text: 'Dijiste:', language: 'es' },
    { text: 'I am agree.', language: 'en' },
    { text: 'Mejor:', language: 'es' },
    { text: 'I agree.', language: 'en' },
    { text: 'En inglés, agree ya es un verbo.', language: 'es' },
  ]);
  assert.strictEqual(
    combined,
    'Dijiste: "I am agree." Mejor: "I agree." En inglés, agree ya es un verbo.',
  );

  let unavailableCount = 0;
  let tokenAttempts = 0;
  const sink = createFakeAudioSink();
  const failingPlayer = new PersonaVoicePlayer({
    audioPlayer: sink,
    requestConsent: async () => true,
    requestToken: async () => {
      tokenAttempts++;
      throw new Error('Gemini unavailable');
    },
  });
  const ok = await failingPlayer.speakSegments(
    [{ text: 'Buen intento.', language: 'es' }],
    'emma',
    { onAudioUnavailable: () => { unavailableCount++; } },
  );
  assert.strictEqual(ok, false);
  assert.ok(tokenAttempts >= 1);
  assert.strictEqual(unavailableCount, 1);
  assert.strictEqual(sink.playedChunks.length, 0);
  assert.strictEqual(failingPlayer.getState().status, 'error');
  failingPlayer.disconnect();
});
