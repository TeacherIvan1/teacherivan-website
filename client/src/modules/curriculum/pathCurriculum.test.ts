import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  GOAL_TRACKS,
  WEEKDAY_SCHEDULE,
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
import { getMascotAlt, getMascotAssetUrl } from '../../config/mascotAssets';

function collectCodeFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectCodeFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
      acc.push(full);
    }
  }
  return acc;
}

describe('8-Week × 5-Day Curriculum Architecture & Canonical Mascot Models', () => {
  it('builds all 5 Goal Tracks with 8 Weekly Sections x 5 Mon-Fri Units x 5 Lessons x 5 Exercises (200 lessons & 1,000 exercises/goal) with Humanizer copy and neutral LATAM tuteo', () => {
    const forbiddenVoseo = /\b(hablá|probá|tenés|podés|vos|sos|elegí|agendá)\b/i;
    const forbiddenHumanizerTells = /[\u2014\u2013\u2018\u2019\u201C\u201D]|\b(let's dive|dive straight into|here's the thing|pivotal|tapestry)\b/i;
    const expectedDays = WEEKDAY_SCHEDULE.map((w) => w.dayOfWeek);

    for (const track of GOAL_TRACKS) {
      const sections = buildPersonalizedPathSections({
        targetLevel: 'B1',
        primaryGoal: track.primaryGoalLabel,
        focusSkill: 'Speaking Fluency & Pronunciation',
        personalObjective: 'Communicate clearly under real-world pressure',
      });

      assert.equal(sections.length, 8, `${track.key} must have exactly 8 Weekly Sections`);
      assert.deepEqual(
        sections.map((s) => s.weekNumber),
        [1, 2, 3, 4, 5, 6, 7, 8]
      );
      assert.equal(getDefaultSectionIdForBand(sections, 'B1'), 'week-1');

      const seenUnitTitles = new Set<string>();
      const seenUnitTargets = new Set<string>();
      let totalGoalUnits = 0;

      for (const section of sections) {
        assert.equal(section.units.length, 5, `${track.key} week-${section.weekNumber} must have 5 Mon–Fri units`);
        assert.deepEqual(
          section.units.map((u) => u.dayOfWeek),
          expectedDays,
          `${track.key} week-${section.weekNumber} must match Monday–Friday order`
        );
        assert.equal(forbiddenVoseo.test(section.titleEs), false, `Voseo leak in ${track.key} ${section.id}`);
        assert.equal(forbiddenVoseo.test(section.milestoneEs), false, `Voseo leak in ${track.key} ${section.id} milestone`);
        assert.equal(
          forbiddenHumanizerTells.test(`${section.titleEn} ${section.titleEs} ${section.milestoneEn} ${section.milestoneEs}`),
          false,
          `Humanizer tell in ${track.key} ${section.id}`
        );

        const seenWeekPrompts = new Set<string>();
        const seenWeekAnswers = new Set<string>();
        const seenWeekPairs = new Set<string>();

        for (const unit of section.units) {
          totalGoalUnits += 1;
          assert.ok(unit.dayLabelEn.length > 0);
          assert.ok(unit.dayLabelEs.length > 0);
          assert.equal(
            seenUnitTitles.has(unit.titleEn),
            false,
            `Duplicate unit title inside ${track.key}: ${unit.titleEn}`
          );
          seenUnitTitles.add(unit.titleEn);

          assert.equal(
            seenUnitTargets.has(unit.canDoEn),
            false,
            `Duplicate unit target inside ${track.key}: ${unit.canDoEn}`
          );
          seenUnitTargets.add(unit.canDoEn);

          assert.equal(unit.guidebook.keyPhrases.length, 4);
          assert.equal(unit.guidebook.grammarTips.length, 2);
          assert.equal(unit.nodes.length, 5, `${unit.id} must have 5 daily lessons`);
          assert.deepEqual(
            unit.nodes.map((n) => n.pedagogicalRole),
            ['foundation', 'collocations', 'applied', 'production', 'simulation']
          );

          assert.equal(forbiddenVoseo.test(unit.titleEs), false, `Voseo leak in ${unit.id} titleEs`);
          assert.equal(forbiddenVoseo.test(unit.canDoEs), false, `Voseo leak in ${unit.id} canDoEs`);
          assert.equal(/recasting/i.test(unit.canDoEs), false, `Recasting jargon in ${unit.id}`);
          assert.equal(
            forbiddenHumanizerTells.test(`${unit.titleEn} ${unit.titleEs} ${unit.canDoEn} ${unit.canDoEs}`),
            false,
            `Humanizer tell in ${unit.id}`
          );

          for (const tip of unit.guidebook.grammarTips) {
            assert.equal(forbiddenVoseo.test(tip.titleEs), false, `Voseo leak in ${unit.id} tip title`);
            assert.equal(forbiddenVoseo.test(tip.bodyEs), false, `Voseo leak in ${unit.id} tip body`);
            assert.equal(
              forbiddenHumanizerTells.test(`${tip.titleEn} ${tip.titleEs} ${tip.bodyEn} ${tip.bodyEs}`),
              false,
              `Humanizer tell in ${unit.id} guidebook tip`
            );
          }

          for (const node of unit.nodes) {
            assert.equal(node.exercises.length, 5, `${node.id} must have exactly 5 exercises`);
            assert.equal(forbiddenVoseo.test(node.titleEs), false, `Voseo leak in ${node.id} title`);
            assert.equal(forbiddenVoseo.test(node.subtitleEs), false, `Voseo leak in ${node.id} subtitle`);
            assert.equal(
              forbiddenHumanizerTells.test(`${node.titleEn} ${node.titleEs} ${node.subtitleEn} ${node.subtitleEs}`),
              false,
              `Humanizer tell in ${node.id}`
            );

            for (const ex of node.exercises) {
              const normPrompt = ex.promptEn.trim().toLowerCase();
              assert.equal(
                seenWeekPrompts.has(normPrompt),
                false,
                `Duplicate prompt inside ${track.key} week-${section.weekNumber}: ${ex.promptEn}`
              );
              seenWeekPrompts.add(normPrompt);

              if (ex.correctAnswer) {
                const normAns = ex.correctAnswer.trim().toLowerCase();
                assert.equal(
                  seenWeekAnswers.has(normAns),
                  false,
                  `Duplicate correctAnswer inside ${track.key} week-${section.weekNumber}: ${ex.correctAnswer}`
                );
                seenWeekAnswers.add(normAns);
              }

              if (ex.pairs && ex.pairs.length > 0) {
                const pairSig = ex.pairs.map((p) => `${p.left}=>${p.right}`).join('|');
                assert.equal(
                  seenWeekPairs.has(pairSig),
                  false,
                  `Duplicate matching pairs inside ${track.key} week-${section.weekNumber}`
                );
                seenWeekPairs.add(pairSig);
              }

              assert.equal(forbiddenVoseo.test(ex.promptEs), false, `Voseo leak in ${ex.id}`);
              assert.equal(forbiddenVoseo.test(ex.explanationEs), false, `Voseo leak in ${ex.id} explain`);
              assert.equal(/recasting/i.test(ex.promptEs), false, `Recasting jargon in ${ex.id}`);
              assert.equal(/recasting/i.test(ex.explanationEs), false, `Recasting jargon in ${ex.id} explain`);
              assert.equal(/[\[\]]/.test(ex.promptEn), false, `Bracket tag leak in ${ex.id} promptEn: ${ex.promptEn}`);
              assert.equal(/[\[\]]/.test(ex.promptEs), false, `Bracket tag leak in ${ex.id} promptEs: ${ex.promptEs}`);
              assert.equal(/Goal tie-in:|Conéctalo con tu meta:|Reto Oral \(/i.test(ex.promptEn + ex.promptEs), false, `Meta-prompt leak in ${ex.id}`);
              assert.equal(/"[^"]*"[^"]*"/.test(ex.promptEn) || /"[^"]*"[^"]*"/.test(ex.promptEs), false, `Nested double-quote artifact in ${ex.id}`);
              assert.equal(
                forbiddenHumanizerTells.test(`${ex.promptEn} ${ex.promptEs} ${ex.explanationEn} ${ex.explanationEs}`),
                false,
                `Humanizer tell in ${ex.id}`
              );
            }
          }
        }
      }

      assert.equal(totalGoalUnits, 40, `${track.key} must compile exactly 40 daily units`);
    }

    const crossGoalHit = findLessonAcrossAllGoalPaths('ielts-prep-week-3-wed-n-5-simulation');
    assert.ok(crossGoalHit);
    assert.equal(crossGoalHit?.weekNumber, 3);
    assert.equal(crossGoalHit?.dayOfWeek, 'Wednesday');
    assert.equal(crossGoalHit?.exercises.length, 5);

    const legacyCrossGoalHit = findLessonAcrossAllGoalPaths('ielts-prep-week-3-wed-n-3-simulation');
    assert.ok(legacyCrossGoalHit);
    assert.equal(legacyCrossGoalHit?.id, 'ielts-prep-week-3-wed-n-5-simulation');
  });

  it('delivers level-accurate A1/A2/B1 audited units with concrete situations, oral goals, brief dialogues, and no false errors', () => {
    const fluency = buildPersonalizedPathSections({
      targetLevel: 'A2',
      primaryGoal: 'Daily Conversational Fluency',
    });

    const auditedUnits = [
      { weekIdx: 0, dayIdx: 0 }, // W1 Mon (A1)
      { weekIdx: 0, dayIdx: 1 }, // W1 Tue (A1)
      { weekIdx: 0, dayIdx: 3 }, // W1 Thu (A1)
      { weekIdx: 0, dayIdx: 4 }, // W1 Fri (A1)
      { weekIdx: 1, dayIdx: 0 }, // W2 Mon (A2)
      { weekIdx: 1, dayIdx: 3 }, // W2 Thu (A2)
      { weekIdx: 2, dayIdx: 2 }, // W3 Wed (A2 Hotel)
      { weekIdx: 3, dayIdx: 1 }, // W4 Tue (B1)
    ];

    for (const ref of auditedUnits) {
      const unit = fluency[ref.weekIdx].units[ref.dayIdx];
      assert.ok(unit.situationEs && unit.situationEs.length > 10, `${unit.id} missing situationEs`);
      assert.ok(unit.oralObjectiveEs && unit.oralObjectiveEs.length > 10, `${unit.id} missing oralObjectiveEs`);
      assert.ok(unit.miniDialogue && unit.miniDialogue.length >= 3, `${unit.id} missing brief dialogue`);
      assert.ok(unit.nodes[0].situationEs && unit.nodes[4].miniDialogue?.length, `${unit.id} must propagate context to nodes`);
      // Lesson 5 ex-4 uses conversational dialogue reuse pairs instead of raw IPA phonetic matching
      assert.equal(
        unit.nodes[4].exercises[3].pairs?.some((p) => p.right.startsWith('/')),
        false,
        `${unit.id} L5-ex4 should reuse conversational dialogue turns`
      );
    }

    const hotelUnit = fluency[2].units[2];
    assert.equal(hotelUnit.nodes[0].voiceScenarioPreset, 'hotel-checkin');
    assert.ok(hotelUnit.miniDialogue?.some((t) => t.textEn.includes('after eight')));

    const firstFourWeeksJson = JSON.stringify(fluency.slice(0, 4));
    assert.equal(firstFourWeeksJson.includes('Usually I drink tea before breakfast.'), false);
    assert.equal(firstFourWeeksJson.includes("never 'The AC doesn't work right now'"), false);
    assert.equal(firstFourWeeksJson.includes('Can we reschedule the call for next Monday at 3?'), false);
    assert.equal(firstFourWeeksJson.includes('have been living in La Paz since June'), false);
  });

  it('standardizes canonical Golden Retriever Ivan & Tabby Kitten Emma mascot assets with zero stale human chibi paths', () => {
    assert.ok(getMascotAssetUrl('teacher-ivan').startsWith('/assets/teacher-ivan-rig.svg?v='));
    assert.ok(getMascotAssetUrl('emma').startsWith('/assets/emma-rig.svg?v='));
    assert.ok(getMascotAlt('teacher-ivan').includes('Golden Retriever'));
    assert.ok(getMascotAlt('emma').includes('Tabby Kitten'));

    const clientRoot = path.resolve(process.cwd());
    const publicAssetsDir = path.join(clientRoot, 'public', 'assets');
    assert.equal(
      fs.existsSync(path.join(publicAssetsDir, 'characters')),
      false,
      'Obsolete public/assets/characters directory must be removed'
    );

    const svgFiles = [
      { file: 'teacher-ivan-rig.svg', expected: 'Golden Retriever' },
      { file: 'teacher-ivan.svg', expected: 'Golden Retriever' },
      { file: 'emma-rig.svg', expected: 'Tabby Kitten' },
      { file: 'emma.svg', expected: 'Tabby Kitten' },
    ];
    for (const item of svgFiles) {
      const content = fs.readFileSync(path.join(publicAssetsDir, item.file), 'utf8');
      assert.ok(content.includes(item.expected), `${item.file} must contain ${item.expected}`);
      assert.equal(content.includes('Chibi Teacher Ivan'), false, `${item.file} contains old human Ivan`);
      assert.equal(content.includes('emmaSkin'), false, `${item.file} contains old human Emma`);
    }

    const codeFiles = collectCodeFiles(path.join(clientRoot, 'src'));
    for (const codeFile of codeFiles) {
      if (codeFile.endsWith(`${path.sep}mascotAssets.ts`)) continue;
      const src = fs.readFileSync(codeFile, 'utf8');
      assert.equal(
        src.includes('/assets/characters/'),
        false,
        `${codeFile} must not reference obsolete /assets/characters/`
      );
      assert.equal(
        /\/assets\/teacher-ivan\.svg/.test(src),
        false,
        `${codeFile} must use canonical mascotAssets instead of /assets/teacher-ivan.svg`
      );
      assert.equal(
        /\/assets\/emma\.svg/.test(src),
        false,
        `${codeFile} must use canonical mascotAssets instead of /assets/emma.svg`
      );
    }
  });

  it('maps Teacher Ivan to Achird and Emma to Sulafat and handles unavailable voice audio without robotic SpeechSynthesis', async () => {
    assert.equal(getPersonaVoiceName('teacher-ivan'), 'Achird');
    assert.equal(getPersonaVoiceName('emma'), 'Sulafat');

    const isolatedPlayer = new PersonaVoicePlayer();
    const ok = await isolatedPlayer.speak('Hello from Sucre!', 'emma');
    assert.equal(ok, false);

    const st = isolatedPlayer.getState();
    assert.equal(st.status, 'error');
    assert.equal(st.activePersona, 'emma');
    assert.ok(st.errorMessageEs?.includes('Emma'));
    assert.ok(st.errorMessageEn?.includes('Emma'));

    // Rapid repeated clicks: superseding click cancels cleanly without unhandled rejection,
    // and identical concurrent clicks deduplicate cleanly.
    const sameFirst = isolatedPlayer.speak('Good morning', 'teacher-ivan');
    const sameSecond = isolatedPlayer.speak('Good morning', 'teacher-ivan');
    assert.equal(sameFirst, sameSecond);
    await sameFirst;

    const p1 = isolatedPlayer.speak('First rapid phrase', 'teacher-ivan');
    const p2 = isolatedPlayer.speak('Second superseding phrase', 'emma');
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1, false);
    assert.equal(r2, false);
    assert.equal(isolatedPlayer.getState().activePersona, 'emma');
    isolatedPlayer.disconnect();
  });

  it('tracks 8-Week × 5-Day stage snapshots cleanly and gracefully handles legacy stored section IDs', () => {
    assert.equal(normalizeAppView('path'), 'map');
    assert.equal(normalizeAppView('lesson-generator'), 'map');
    assert.equal(normalizeAppView('schedule'), 'schedule');
    assert.equal(normalizeAppView('simulator'), 'simulator');

    const sections = buildPersonalizedPathSections({
      targetLevel: 'B1',
      primaryGoal: 'Tech & Job Interviews',
    });

    // Complete all 5 lessons of Week 3 Wednesday
    const week3Wed = sections[2].units[2];
    assert.equal(week3Wed.dayOfWeek, 'Wednesday');
    const completed = week3Wed.nodes.map((n) => n.id);
    assert.ok(findPathLessonById(sections, week3Wed.nodes[4].id));

    const stage = computeStudentStageSnapshot({
      sections,
      selectedSectionId: 'week-3',
      selectedUnitId: week3Wed.id,
      targetLevel: 'B1',
      completedLessonIds: completed,
      completedSprintStages: [0],
      focusSkill: 'STAR Behavioral Structure',
      weakCompetency: 'Past Tense Transitions',
      isEs: false,
    });

    assert.equal(stage.sectionNumber, 3);
    assert.equal(stage.unitNumber, 3);
    assert.equal(stage.dayOfWeek, 'Wednesday');
    assert.equal(stage.dayLabelEn, 'Wednesday');
    assert.equal(stage.completedLessonsCount, 5);
    assert.equal(stage.totalLessonsCount, 200);
    assert.equal(stage.completedUnitsCount, 1);
    assert.equal(stage.totalUnitsCount, 40);
    assert.equal(stage.weeklyCompletionPct, 20);
    assert.equal(stage.weakSpot, 'Past Tense Transitions');

    // Legacy sec-3 localStorage fallback resolves cleanly to week-1 without error
    const fallbackStage = computeStudentStageSnapshot({
      sections,
      selectedSectionId: 'sec-3',
      selectedUnitId: 'sec-3-u-1',
      targetLevel: 'B1',
      completedLessonIds: [],
      isEs: true,
    });
    assert.equal(fallbackStage.sectionNumber, 1);
    assert.equal(fallbackStage.unitNumber, 1);
    assert.equal(fallbackStage.dayOfWeek, 'Monday');

    setEphemeralSessionToken('ephemeral_jwt_test_123');
    const authedHeaders = getAuthHeaders({ 'Content-Type': 'application/json' });
    assert.equal(authedHeaders.Authorization, 'Bearer ephemeral_jwt_test_123');

    setEphemeralSessionToken(null);
    const clearedHeaders = getAuthHeaders({ 'Content-Type': 'application/json' });
    assert.equal(clearedHeaders.Authorization, undefined);
  });
});
