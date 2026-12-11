import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Request } from 'express';
import { PasswordResetService } from './passwordResetService.js';
import { NotificationStore } from './notificationStore.js';
import { getDayCefrStandard, buildMultiWeekLearningMap, CEFR_STANDARDS_MATRIX } from './cefrStandards.js';
import {
  getDeterministicSprint,
  getDeterministicCustomLesson,
  getDeterministicWritingEvaluation,
  getDeterministicOralEvaluation,
} from './curriculumGenerator.js';
import { sanitizeTranscriptText } from '../utils/transcriptSanitizer.js';
import { evaluateServerReminders } from './reminderEvaluator.js';
import { extractSessionToken, isHttpsCrossOrigin } from '../middleware/auth.js';
import { BookingStore, type Booking } from './bookingStore.js';
import type { User } from './userStore.js';

describe('Workstream 1: PasswordResetService (single-use & expiration)', () => {
  it('generates SHA-256 hashed tokens, consumes once, and rejects replay or expired tokens', () => {
    const tmpFile = path.join(os.tmpdir(), `pwd-reset-test-${Date.now()}.json`);
    const svc = new PasswordResetService(tmpFile);

    const { rawToken } = svc.createResetToken('usr_test_1', 'student@example.com');
    assert.ok(rawToken.length >= 32);

    const first = svc.consumeResetToken(rawToken);
    assert.strictEqual(first.valid, true);
    assert.strictEqual(first.userId, 'usr_test_1');

    // Replay must fail
    const second = svc.consumeResetToken(rawToken);
    assert.strictEqual(second.valid, false);

    // Expired token must fail
    const { rawToken: expiredToken } = svc.createResetToken('usr_test_1', 'student@example.com', -5000);
    const expiredRes = svc.consumeResetToken(expiredToken);
    assert.strictEqual(expiredRes.valid, false);
  });
});

describe('Workstream 3: NotificationStore (Admin Push Audience Targeting)', () => {
  it('filters push notifications accurately by all, plan tier, and specific user', () => {
    const tmpFile = path.join(os.tmpdir(), `notif-test-${Date.now()}.json`);
    const store = new NotificationStore(tmpFile);

    store.createNotification({
      title: 'Global Maintenance',
      body: 'All students notice',
      audience: 'all',
      createdBy: 'ivan@teacherivan.com',
    });
    store.createNotification({
      title: 'Pro Tier Slots Open',
      body: 'Book your 3 classes',
      audience: 'pro',
      createdBy: 'ivan@teacherivan.com',
    });
    const targeted = store.createNotification({
      title: 'Feedback Ready',
      body: 'Private feedback note',
      audience: 'user',
      targetUserId: 'usr_pro_1',
      createdBy: 'ivan@teacherivan.com',
    });

    const proUser = { id: 'usr_pro_1', email: 'pro@test.com', plan: 'pro' as const, role: 'student' as const };
    const essentialUser = { id: 'usr_ess_1', email: 'ess@test.com', plan: 'essential' as const, role: 'student' as const };

    assert.strictEqual(store.getNotificationsForUser(proUser).length, 3);
    assert.strictEqual(store.getNotificationsForUser(essentialUser).length, 1);

    store.markAsRead(targeted.id, proUser.id);
    const proList = store.getNotificationsForUser(proUser);
    assert.strictEqual(proList.find((n) => n.id === targeted.id)?.read, true);
  });
});

