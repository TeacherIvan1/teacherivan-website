import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  PRIMARY_GOALS,
  FOCUS_SKILLS,
  translatePrimaryGoal,
  translateFocusSkill,
  translateCountry,
} from './goalLabels';
import { buildClientLearningMap } from '../curriculum/learningMapBuilder';

describe('Workstream 2 & 5: Goal Translations & Interactive Learning Map', () => {
  it('translates all primary goals and focus skills cleanly to neutral Spanish with zero English leaks', () => {
    for (const goal of PRIMARY_GOALS) {
      const es = translatePrimaryGoal(goal, 'es');
      assert.ok(es.length > 5);
      assert.notStrictEqual(es, goal);
    }
    for (const skill of FOCUS_SKILLS) {
      const es = translateFocusSkill(skill, 'es');
      assert.ok(es.length > 5);
      assert.notStrictEqual(es, skill);
    }
    assert.strictEqual(translateCountry('Spain', 'es'), 'España (ES)');
    assert.strictEqual(translateCountry('USA', 'es'), 'Estados Unidos (US)');
  });

  it('builds a 4-week interactive learning map reflecting plan tier and completed progress', () => {
    const weeks = buildClientLearningMap({
      targetLevel: 'B2',
      primaryGoal: 'Tech & Job Interviews',
      focusSkill: 'Speaking Fluency & Pronunciation',
      personalObjective: 'Lead backend architecture reviews',
      plan: 'pro',
      completedStages: [0, 1, 2, 3, 4],
    });

    assert.strictEqual(weeks.length, 4);
    assert.strictEqual(weeks[0].status, 'completed');
    assert.strictEqual(weeks[1].status, 'current');
    assert.strictEqual(weeks[2].status, 'upcoming');
    assert.ok(weeks[1].activities.some((a) => a.actionView === 'schedule'));
    assert.ok(weeks[1].activities.some((a) => a.actionView === 'map'));
    assert.strictEqual(weeks.some((w) => w.activities.some((a) => (a.actionView as string) === 'lesson-generator')), false);
  });
});
