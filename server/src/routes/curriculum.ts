import { Router, Request, Response } from 'express';
import {
  generateWeeklySprint,
  generateCustomResource,
  generateCustomLesson,
  evaluateLessonWriting,
  evaluateLessonOral,
  type LearningGoals,
  type CustomResourceRequest,
  type CustomLessonRequest,
  type WritingEvaluationRequest,
  type OralEvaluationRequest,
} from '../services/curriculumGenerator.js';
import { CEFR_STANDARDS_MATRIX } from '../services/cefrStandards.js';
import { optionalAuth, AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

/**
 * GET /api/curriculum/cefr-standards
 * Returns the standardized CEFR A1–C1 framework descriptors used to align lessons.
 */
router.get('/cefr-standards', (_req: Request, res: Response) => {
  return res.status(200).json({
    status: 'ok',
    standards: CEFR_STANDARDS_MATRIX,
  });
});

/**
 * POST /api/curriculum/generate-sprint
 * Body: { learningGoals: LearningGoals, planTier?: StudentPlan }
 * Generates an AI-tailored 5-Day CEFR-standardized Micro-Learning Sprint + 4-week Learning Map.
 */
router.post('/generate-sprint', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const goalsPayload: Partial<LearningGoals> =
      req.body?.learningGoals || req.body || {};

    const targetLevel = goalsPayload.targetLevel || 'B1';
    const primaryGoal = goalsPayload.primaryGoal || 'Daily Conversational Fluency';
    const focusSkill = goalsPayload.focusSkill || 'Speaking Fluency & Pronunciation';
    const personalObjective = (goalsPayload.personalObjective || '').trim();

    if (!personalObjective) {
      return res.status(400).json({
        error: 'Personal objective is required to generate a personalized weekly sprint.',
      });
    }

    const learningGoals: LearningGoals = {
      targetLevel,
      primaryGoal,
      focusSkill,
      personalObjective,
    };

    const planTier = req.user?.plan || req.body?.planTier || 'free';
    const sprint = await generateWeeklySprint(learningGoals, planTier);

    return res.status(200).json({
      status: 'ok',
      sprint,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/curriculum/generate-sprint Error]:', msg);
    return res.status(500).json({
      error: 'Failed to generate weekly sprint curriculum.',
    });
  }
});

/**
 * POST /api/curriculum/generate-lesson
 * Body: CustomLessonRequest { topic, cefrLevel, learningGoal, focusSkill, contextNotes, studentObjective }
 * Generates a CEFR-standardized custom lesson & printable worksheet.
 */
router.post('/generate-lesson', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const topic = (body.topic || body.learningGoal || '').trim();

    if (!topic) {
      return res.status(400).json({
        error: 'A topic or learning goal is required to generate a custom lesson.',
        errorEs: 'Ingresa un tema u objetivo para generar tu lección personalizada.',
        errorEn: 'A topic or learning goal is required to generate a custom lesson.',
      });
    }

    const lessonReq: CustomLessonRequest = {
      topic,
      cefrLevel: body.cefrLevel || req.user?.learningGoals?.targetLevel || 'B1',
      learningGoal: body.learningGoal || req.user?.learningGoals?.primaryGoal || topic,
      focusSkill: body.focusSkill || req.user?.learningGoals?.focusSkill || 'speaking',
      contextNotes: typeof body.contextNotes === 'string' ? body.contextNotes.trim() : '',
      studentObjective: body.studentObjective || req.user?.learningGoals?.personalObjective || topic,
    };

    const lesson = await generateCustomLesson(lessonReq);

    return res.status(200).json({
      status: 'ok',
      lesson,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/curriculum/generate-lesson Error]:', msg);
    return res.status(500).json({
      error: 'Failed to generate custom CEFR lesson.',
    });
  }
});

/**
 * POST /api/curriculum/generate-custom-resource
 * Body: CustomResourceRequest { topic, targetLevel, resourceType, studentGoal }
 * Generates an on-demand custom learning resource (article, dialogue, vocab deck, worksheet).
 */
router.post('/generate-custom-resource', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const topic = (body.topic || '').trim();

    if (!topic) {
      return res.status(400).json({
        error: 'A topic or situation is required to generate a custom resource.',
      });
    }

    const requestPayload: CustomResourceRequest = {
      topic,
      targetLevel: body.targetLevel || 'B2',
      resourceType: body.resourceType || 'article_collocations',
      studentGoal: body.studentGoal || 'Spoken English Mastery',
    };

    const resource = await generateCustomResource(requestPayload);

    return res.status(200).json({
      status: 'ok',
      resource,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/curriculum/generate-custom-resource Error]:', msg);
    return res.status(500).json({
      error: 'Failed to generate custom curriculum resource.',
    });
  }
});

