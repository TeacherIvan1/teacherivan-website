import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPersonalizedPathSections,
  findPathLessonById,
  getDefaultSectionIdForBand,
} from './pathCurriculum';
import { convertCustomLessonToPathNode } from './customLessonToPathNode';
import { computeStudentStageSnapshot } from './pathStore';
import { getAuthHeaders, setEphemeralSessionToken } from '../auth/authHeaders';
import type { CustomCefrLesson } from './cefrTypes';

describe('Workstream 1, 2 & 3: Interactive Path Curriculum, Custom Adapter, Stage Snapshot & Auth Bearer', () => {
  it('builds 4 CEFR sections × 3 units with guidebooks and all 4 exercise formats', () => {
    const sections = buildPersonalizedPathSections({
      targetLevel: 'B1',
      primaryGoal: 'Job Interview & Career',
      focusSkill: 'Speaking Fluency & Pronunciation',
      personalObjective: 'Explain past projects clearly without translating in my head',
    });

    assert.equal(sections.length, 4);
    assert.equal(getDefaultSectionIdForBand(sections, 'B1'), 'sec-2');

    const seenExerciseTypes = new Set<string>();
    for (const section of sections) {
      assert.equal(section.units.length, 3);
      for (const unit of section.units) {
        assert.ok(unit.guidebook.keyPhrases.length >= 2);
        assert.ok(unit.guidebook.grammarTips.length >= 1);
        assert.ok(unit.nodes.length >= 5);
        for (const node of unit.nodes) {
          for (const ex of node.exercises) {
            seenExerciseTypes.add(ex.type);
          }
        }
      }
    }

    assert.ok(seenExerciseTypes.has('multiple_choice'));
    assert.ok(seenExerciseTypes.has('word_bank'));
    assert.ok(seenExerciseTypes.has('matching_pairs'));
    assert.ok(seenExerciseTypes.has('speaking_recast'));

    const sampleNode = findPathLessonById(sections, 'sec-2-u-1-l-1');
    assert.ok(sampleNode);
    assert.equal(sampleNode?.sectionNumber, 2);
  });

  it('converts a CustomCefrLesson into a playable PathLessonNode and attaches it to the path', () => {
    const customLesson: CustomCefrLesson = {
      id: 'lesson_b1_demo',
      topic: 'Leading Weekly Engineering Syncs',
      cefrBand: 'B1',
      cefrCode: 'B1.2',
      focusSkill: 'Speaking Fluency',
      learningGoal: 'Career Growth',
      canDoEn: 'Summarize blockers concisely in standup meetings.',
      canDoEs: 'Resume bloqueos con claridad en reuniones diarias.',
      titleEn: 'Standing Up With Confidence',
      titleEs: 'Reuniones Ágiles con Confianza',
      warmUpContextEn: 'You are updating a distributed product team on sprint progress.',
      warmUpContextEs: 'Estás actualizando a un equipo de producto sobre el avance del sprint.',
      targetVocabulary: [
        {
          term: 'catch up on',
          phonetic: '/kætʃ ʌp ɒn/',
          partOfSpeech: 'phrasal verb',
          definitionEn: 'Bring yourself up to date on missed work',
          definitionEs: 'Ponerse al día con trabajo atrasado',
          example: 'Let me catch up on the latest test logs.',
        },
        {
          term: 'bottleneck',
          phonetic: '/ˈbɒtəlnek/',
          partOfSpeech: 'noun',
          definitionEn: 'A point of congestion slowing delivery',
          definitionEs: 'Cuello de botella que frena el flujo',
          example: 'Database migrations are our main bottleneck.',
        },
      ],
      grammarSpotlight: {
        titleEn: 'Present Perfect for Recent Updates',
        titleEs: 'Presente Perfecto para Avances Recientes',
        explanationEn: 'Use have/has + past participle for completed updates relevant right now.',
        explanationEs: 'Usa have/has + participio pasado para avances relevantes ahora.',
        examples: ['We have resolved the authentication timeout.'],
      },
      guidedExercises: [
        {
          id: 'ex1',
          type: 'multiple_choice',
          promptEn: 'Choose the most natural standup update:',
          promptEs: 'Elige la actualización más natural:',
          options: ['We have fixed the cookie bug.', 'We fix the cookie bug yesterday.'],
          answer: 'We have fixed the cookie bug.',
          explanationEn: 'Present perfect fits an update affecting the current release.',
          explanationEs: 'El presente perfecto encaja con un avance vigente.',
        },
      ],
      productionPrompts: {
        speakingPromptEn: 'Give a 45-second status update using "catch up on" and "bottleneck".',
        speakingPromptEs: 'Da un reporte de 45 segundos usando "catch up on" y "bottleneck".',
        writingPromptEn: 'Write a 3-sentence standup summary for your team.',
        writingPromptEs: 'Escribe un resumen de 3 oraciones para tu equipo.',
        voiceScenarioPreset: 'job-interview',
      },
      teacherTipEn: 'Pause briefly after each transition phrase.',
      teacherTipEs: 'Haz una pausa breve después de cada conector.',
      generatedBy: 'deterministic-fallback',
      createdAt: '2026-12-06T10:00:00.000Z',
    };

    const converted = convertCustomLessonToPathNode(customLesson);
    assert.equal(converted.id, 'custom_lesson_b1_demo');
    assert.equal(converted.source, 'custom');
    assert.equal(converted.sectionId, 'sec-2');
    assert.ok(converted.exercises.some((e) => e.type === 'matching_pairs'));
    assert.ok(converted.exercises.some((e) => e.type === 'multiple_choice'));
    assert.ok(converted.exercises.some((e) => e.type === 'speaking_recast'));

    const sectionsWithCustom = buildPersonalizedPathSections({
      targetLevel: 'B1',
      customLessons: [converted],
    });
    assert.ok(findPathLessonById(sectionsWithCustom, 'custom_lesson_b1_demo'));
  });

  it('computes StudentLearningStage snapshot accurately across path completions and weekly sprint', () => {
    const sections = buildPersonalizedPathSections({ targetLevel: 'B1' });
    const stage = computeStudentStageSnapshot({
      sections,
      selectedSectionId: 'sec-2',
      selectedUnitId: 'sec-2-u-1',
      targetLevel: 'B1',
      completedLessonIds: ['sec-2-u-1-l-1', 'sec-2-u-1-l-2'],
      completedSprintStages: [0, 1, 2],
      focusSkill: 'Pronunciation & Flow',
      weakCompetency: 'Past Tense Transitions',
      isEs: false,
    });

    assert.equal(stage.sectionNumber, 2);
    assert.equal(stage.unitNumber, 1);
    assert.equal(stage.lessonNumber, 3);
    assert.equal(stage.completedLessonsCount, 2);
    assert.equal(stage.weeklyCompletionPct, 60);
    assert.equal(stage.currentFocus, 'Pronunciation & Flow');
    assert.equal(stage.weakSpot, 'Past Tense Transitions');
  });

  it('attaches and clears ephemeral Authorization Bearer header when token is set or cleared', () => {
    setEphemeralSessionToken('ephemeral_jwt_test_123');
    const authedHeaders = getAuthHeaders({ 'Content-Type': 'application/json' });
    assert.equal(authedHeaders['Content-Type'], 'application/json');
    assert.equal(authedHeaders.Authorization, 'Bearer ephemeral_jwt_test_123');

    setEphemeralSessionToken(null);
    const clearedHeaders = getAuthHeaders({ 'Content-Type': 'application/json' });
    assert.equal(clearedHeaders.Authorization, undefined);
  });
});
