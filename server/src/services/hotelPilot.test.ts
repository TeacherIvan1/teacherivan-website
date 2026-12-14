import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPracticeFocus,
  calculateSessionStats,
  detectPoliteRequestUpgrade,
  evaluateDiagnosticRetry,
  generateLocalFallbackReport,
  isAlreadyPoliteGrammaticalRequest,
  separatePoliteUpgradesFromErrors,
} from './reportService.js';
import { getDeterministicOralEvaluation } from './curriculumGenerator.js';
import { VoiceTurnAccumulator } from './voiceTurnEndpoint.js';

const HOTEL_SCENARIO = {
  title: 'Hotel Check-In & Room Request',
  category: 'Travel & Hospitality (A2-B1)',
  description: 'Check into a hotel, confirm your reservation details, and make one simple room request.',
  targetVocabulary: ['Reservation', 'Under the name', 'Two nights', 'Extra towel', 'Front desk'],
  targetGrammar: ['Polite requests (Could I have...?, Would it be possible to...?)'],
};

describe('Hotel Check-In Pilot — Hesitant Beginner, Clarification, and Error-Free Flows', () => {
  it('hesitant beginner: waits through a 1-second pause and presents "Could I have an extra towel, please?" as a polite option, not an error', async () => {
    // 1. Hesitant mid-sentence pause ("Yes, I have a... [1000ms] ...reservation for two nights.")
    const committed: string[] = [];
    const acc = new VoiceTurnAccumulator({
      incompleteGraceMs: 650,
      onCommit: (text) => committed.push(text),
    });

    acc.onTranscriptResult({ text: 'Yes, I have a', isFinal: true, speechFinal: true });
    await new Promise((r) => setTimeout(r, 250));
    assert.strictEqual(committed.length, 0, 'Must not cut off learner mid-sentence after "I have a"');

    acc.onTranscriptResult({ text: 'reservation for two nights.', isFinal: true, speechFinal: true });
    assert.deepStrictEqual(committed, ['Yes, I have a reservation for two nights.']);

    // 2. Second turn makes a grammatical direct request
    const turns = [
      { role: 'assistant' as const, content: 'Hi! Welcome to the hotel. Do you have a reservation?' },
      { role: 'user' as const, content: committed[0] },
      { role: 'assistant' as const, content: 'Of course. What name is it under?' },
      { role: 'user' as const, content: "It's under García. Can you give me one more towel?" },
      { role: 'assistant' as const, content: "Of course. I'll send one up to your room." },
    ];
    const stats = calculateSessionStats(turns, 55);
    const report = generateLocalFallbackReport(
      {
        turns,
        level: 'beginner',
        correctionMode: 'conversation',
        scenario: HOTEL_SCENARIO,
        durationSeconds: 55,
        feedbackLanguage: 'es',
        isDiagnostic: false,
      },
      stats,
    );

    assert.strictEqual(report.feedbackLanguage, 'es');
    assert.deepStrictEqual(report.topErrors, [], 'Grammatical request must not appear as an error');
    assert.ok(
      report.strengths[0].toLowerCase().includes('reserva') ||
        report.strengths[0].toLowerCase().includes('solicitud'),
      'Must name what the learner communicated successfully first',
    );
    assert.strictEqual(report.practiceFocus.mode, 'polite_upgrade');
    assert.strictEqual(report.practiceFocus.originalEn, 'Can you give me one more towel?');
    assert.strictEqual(report.practiceFocus.correctedEn, 'Could I have an extra towel, please?');
    assert.ok(
      report.practiceFocus.explanation.includes('cortés') &&
        report.practiceFocus.explanation.includes('correcto'),
      'Spanish explanation must state it was clear/correct and frame upgrade as polite option',
    );
    assert.ok(
      report.practiceFocus.followUpQuestionEn.toLowerCase().includes('could i have'),
      'Retry question must ask in English for the same skill',
    );

    // 3. Single-use retry evaluates polite upgrade cleanly in Spanish without calling direct phrasing a mistake
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const retryOk = await evaluateDiagnosticRetry({
        targetPhraseEn: report.practiceFocus.targetPhraseEn,
        originalEn: report.practiceFocus.originalEn,
        correctedEn: report.practiceFocus.correctedEn,
        followUpQuestionEn: report.practiceFocus.followUpQuestionEn,
        learnerAnswerEn: 'Could I have an extra pillow, please?',
        feedbackLanguage: 'es',
      });
      assert.strictEqual(retryOk.appliedTarget, true);
      assert.strictEqual(retryOk.feedbackLanguage, 'es');

      const retryStillDirect = await evaluateDiagnosticRetry({
        targetPhraseEn: report.practiceFocus.targetPhraseEn,
        originalEn: report.practiceFocus.originalEn,
        correctedEn: report.practiceFocus.correctedEn,
        followUpQuestionEn: report.practiceFocus.followUpQuestionEn,
        learnerAnswerEn: 'Can you give me one more towel?',
        feedbackLanguage: 'es',
      });
      assert.ok(retryStillDirect.feedback.includes('se entiende bien'));
      assert.ok(retryStillDirect.feedback.includes('Could I have an extra towel, please?'));
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('clarification / hesitant fragments: buffers hesitation fillers and never invents mistakes on short transcripts', () => {
    const committed: string[] = [];
    const acc = new VoiceTurnAccumulator({
      incompleteGraceMs: 650,
      onCommit: (text) => committed.push(text),
    });

    acc.onTranscriptResult({ text: 'uh...', isFinal: true, speechFinal: true });
    assert.deepStrictEqual(committed, [], 'Filler-only utterance must not prematurely trigger a reply');

    acc.onTranscriptResult({ text: 'Reservation under Silva.', isFinal: true, speechFinal: true });
    assert.deepStrictEqual(committed, ['uh... Reservation under Silva.']);

    const turns = [
      { role: 'assistant' as const, content: 'Hi! Welcome to the hotel. Do you have a reservation?' },
      { role: 'user' as const, content: 'Under Silva.' },
      { role: 'assistant' as const, content: 'Got it, under Silva. How many nights are you staying?' },
      { role: 'user' as const, content: 'Two nights.' },
    ];
    const stats = calculateSessionStats(turns, 35);
    const report = generateLocalFallbackReport(
      {
        turns,
        level: 'beginner',
        correctionMode: 'conversation',
        scenario: HOTEL_SCENARIO,
        durationSeconds: 35,
        feedbackLanguage: 'es',
        isDiagnostic: false,
      },
      stats,
    );

    assert.strictEqual(report.transcriptConfidence, 'uncertain');
    assert.deepStrictEqual(report.topErrors, [], 'Must never invent mistakes when transcript is brief/uncertain');
    assert.strictEqual(report.practiceFocus.mode, 'practice_phrase');
  });

  it('error-free learner: finishes with clean polite English, zero invented mistakes, and a relevant hotel retry prompt', () => {
    const turns = [
      { role: 'assistant' as const, content: 'Hi! Welcome to the hotel. Do you have a reservation?' },
      { role: 'user' as const, content: 'Yes, I have a reservation under Morales for two nights.' },
      { role: 'assistant' as const, content: "Welcome, Morales! Here is your key card. Do you need anything else for your room?" },
      { role: 'user' as const, content: 'Yes, please. Could I have an extra towel, please?' },
    ];
    const stats = calculateSessionStats(turns, 45);
    const report = generateLocalFallbackReport(
      {
        turns,
        level: 'intermediate',
        correctionMode: 'coaching',
        scenario: HOTEL_SCENARIO,
        durationSeconds: 45,
        feedbackLanguage: 'es',
        isDiagnostic: false,
      },
      stats,
    );

    assert.strictEqual(report.transcriptConfidence, 'high');
    assert.deepStrictEqual(report.topErrors, [], 'Error-free learner must receive empty topErrors');
    assert.strictEqual(
      report.practiceFocus.mode,
      'practice_phrase',
      'Already-polite request must not be flagged as needing a polite upgrade',
    );
    assert.ok(
      report.practiceFocus.followUpQuestionEn.toLowerCase().includes('could i have'),
      'Error-free hotel check-in offers a fresh follow-up practice question',
    );
  });

  it('demotes model-flagged polite direct requests out of topErrors while preserving real grammar errors', () => {
    const userTurns = [
      { role: 'user' as const, content: "It's under García. Can you give me one more towel?" },
      { role: 'user' as const, content: 'I am agree with the checkout time.' },
    ];
    const { realErrors, politeUpgrade } = separatePoliteUpgradesFromErrors(
      [
        {
          original: 'Can you give me one more towel?',
          corrected: 'Could I have an extra towel, please?',
          explanation: 'More polite wording.',
        },
        {
          original: 'I am agree with the checkout time.',
          corrected: 'I agree with the checkout time.',
          explanation: 'No am before agree.',
        },
      ],
      userTurns,
      'es',
      HOTEL_SCENARIO.title,
    );

    assert.strictEqual(realErrors.length, 1);
    assert.strictEqual(realErrors[0].original, 'I am agree with the checkout time.');
    assert.ok(politeUpgrade);
    assert.strictEqual(politeUpgrade.originalEn, 'Can you give me one more towel?');
    assert.strictEqual(politeUpgrade.improvedEn, 'Could I have an extra towel, please?');

    const focusWithNoRealErrors = buildPracticeFocus({
      transcriptConfidence: 'high',
      groundedErrors: [],
      feedbackLanguage: 'es',
      scenarioTitle: HOTEL_SCENARIO.title,
      cefrLevel: 'A2',
      userTurns: [{ role: 'user', content: 'Can you give me one more towel? Under García for two nights.' }],
    });
    assert.strictEqual(focusWithNoRealErrors.mode, 'polite_upgrade');
    assert.ok(detectPoliteRequestUpgrade([{ role: 'user', content: 'Can you give me one more towel?' }], 'en', 'Hotel'));
  });

  it('treats "Yes, please, but could you bring it after eight?" as correct without false errors and explains "I am agree" concisely in Spanish', () => {
    assert.strictEqual(
      isAlreadyPoliteGrammaticalRequest('Yes, please, but could you bring it after eight?'),
      true,
    );
    const hotelTurns = [
      { role: 'assistant' as const, content: 'Of course. Would you like an extra towel?' },
      { role: 'user' as const, content: 'Yes, please, but could you bring it after eight?' },
      { role: 'assistant' as const, content: 'Sure, we will send one up after eight tonight.' },
      { role: 'user' as const, content: 'Thank you, that works for my room schedule.' },
    ];
    const stats = calculateSessionStats(hotelTurns, 40);
    const report = generateLocalFallbackReport(
      {
        turns: hotelTurns,
        level: 'beginner',
        correctionMode: 'coaching',
        scenario: HOTEL_SCENARIO,
        durationSeconds: 40,
        feedbackLanguage: 'es',
        isDiagnostic: false,
      },
      stats,
    );
    assert.deepStrictEqual(report.topErrors, []);
    assert.strictEqual(report.practiceFocus.mode, 'practice_phrase');

    const { realErrors, politeUpgrade } = separatePoliteUpgradesFromErrors(
      [
        {
          original: 'Yes, please, but could you bring it after eight?',
          corrected: 'Could I have it delivered after eight, please?',
          explanation: 'Alternative wording',
        },
      ],
      hotelTurns,
      'es',
      HOTEL_SCENARIO.title,
    );
    assert.deepStrictEqual(realErrors, []);
    assert.strictEqual(politeUpgrade, undefined);

    const oralClean = getDeterministicOralEvaluation({
      transcript: 'Yes, please, but could you bring it after eight?',
      lessonTitle: 'Hotel Check-In',
      prompt: 'Ask for an extra towel after eight',
      cefrLevel: 'A2',
      targetVocabulary: ['under the name of', 'an extra towel'],
      modelAnswer: 'Could you bring an extra towel after eight, please?',
      lang: 'es',
    });
    assert.deepStrictEqual(oralClean.naturalUpgrades, []);

    const oralAgree = getDeterministicOralEvaluation({
      transcript: 'Yes, I am agree with that idea for Saturday.',
      lessonTitle: 'Weekend Small Talk',
      prompt: 'Reply naturally',
      cefrLevel: 'A2',
      targetVocabulary: ['sounds like a plan'],
      lang: 'es',
    });
    assert.strictEqual(oralAgree.naturalUpgrades.length, 1);
    assert.strictEqual(oralAgree.naturalUpgrades[0].kind, 'error');
    assert.strictEqual(oralAgree.naturalUpgrades[0].improved, 'I agree');
    assert.ok(oralAgree.naturalUpgrades[0].explanation.includes('"agree" ya es un verbo'));
  });
});
