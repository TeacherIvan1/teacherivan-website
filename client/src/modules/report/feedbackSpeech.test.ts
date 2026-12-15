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

test('PersonaVoicePlayer.speakSegments preserves order, handles interruption, and preserves text on provider failure', async () => {
  const sink = createFakeAudioSink();
  let requestIndex = 0;
  const player = new PersonaVoicePlayer({
    audioPlayer: sink,
    requestConsent: async () => true,
    fetchImpl: async (_url, init) => {
      requestIndex++;
      const parsed = JSON.parse(String(init.body || '{}')) as { persona: string; segments: Array<{ language: string }> };
      assert.strictEqual(parsed.persona, 'emma');
      return new Response(
        JSON.stringify({
          persona: 'emma',
          segments: parsed.segments.map((seg, i) => ({
            language: seg.language,
            model: seg.language === 'es' ? 'aura-2-estrella-es' : 'aura-2-vesta-en',
            audioBase64: `chunk-${requestIndex}-${i}-${seg.language}`,
          })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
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
  assert.deepStrictEqual(
    sink.playedChunks.map((c) => c.base64),
    ['chunk-1-0-es', 'chunk-1-1-en', 'chunk-1-2-es'],
  );

  // Explicit interruption/stop increments interrupt counter and clears state cleanly
  player.stop();
  assert.ok(sink.interruptedCount >= 2);
  assert.strictEqual(player.getState().status, 'idle');

  // Provider 503 failure returns false safely without throwing and signals callback
  let unavailableTriggered = false;
  const failingPlayer = new PersonaVoicePlayer({
    audioPlayer: sink,
    requestConsent: async () => true,
    fetchImpl: async () => new Response(JSON.stringify({ code: 'VOICE_UNAVAILABLE' }), { status: 503 }),
  });
  const failResult = await failingPlayer.speakSegments(
    [{ text: 'Buen intento.', language: 'es' }],
    'teacher-ivan',
    { onAudioUnavailable: () => { unavailableTriggered = true; } },
  );
  assert.strictEqual(failResult, false);
  assert.strictEqual(unavailableTriggered, true);
  assert.strictEqual(failingPlayer.getState().status, 'error');
});

test('PersonaVoicePlayer.speakSegments aborts superseded flight cleanly when interrupted by a second click', async () => {
  const sink = createFakeAudioSink();
  let abortCount = 0;
  let callNum = 0;
  const player = new PersonaVoicePlayer({
    audioPlayer: sink,
    requestConsent: async () => true,
    fetchImpl: (_url, init) => {
      callNum++;
      const current = callNum;
      return new Promise<Response>((resolve, reject) => {
        if (current === 1) {
          init.signal?.addEventListener('abort', () => {
            abortCount++;
            reject(new Error('Aborted'));
          });
          return;
        }
        resolve(
          new Response(
            JSON.stringify({
              persona: 'teacher-ivan',
              segments: [{ language: 'en', model: 'aura-2-aries-en', audioBase64: 'second-click-audio' }],
            }),
            { status: 200 },
          ),
        );
      });
    },
  });

  const firstPromise = player.speakSegments([{ text: 'First clip', language: 'en' }], 'teacher-ivan');
  await new Promise((r) => setTimeout(r, 10));
  const secondPromise = player.speakSegments([{ text: 'Second clip', language: 'en' }], 'teacher-ivan');

  const [firstOk, secondOk] = await Promise.all([firstPromise, secondPromise]);
  assert.strictEqual(firstOk, false);
  assert.strictEqual(secondOk, true);
  assert.strictEqual(abortCount, 1);
  assert.deepStrictEqual(sink.playedChunks.map((c) => c.base64), ['second-click-audio']);
});

test('PersonaVoicePlayer resolves verified character voices and preserves single-engine bilingual order without silent replay', async () => {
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

  // Never fall back to a second engine mid-response when Deepgram returns 503
  let speakFetchCalls = 0;
  let unavailableCount = 0;
  const sink = createFakeAudioSink();
  const isolated = new PersonaVoicePlayer({
    audioPlayer: sink,
    requestConsent: async () => true,
    fetchImpl: async () => {
      speakFetchCalls++;
      return new Response(JSON.stringify({ code: 'VOICE_UNAVAILABLE' }), { status: 503 });
    },
  });
  const ok = await isolated.speakSegments(
    [{ text: 'Buen intento.', language: 'es' }],
    'emma',
    { onAudioUnavailable: () => { unavailableCount++; } },
  );
  assert.strictEqual(ok, false);
  assert.strictEqual(speakFetchCalls, 1);
  assert.strictEqual(unavailableCount, 1);
  assert.strictEqual(sink.playedChunks.length, 0);
});
