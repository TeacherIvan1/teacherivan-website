import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  calculateLocalCEFRScores,
  matchRecommendedPlan,
  calculateSessionStats,
  isSessionTooShort,
  generateLocalFallbackReport,
  assessTranscriptReliability,
  filterGroundedErrors,
  evaluateDiagnosticRetry,
  TurnData,
} from './reportService.js';

describe('ReportService - CEFR Scoring and Competencies', () => {
  it('calculates CEFR score and 4 competency sub-scores within 0-100 bounds', () => {
    const stats = {
      durationSeconds: 120,
      durationFormatted: '2m 0s',
      learnerTurns: 4,
      learnerWords: 140,
      estimatedWpm: 70,
    };

    const result = calculateLocalCEFRScores(stats, 1, 2);

    assert.ok(result.overallScore >= 0 && result.overallScore <= 100);
    assert.ok(['A1', 'A2', 'B1', 'B2', 'C1'].includes(result.cefrLevel));
    assert.ok(result.competencies.discourseFluency >= 0 && result.competencies.discourseFluency <= 100);
    assert.ok(result.competencies.syntacticControl >= 0 && result.competencies.syntacticControl <= 100);
    assert.ok(result.competencies.lexicalPrecision >= 0 && result.competencies.lexicalPrecision <= 100);
    assert.ok(result.competencies.phonologicalControl >= 0 && result.competencies.phonologicalControl <= 100);
  });

  it('assigns lower CEFR level (A1/A2) when error count is high and pace is low', () => {
    const stats = {
      durationSeconds: 120,
      durationFormatted: '2m 0s',
      learnerTurns: 2,
      learnerWords: 15,
      estimatedWpm: 12,
    };

    const result = calculateLocalCEFRScores(stats, 4, 0);
    assert.ok(result.overallScore < 60);
    assert.ok(result.cefrLevel === 'A1' || result.cefrLevel === 'A2');
  });

  it('assigns higher CEFR level (B2/C1) when pace is brisk and errors are minimal', () => {
    const stats = {
      durationSeconds: 120,
      durationFormatted: '2m 0s',
      learnerTurns: 6,
      learnerWords: 240,
      estimatedWpm: 120,
    };

    const result = calculateLocalCEFRScores(stats, 0, 4);
    assert.ok(result.overallScore >= 75);
    assert.ok(result.cefrLevel === 'B2' || result.cefrLevel === 'C1');
  });
});

describe('ReportService - Plan Recommendation Engine', () => {
  it('recommends Programa Essential for A1/A2 or score < 60', () => {
    const plan = matchRecommendedPlan('A2', 52);
    assert.strictEqual(plan.id, 'essential');
    assert.strictEqual(plan.name, 'Programa Essential');
    assert.ok(plan.whatsappMessage.includes('Programa Essential'));
    assert.ok(plan.whatsappMessage.includes('52/100'));
  });

  it('recommends Programa Pro for B1/B2 intermediate', () => {
    const plan = matchRecommendedPlan('B1', 72);
    assert.strictEqual(plan.id, 'pro');
    assert.ok(plan.name.includes('Programa Pro'));
    assert.ok(plan.whatsappMessage.includes('Programa Pro'));
    assert.ok(plan.whatsappMessage.includes('72/100'));
  });

  it('recommends Executive Partner for C1 or score >= 85', () => {
    const plan = matchRecommendedPlan('C1', 92);
    assert.strictEqual(plan.id, 'executive');
    assert.ok(plan.name.includes('Executive'));
    assert.ok(plan.whatsappMessage.includes('Executive'));
    assert.ok(plan.whatsappMessage.includes('92/100'));
  });
});

describe('ReportService - Session Stats Calculation & Short Session Guard', () => {
  it('correctly calculates turns, words, and estimated WPM', () => {
    const turns: TurnData[] = [
      { role: 'user', content: 'Hello Teacher Ivan, how are you today?' },
      { role: 'assistant', content: 'I am doing well! Tell me about yourself.' },
      { role: 'user', content: 'I am a software engineer working on an AI prototype.' },
    ];

    const stats = calculateSessionStats(turns, 60);
    assert.strictEqual(stats.learnerTurns, 2);
    assert.strictEqual(stats.learnerWords, 17);
    assert.strictEqual(stats.estimatedWpm, 17);
    assert.strictEqual(stats.durationFormatted, '1m 0s');
    assert.strictEqual(isSessionTooShort(stats.learnerTurns, stats.learnerWords), false);
  });

  it('flags session as too short when turns < 2 or words < 8', () => {
    assert.strictEqual(isSessionTooShort(1, 10), true);
    assert.strictEqual(isSessionTooShort(2, 6), true);
    assert.strictEqual(isSessionTooShort(3, 15), false);
  });
});