/**
 * POST /api/curriculum/evaluate-writing
 * Evaluates a student's English written response from the Custom Lesson Generator
 * against the lesson topic, CEFR level, and target vocabulary.
 */
router.post('/evaluate-writing', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const words = text ? text.split(/\s+/).filter(Boolean) : [];

    if (!text || text.length < 10 || words.length < 3) {
      return res.status(400).json({
        error: 'Please write at least 3 words (10 characters) before requesting AI evaluation.',
        errorEs: 'Escribe al menos 3 palabras antes de solicitar la evaluación con IA.',
        errorEn: 'Please write at least 3 words before requesting AI evaluation.',
      });
    }

    const evalReq: WritingEvaluationRequest = {
      text: text.slice(0, 3000),
      topic: typeof body.topic === 'string' && body.topic.trim() ? body.topic.trim() : 'English Fluency',
      cefrLevel: typeof body.cefrLevel === 'string' ? body.cefrLevel : req.user?.learningGoals?.targetLevel || 'B1',
      writingPrompt: typeof body.writingPrompt === 'string' ? body.writingPrompt : '',
      targetVocabulary: Array.isArray(body.targetVocabulary)
        ? body.targetVocabulary.filter((v: unknown): v is string => typeof v === 'string')
        : [],
      learningGoal: typeof body.learningGoal === 'string' ? body.learningGoal : req.user?.learningGoals?.primaryGoal,
      lang: body.lang === 'en' ? 'en' : 'es',
    };

    const evaluation = await evaluateLessonWriting(evalReq);

    return res.status(200).json({
      status: 'ok',
      evaluation,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/curriculum/evaluate-writing Error]:', msg);
    return res.status(500).json({
      error: 'Failed to evaluate writing submission.',
      errorEs: 'No se pudo evaluar tu texto en este momento. Intenta nuevamente.',
      errorEn: 'Failed to evaluate writing submission. Please try again.',
    });
  }
});

/**
 * POST /api/curriculum/evaluate-oral
 * Evaluates a student's spoken transcript from an interactive map oral task
 * against that specific lesson's prompt, CEFR band, target phrases, and grammar.
 */
router.post('/evaluate-oral', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const words = transcript ? transcript.split(/\s+/).filter(Boolean) : [];

    if (!transcript || words.length < 2) {
      return res.status(400).json({
        error: 'Please speak or enter at least a short response before evaluating.',
        errorEs: 'Habla o escribe al menos una frase breve antes de evaluar tu respuesta.',
        errorEn: 'Please speak or enter at least a short response before evaluating.',
      });
    }

    if (!prompt) {
      return res.status(400).json({
        error: 'Lesson speaking prompt is required for oral evaluation.',
        errorEs: 'Falta el reto oral de la lección para evaluar tu respuesta.',
        errorEn: 'Lesson speaking prompt is required for oral evaluation.',
      });
    }

    const evalReq: OralEvaluationRequest = {
      transcript: transcript.slice(0, 2400),
      lessonTitle:
        typeof body.lessonTitle === 'string' && body.lessonTitle.trim()
          ? body.lessonTitle.trim()
          : 'Spoken Practice',
      prompt: prompt.slice(0, 400),
      cefrLevel:
        typeof body.cefrLevel === 'string'
          ? body.cefrLevel
          : req.user?.learningGoals?.targetLevel || 'B1',
      targetVocabulary: Array.isArray(body.targetVocabulary)
        ? body.targetVocabulary.filter((v: unknown): v is string => typeof v === 'string')
        : [],
      targetGrammar: Array.isArray(body.targetGrammar)
        ? body.targetGrammar.filter((g: unknown): g is string => typeof g === 'string')
        : [],
      modelAnswer: typeof body.modelAnswer === 'string' ? body.modelAnswer.trim() : undefined,
      learningGoal:
        typeof body.learningGoal === 'string'
          ? body.learningGoal
          : req.user?.learningGoals?.primaryGoal,
      lang: body.lang === 'en' ? 'en' : 'es',
    };

    const evaluation = await evaluateLessonOral(evalReq);

    return res.status(200).json({
      status: 'ok',
      evaluation,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/curriculum/evaluate-oral Error]:', msg);
    return res.status(500).json({
      error: 'Failed to evaluate oral attempt.',
      errorEs: 'No se pudo evaluar tu respuesta oral en este momento. Intenta nuevamente.',
      errorEn: 'Failed to evaluate oral attempt. Please try again.',
    });
  }
});

export default router;