describe('Workstreams 4, 5 & 7: CEFR Standards, Multi-Week Map & Custom Lesson Generator', () => {
  it('attaches CEFR codes, Can-Do descriptors, and 4-week map to sprints', () => {
    assert.ok(CEFR_STANDARDS_MATRIX.B2.canDoSpeakingEs.length > 20);
    const sprint = getDeterministicSprint(
      {
        targetLevel: 'B2',
        primaryGoal: 'Tech & Job Interviews',
        focusSkill: 'Speaking Fluency & Pronunciation',
        personalObjective: 'Pass senior backend interview in English',
      },
      'pro'
    );

    assert.strictEqual(sprint.cefrBand, 'B2');
    assert.strictEqual(sprint.days.length, 5);
    assert.strictEqual(sprint.days[0].cefrCode, 'B2.1');
    assert.strictEqual(sprint.days[4].cefrCode, 'B2.2');
    assert.ok(sprint.days[0].canDoEs && sprint.days[0].canDoEs.length > 10);
    assert.ok(sprint.days[0].goalAlignmentEs?.includes('Fluidez oral y pronunciación'));
    assert.strictEqual(sprint.learningMap?.length, 4);

    const std = getDayCefrStandard(
      {
        targetLevel: 'C1 / IELTS',
        primaryGoal: 'IELTS Exam Prep',
        focusSkill: 'Grammar & Syntax Accuracy',
        personalObjective: 'Band 7.5 speaking',
      },
      2,
      'executive'
    );
    assert.strictEqual(std.cefrBand, 'C1');
    assert.strictEqual(std.cefrCode, 'C1.2');

    const map = buildMultiWeekLearningMap(
      {
        targetLevel: 'B1',
        primaryGoal: 'Daily Conversational Fluency',
        focusSkill: 'Speaking Fluency & Pronunciation',
        personalObjective: 'Travel smoothly',
      },
      'essential'
    );
    assert.strictEqual(map.length, 4);
    assert.strictEqual(map[3].week, 4);
  });

  it('generates structured CEFR custom lessons with vocab, grammar, exercises, and prompts', () => {
    const lesson = getDeterministicCustomLesson({
      topic: 'System Architecture Trade-Offs',
      cefrLevel: 'B2',
      learningGoal: 'Tech & Job Interviews',
      focusSkill: 'Speaking Fluency & Pronunciation',
      contextNotes: 'Focus on prepositions',
    });

    assert.strictEqual(lesson.cefrBand, 'B2');
    assert.strictEqual(lesson.targetVocabulary.length, 5);
    assert.strictEqual(lesson.guidedExercises.length, 5);
    assert.ok(lesson.grammarSpotlight.examples.length >= 2);
    assert.ok(lesson.productionPrompts.speakingPromptEn.includes('System Architecture Trade-Offs'));
  });
});

describe('Workstream 6: Server Transcript Sanitizer', () => {
  it('strips Arabic, Cyrillic, CJK hallucinations and <noise> tags while preserving EN/ES Latin text', () => {
    const dirty = 'Hello Teacher Ivan <noise> مرحبا привет 你好 mañana quiero hablar English cleanly [inaudible]';
    const clean = sanitizeTranscriptText(dirty);
    assert.strictEqual(clean, 'Hello Teacher Ivan mañana quiero hablar English cleanly');
  });
});

describe('Workstream 8: Server Automated Reminder Evaluator', () => {
  it('triggers weekend booking reminder on Saturday/Sunday for Pro users with open quota', () => {
    const proUser: User = {
      id: 'usr_pro',
      username: 'maria',
      fullName: 'Maria Gomez',
      email: 'maria@example.com',
      dateOfBirth: '1995-01-01',
      country: 'Bolivia',
      authProvider: 'email',
      role: 'student',
      plan: 'pro',
      maxWeeklyClasses: 3,
      lastSessionDate: '2026-12-05',
      createdAt: '2026-10-01T00:00:00Z',
    };

    const freeUser: User = { ...proUser, id: 'usr_free', plan: 'free', maxWeeklyClasses: 0 };
    const bookings: Booking[] = [];

    // Saturday Dec 5, 2026 15:00 UTC -> 11:00 BOT (Saturday)
    const saturday = new Date('2026-12-05T15:00:00.000Z');
    const proSatReminders = evaluateServerReminders(proUser, bookings, saturday);
    assert.ok(proSatReminders.some((r) => r.kind === 'weekend_booking'));

    const freeSatReminders = evaluateServerReminders(freeUser, bookings, saturday);
    assert.strictEqual(freeSatReminders.some((r) => r.kind === 'weekend_booking'), false);

    // Wednesday Dec 9, 2026 15:00 UTC -> Wednesday
    const wednesday = new Date('2026-12-09T15:00:00.000Z');
    const proWedReminders = evaluateServerReminders(proUser, bookings, wednesday);
    assert.strictEqual(proWedReminders.some((r) => r.kind === 'weekend_booking'), false);
    const streakReminder = proWedReminders.find((r) => r.kind === 'streak_risk');
    assert.ok(streakReminder);
    assert.strictEqual(streakReminder?.actionView, 'map');
    assert.strictEqual(
      proSatReminders.concat(proWedReminders).some((r) => (r.actionView as string) === 'lesson-generator'),
      false
    );
  });
});

