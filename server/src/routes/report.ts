import { Router, Request, Response } from 'express';
import {
  generateSessionReport,
  evaluateDiagnosticRetry,
  normalizeFeedbackLanguage,
  ReportGenerationParams,
  DiagnosticRetryParams,
} from '../services/reportService.js';

const router = Router();

/**
 * POST /api/report
 * Generates an analytical report from the session transcript in the learner's feedback language.
 */
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      turns,
      level,
      correctionMode,
      scenario,
      durationSeconds,
      feedbackLanguage,
      isDiagnostic,
    } = req.body as Partial<ReportGenerationParams>;

    if (!turns || !Array.isArray(turns)) {
      res.status(400).json({
        success: false,
        error: 'Missing or invalid "turns" array in request body',
      });
      return;
    }

    if (!scenario || typeof scenario !== 'object' || !scenario.title) {
      res.status(400).json({
        success: false,
        error: 'Missing or invalid "scenario" object in request body',
      });
      return;
    }

    const result = await generateSessionReport({
      turns,
      level: level || 'intermediate',
      correctionMode: correctionMode || 'coaching',
      scenario: {
        title: scenario.title,
        category: scenario.category || 'General',
        description: scenario.description || '',
        targetVocabulary: scenario.targetVocabulary || [],
        targetGrammar: scenario.targetGrammar || [],
      },
      durationSeconds: typeof durationSeconds === 'number' ? durationSeconds : 0,
      feedbackLanguage: normalizeFeedbackLanguage(feedbackLanguage),
      isDiagnostic: typeof isDiagnostic === 'boolean' ? isDiagnostic : true,
    });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown server error';
    console.error('[Report Route Error]:', message);

    // Check if error is due to Google Gemini rate limits (429 / RESOURCE_EXHAUSTED)
    const isRateLimit =
      message.includes('429') ||
      message.includes('RESOURCE_EXHAUSTED') ||
      message.toLowerCase().includes('quota') ||
      message.toLowerCase().includes('rate limit');

    if (isRateLimit) {
      res.status(429).json({
        success: false,
        rateLimited: true,
        error: 'Gemini API rate limit reached. Please wait a few seconds and click Retry.',
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: message,
    });
  }
});

/**
 * POST /api/report/retry-feedback
 * Evaluates a learner's single optional diagnostic retry answer and returns
 * one short, specific response in the learner's feedback language.
 */
router.post('/retry-feedback', async (req: Request, res: Response): Promise<void> => {
  if (req.get('X-AI-Consent') !== 'teacher-ivan-ai-v2') {
    res.status(403).json({ success: false, error: 'AI consent required.' });
    return;
  }

  try {
    const {
      targetPhraseEn,
      originalEn,
      correctedEn,
      followUpQuestionEn,
      learnerAnswerEn,
      feedbackLanguage,
    } = req.body as Partial<DiagnosticRetryParams>;

    if (!targetPhraseEn || typeof targetPhraseEn !== 'string') {
      res.status(400).json({ success: false, error: 'Missing targetPhraseEn.' });
      return;
    }
    if (!followUpQuestionEn || typeof followUpQuestionEn !== 'string') {
      res.status(400).json({ success: false, error: 'Missing followUpQuestionEn.' });
      return;
    }
    if (typeof learnerAnswerEn !== 'string') {
      res.status(400).json({ success: false, error: 'Missing learnerAnswerEn.' });
      return;
    }

    const result = await evaluateDiagnosticRetry({
      targetPhraseEn: targetPhraseEn.slice(0, 240),
      originalEn: typeof originalEn === 'string' ? originalEn.slice(0, 240) : undefined,
      correctedEn: typeof correctedEn === 'string' ? correctedEn.slice(0, 240) : undefined,
      followUpQuestionEn: followUpQuestionEn.slice(0, 300),
      learnerAnswerEn: learnerAnswerEn.slice(0, 500),
      feedbackLanguage: normalizeFeedbackLanguage(feedbackLanguage),
    });

    res.status(200).json({
      success: true,
      result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to evaluate retry answer';
    res.status(500).json({ success: false, error: message });
  }
});

export default router;
