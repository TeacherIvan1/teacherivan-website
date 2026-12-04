import { Router, Request, Response } from 'express';
import {
  generateWeeklySprint,
  generateCustomResource,
  generateCustomLesson,
  type LearningGoals,
  type CustomResourceRequest,
  type CustomLessonRequest,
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

export default router;