describe('Workstream 4 Upgrade: AI Lesson Writing Evaluator Fallback', () => {
  it('evaluates student writing, tracks target vocabulary, catches interference errors, and uses neutral Spanish', () => {
    const result = getDeterministicWritingEvaluation({
      text: 'I want to catch up on my projects and keep in mind that success depends of daily practice. Also i have 25 years and i am agree with this plan.',
      topic: 'Daily Professional Habits',
      cefrLevel: 'B1',
      targetVocabulary: ['catch up on', 'keep in mind', 'make progress'],
      lang: 'es',
    });

    assert.ok(result.wordCount >= 25);
    assert.ok(result.targetVocabUsed.includes('catch up on'));
    assert.ok(result.targetVocabUsed.includes('keep in mind'));
    assert.ok(result.targetVocabMissed.includes('make progress'));
    assert.ok(result.corrections.length >= 2);
    assert.ok(result.summary.includes('CEFR'));
    assert.strictEqual(/\b(hablá|probá|tenés|podés|vos)\b/i.test(result.summary), false);
  });

  it('evaluates lesson-specific oral responses, sub-ratings, used/missed target phrases, and neutral Spanish', () => {
    const evalRes = getDeterministicOralEvaluation({
      transcript: 'Good morning, I would like to narrow down the root cause so we can make a decision quickly.',
      lessonTitle: 'Debugging & Root Cause Standup',
      prompt: 'Give a concise standup update explaining how you isolated the production bug.',
      cefrLevel: 'B2',
      targetVocabulary: ['narrow down', 'root cause', 'trade-off'],
      modelAnswer: 'I narrowed down the root cause carefully to evaluate every trade-off.',
      lang: 'es',
    });

    assert.ok(evalRes.overallScore >= 60 && evalRes.overallScore <= 100);
    assert.ok(evalRes.ratings.clarity >= 45 && evalRes.ratings.clarity <= 100);
    assert.ok(evalRes.ratings.relevance >= 45 && evalRes.ratings.relevance <= 100);
    assert.ok(evalRes.ratings.naturalPhrasing >= 45 && evalRes.ratings.naturalPhrasing <= 100);
    assert.ok(evalRes.targetVocabUsed.includes('narrow down'));
    assert.ok(evalRes.targetVocabUsed.includes('root cause'));
    assert.ok(evalRes.targetVocabMissed.includes('trade-off'));
    assert.strictEqual(/\b(hablá|probá|tenés|podés|vos|recasting)\b/i.test(evalRes.summary + evalRes.nextStepTip), false);
  });
});