describe('ReportService - Feedback Language, Uncertain Transcript & Single Retry', () => {
  const sampleTurns: TurnData[] = [
    { role: 'assistant', content: 'Welcome! Do you agree with remote work?' },
    { role: 'user', content: 'Yes, I am agree with remote work because it helps my family.' },
    { role: 'assistant', content: 'Great, what did you build recently?' },
    { role: 'user', content: 'Yesterday I finished a helpful English study schedule for work.' },
  ];

  it('generates Spanish feedback by default while keeping English original and corrected examples in English', () => {
    const stats = calculateSessionStats(sampleTurns, 90);
    const report = generateLocalFallbackReport(
      {
        turns: sampleTurns,
        level: 'intermediate',
        correctionMode: 'coaching',
        scenario: {
          title: 'Diagnostic Placement Test',
          category: 'Spoken Assessment',
          description: '90s check',
        },
        durationSeconds: 90,
        isDiagnostic: true,
      },
      stats
    );

    assert.strictEqual(report.feedbackLanguage, 'es');
    assert.ok(report.levelExplanation.includes('Nivel MCER estimado'));
    assert.ok(report.levelExplanation.includes('no sustituye un examen formal'));
    assert.strictEqual(report.transcriptConfidence, 'high');
    assert.strictEqual(report.practiceFocus.mode, 'correction');
    assert.strictEqual(report.practiceFocus.originalEn, 'Yes, I am agree with remote work because it helps my family.');
    assert.strictEqual(report.practiceFocus.correctedEn, 'Yes, I agree with remote work because it helps my family.');
    assert.ok(report.practiceFocus.explanation.includes('"agree" ya es un verbo'));
    assert.ok(/[a-zA-Z]/.test(report.practiceFocus.followUpQuestionEn));
  });

  it('honors explicit English feedback preference with estimated CEFR label', () => {
    const stats = calculateSessionStats(sampleTurns, 90);
    const report = generateLocalFallbackReport(
      {
        turns: sampleTurns,
        level: 'intermediate',
        correctionMode: 'coaching',
        scenario: {
          title: 'Diagnostic Placement Test',
          category: 'Spoken Assessment',
          description: '90s check',
        },
        durationSeconds: 90,
        feedbackLanguage: 'en',
        isDiagnostic: true,
      },
      stats
    );

    assert.strictEqual(report.feedbackLanguage, 'en');
    assert.ok(report.levelExplanation.includes('Estimated CEFR level'));
    assert.ok(report.levelExplanation.includes('rather than a formal placement test'));
    assert.strictEqual(report.practiceFocus.mode, 'correction');
    assert.ok(report.practiceFocus.explanation.includes('already a verb'));
  });

  it('drops ungrounded quotes and switches uncertain transcripts to a practice phrase without false claims', () => {
    const fragmentedTurns: TurnData[] = [
      { role: 'assistant', content: 'Tell me about your routine.' },
      { role: 'user', content: 'hi [unclear] yes ok' },
      { role: 'user', content: 'maybe tomorrow ???' },
    ];
    assert.strictEqual(assessTranscriptReliability(fragmentedTurns), 'uncertain');

    const grounded = filterGroundedErrors(
      [
        {
          original: 'I have went to London three times last year.',
          corrected: 'I went to London three times last year.',
          explanation: 'Use simple past.',
        },
      ],
      sampleTurns
    );
    assert.strictEqual(grounded.length, 0);

    const stats = calculateSessionStats(fragmentedTurns, 45);
    const report = generateLocalFallbackReport(
      {
        turns: fragmentedTurns,
        level: 'beginner',
        correctionMode: 'coaching',
        scenario: {
          title: 'Diagnostic Placement Test',
          category: 'Spoken Assessment',
          description: '90s check',
        },
        durationSeconds: 45,
        feedbackLanguage: 'es',
        isDiagnostic: true,
      },
      stats
    );

    assert.strictEqual(report.transcriptConfidence, 'uncertain');
    assert.strictEqual(report.topErrors.length, 0);
    assert.strictEqual(report.practiceFocus.mode, 'practice_phrase');
    assert.strictEqual(report.practiceFocus.originalEn, undefined);
    assert.ok(report.practiceFocus.explanation.includes('no asumimos errores'));
  });

  it('evaluates diagnostic retry answers concisely in Spanish and English', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const esRes = await evaluateDiagnosticRetry({
        targetPhraseEn: 'I agree with short morning meetings.',
        originalEn: 'I am agree with morning meetings.',
        correctedEn: 'I agree with short morning meetings.',
        followUpQuestionEn: 'How would you reply using "I agree..."?',
        learnerAnswerEn: 'I agree with shorter morning meetings because they save time.',
        feedbackLanguage: 'es',
      });
      assert.strictEqual(esRes.feedbackLanguage, 'es');
      assert.strictEqual(esRes.appliedTarget, true);
      assert.ok(esRes.feedback.includes('Bien hecho'));

      const enRes = await evaluateDiagnosticRetry({
        targetPhraseEn: 'I agree with short morning meetings.',
        originalEn: 'I am agree',
        correctedEn: 'I agree',
        followUpQuestionEn: 'How would you reply using "I agree..."?',
        learnerAnswerEn: 'I am agree with that plan.',
        feedbackLanguage: 'en',
      });
      assert.strictEqual(enRes.feedbackLanguage, 'en');
      assert.strictEqual(enRes.appliedTarget, false);
      assert.ok(enRes.feedback.includes('I agree'));
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});
