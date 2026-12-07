import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GOAL_TRACKS,
  buildPersonalizedPathSections,
  findLessonAcrossAllGoalPaths,
  findPathLessonById,
  getDefaultSectionIdForBand,
} from './pathCurriculum';
import { computeStudentStageSnapshot } from './pathStore';
import { getAuthHeaders, setEphemeralSessionToken } from '../auth/authHeaders';
import {
  PersonaVoicePlayer,
  getPersonaVoiceName,
} from '../audio/personaVoicePlayer';
import { normalizeAppView } from '../navigation/navigationStore';

describe('Goal-Tailored Interactive Map Curricula, Anti-Repetition & Tutor Voices', () => {
  it('builds all 5 Goal Tracks across A1–C1 with progressive 4-role units and zero intra-unit repetition', () => {
    const unitTitlesByCefr = new Map<string, Set<string>>();
    const forbiddenVoseo = /\b(hablá|probá|tenés|podés|vos|sos|elegí|agendá)\b/i;

    for (const track of GOAL_TRACKS) {
      const sections = buildPersonalizedPathSections({
        targetLevel: 'B1',
        primaryGoal: track.primaryGoalLabel,
        focusSkill: 'Speaking Fluency & Pronunciation',
        personalObjective: 'Communicate clearly under real-world pressure',
      });

      assert.equal(sections.length, 5, `${track.key} must cover A1–C1`);
      assert.deepEqual(
        sections.map((s) => s.cefrBand),
        ['A1', 'A2', 'B1', 'B2', 'C1']
      );
      assert.equal(getDefaultSectionIdForBand(sections, 'B1'), 'sec-3');

      for (const section of sections) {
        assert.equal(section.units.length, 1);
        const unit = section.units[0];

        if (!unitTitlesByCefr.has(section.cefrBand)) {
          unitTitlesByCefr.set(section.cefrBand, new Set());
        }
        unitTitlesByCefr.get(section.cefrBand)!.add(unit.titleEn);

        assert.ok(unit.guidebook.keyPhrases.length >= 4);
        assert.ok(unit.guidebook.grammarTips.length >= 2);
        assert.equal(unit.nodes.length, 4);

        assert.deepEqual(
          unit.nodes.map((n) => n.pedagogicalRole),
          ['foundation', 'collocations', 'production', 'simulation']
        );

        const seenPrompts = new Set<string>();
        const seenAnswers = new Set<string>();
        const seenPairs = new Set<string>();

        for (const node of unit.nodes) {
          assert.ok(node.exercises.length >= 3);
          for (const ex of node.exercises) {
            const normPrompt = ex.promptEn.trim().toLowerCase();
            assert.equal(
              seenPrompts.has(normPrompt),
              false,
              `Duplicate prompt inside ${track.key} ${section.cefrBand}: ${ex.promptEn}`
            );
            seenPrompts.add(normPrompt);

            if (ex.correctAnswer) {
              const normAns = ex.correctAnswer.trim().toLowerCase();
              assert.equal(
                seenAnswers.has(normAns),
                false,
                `Duplicate correctAnswer inside ${track.key} ${section.cefrBand}: ${ex.correctAnswer}`
              );
              seenAnswers.add(normAns);
            }

            if (ex.pairs && ex.pairs.length > 0) {
              const pairSig = ex.pairs.map((p) => `${p.left}=>${p.right}`).join('|');
              assert.equal(
                seenPairs.has(pairSig),
                false,
                `Duplicate matching pairs inside ${track.key} ${section.cefrBand}`
              );
              seenPairs.add(pairSig);
            }

            assert.equal(forbiddenVoseo.test(ex.promptEs), false, `Voseo leak in ${ex.id}`);
            assert.equal(forbiddenVoseo.test(ex.explanationEs), false, `Voseo leak in ${ex.id} explain`);
            assert.equal(/recasting/i.test(ex.promptEs), false, `Recasting jargon in ${ex.id}`);
            assert.equal(/recasting/i.test(ex.explanationEs), false, `Recasting jargon in ${ex.id}`);
          }
        }
      }
    }

    // Ensure distinct unit titles across the 5 goals at every CEFR band
    for (const [band, titles] of unitTitlesByCefr.entries()) {
      assert.equal(titles.size, GOAL_TRACKS.length, `Expected unique goal titles at ${band}`);
    }

    const crossGoalHit = findLessonAcrossAllGoalPaths('ielts-prep-sec-3-u-1-n-4-simulation');
    assert.ok(crossGoalHit);
    assert.equal(crossGoalHit?.cefrBand, 'B1');
  });

  it('maps Teacher Ivan to Puck and Emma to Aoede and handles unavailable voice audio without robotic SpeechSynthesis', async () => {
    assert.equal(getPersonaVoiceName('teacher-ivan'), 'Puck');
    assert.equal(getPersonaVoiceName('emma'), 'Aoede');

    const isolatedPlayer = new PersonaVoicePlayer();
    const ok = await isolatedPlayer.speak('Hello from Sucre!', 'emma');
    assert.equal(ok, false);

    const st = isolatedPlayer.getState();
    assert.equal(st.status, 'error');
    assert.equal(st.activePersona, 'emma');
    assert.ok(st.errorMessageEs?.includes('Emma'));
    assert.ok(st.errorMessageEn?.includes('Emma'));
    isolatedPlayer.disconnect();
  });

  it('normalizes legacy routes cleanly to Interactive Map and preserves stage tracking + Bearer headers', () => {
    assert.equal(normalizeAppView('path'), 'map');
    assert.equal(normalizeAppView('lesson-generator'), 'map');
    assert.equal(normalizeAppView('schedule'), 'schedule');
    assert.equal(normalizeAppView('simulator'), 'simulator');

    const sections = buildPersonalizedPathSections({
      targetLevel: 'B1',
      primaryGoal: 'Tech & Job Interviews',
    });
    const b1Unit = sections[2].units[0];
    const completed = [b1Unit.nodes[0].id, b1Unit.nodes[1].id];

    assert.ok(findPathLessonById(sections, b1Unit.nodes[2].id));

    const stage = computeStudentStageSnapshot({
      sections,
      selectedSectionId: 'sec-3',
      selectedUnitId: b1Unit.id,
      targetLevel: 'B1',
      completedLessonIds: completed,
      completedSprintStages: [0, 1, 2],
      focusSkill: 'STAR Behavioral Structure',
      weakCompetency: 'Past Tense Transitions',
      isEs: false,
    });

    assert.equal(stage.sectionNumber, 3);
    assert.equal(stage.lessonNumber, 3);
    assert.equal(stage.completedLessonsCount, 2);
    assert.equal(stage.totalLessonsCount, 20);
    assert.equal(stage.weeklyCompletionPct, 60);
    assert.equal(stage.weakSpot, 'Past Tense Transitions');

    setEphemeralSessionToken('ephemeral_jwt_test_123');
    const authedHeaders = getAuthHeaders({ 'Content-Type': 'application/json' });
    assert.equal(authedHeaders.Authorization, 'Bearer ephemeral_jwt_test_123');

    setEphemeralSessionToken(null);
    const clearedHeaders = getAuthHeaders({ 'Content-Type': 'application/json' });
    assert.equal(clearedHeaders.Authorization, undefined);
  });
});