describe('Workstream 1 & 4 Upgrade: Resilient Auth Token Extraction & Booking Focus Lessons', () => {
  it('extracts Bearer token fallback when ti_session cookie is missing and detects HTTPS cross-origin headers', () => {
    const reqWithCookieAndBearer = {
      cookies: { ti_session: 'cookie_jwt_abc' },
      headers: { authorization: 'Bearer bearer_jwt_xyz', origin: 'https://teacherivan.com' },
      secure: false,
    } as unknown as Request;

    assert.strictEqual(extractSessionToken(reqWithCookieAndBearer), 'cookie_jwt_abc');
    assert.strictEqual(isHttpsCrossOrigin(reqWithCookieAndBearer), true);

    const reqWithBearerOnly = {
      cookies: {},
      headers: { authorization: 'Bearer bearer_jwt_xyz', 'x-forwarded-proto': 'https' },
      secure: false,
    } as unknown as Request;

    assert.strictEqual(extractSessionToken(reqWithBearerOnly), 'bearer_jwt_xyz');
    assert.strictEqual(isHttpsCrossOrigin(reqWithBearerOnly), true);
  });

  it('persists focusLessons and studentStageSnapshot in BookingStore and updates pinned focus lessons', () => {
    const tmpPath = path.join(os.tmpdir(), `ti_test_bookings_stage_${Date.now()}.json`);
    const store = new BookingStore(tmpPath);

    try {
      const stageSnapshot = {
        sectionNumber: 2,
        sectionTitle: 'Section 2 • B1 Intermediate Fluency',
        unitNumber: 1,
        unitTitle: 'Storytelling & Career Updates',
        lessonNumber: 3,
        currentLessonId: 'sec-2-u-1-l-3',
        currentLessonTitle: 'Unit 1 Milestone Chest',
        completedLessonsCount: 2,
        totalLessonsCount: 60,
        weeklyCompletionPct: 40,
        currentFocus: 'Speaking Fluency & Pronunciation',
        weakSpot: 'Past Tense Transitions',
        updatedAt: '2026-12-06T12:00:00.000Z',
      };

      const booking = store.createBooking({
        studentId: 'usr_stage_test_1',
        studentName: 'Carlos Rojas',
        studentEmail: 'carlos.rojas@teacherivan.local',
        studentCountry: 'Bolivia',
        date: '2099-01-05', // Monday (always >4h in the future)
        startTime: '15:00',
        learningGoal: 'Career Fluency',
        maxWeeklyClasses: 3,
        focusLessons: [
          {
            id: 'sec-2-u-1-l-1',
            title: 'Structured Past Storytelling',
            source: 'path',
            cefrBand: 'B1',
            unitLabel: 'Section 2 • Unit 1',
          },
        ],
        studentStageSnapshot: stageSnapshot,
      });

      assert.strictEqual(booking.focusLessons?.length, 1);
      assert.strictEqual(booking.focusLessons?.[0].source, 'path');
      assert.strictEqual(booking.focusLessons?.[0].unitLabel, 'Section 2 • Unit 1');
      assert.strictEqual(booking.studentStageSnapshot?.sectionNumber, 2);
      assert.strictEqual(booking.studentStageSnapshot?.weeklyCompletionPct, 40);

      const updated = store.updateBookingFocusLessons(
        booking.id,
        [
          ...(booking.focusLessons || []),
          {
            id: 'custom_101',
            title: 'Client Escalation Roleplay',
            source: 'custom',
            cefrBand: 'B1',
            unitLabel: 'Custom AI Lesson',
          },
        ],
        { ...stageSnapshot, lessonNumber: 4, weeklyCompletionPct: 60 }
      );

      assert.ok(updated);
      assert.strictEqual(updated?.focusLessons?.length, 2);
      assert.strictEqual(updated?.focusLessons?.[1].source, 'custom');
      assert.strictEqual(updated?.focusLessons?.[1].unitLabel, 'Custom AI Lesson');
      assert.strictEqual(updated?.studentStageSnapshot?.weeklyCompletionPct, 60);

      // Re-instantiate store from disk to verify persistence
      const reloaded = new BookingStore(tmpPath);
      const persisted = reloaded.getBookingById(booking.id);
      assert.strictEqual(persisted?.focusLessons?.length, 2);
      assert.strictEqual(persisted?.studentStageSnapshot?.lessonNumber, 4);
    } finally {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    }
  });
});
