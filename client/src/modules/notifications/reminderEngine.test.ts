import { describe, it } from 'node:test';
import assert from 'node:assert';
import { evaluateAutomatedReminders } from './reminderEngine';

describe('Workstream 8: Client Automated Reminder Engine', () => {
  const baseProUser = {
    id: 'usr_1',
    plan: 'pro' as const,
    role: 'student' as const,
    maxWeeklyClasses: 3,
    lastSessionDate: '2026-12-04',
  };

  it('triggers weekend booking reminder on Saturday & Sunday for Pro/Executive users with unbooked slots', () => {
    const saturday = new Date('2026-12-05T15:00:00.000Z'); // Saturday BOT
    const res = evaluateAutomatedReminders({
      user: baseProUser,
      completedStages: [0, 1],
      lastActivityDate: '2026-12-05',
      bookedSlotsNextWeekCount: 1,
      now: saturday,
    });

    const weekend = res.find((r) => r.kind === 'weekend_booking');
    assert.ok(weekend);
    assert.strictEqual(weekend.actionView, 'schedule');
    assert.ok(weekend.bodyEs.includes('2 de 3'));
  });

  it('does not trigger weekend booking reminder on weekdays or when quota is full', () => {
    const monday = new Date('2026-12-07T15:00:00.000Z');
    const mondayRes = evaluateAutomatedReminders({
      user: baseProUser,
      completedStages: [0],
      lastActivityDate: '2026-12-07',
      bookedSlotsNextWeekCount: 0,
      now: monday,
    });
    assert.strictEqual(mondayRes.some((r) => r.kind === 'weekend_booking'), false);

    const sunday = new Date('2026-12-06T15:00:00.000Z');
    const fullQuotaRes = evaluateAutomatedReminders({
      user: baseProUser,
      completedStages: [0],
      lastActivityDate: '2026-12-06',
      bookedSlotsNextWeekCount: 3,
      now: sunday,
    });
    assert.strictEqual(fullQuotaRes.some((r) => r.kind === 'weekend_booking'), false);
  });

  it('generates streak milestone celebration when >= 3 stages done and pending lesson nudges when < 5', () => {
    const tuesday = new Date('2026-12-08T15:00:00.000Z');
    const res = evaluateAutomatedReminders({
      user: baseProUser,
      completedStages: [0, 1, 2],
      lastActivityDate: '2026-12-08',
      bookedSlotsNextWeekCount: 3,
      now: tuesday,
    });

    assert.ok(res.some((r) => r.kind === 'streak_milestone' && r.titleEs.includes('3 días')));
    const lesson = res.find((r) => r.kind === 'pending_lesson');
    assert.ok(lesson);
    assert.ok(lesson.titleEs.includes('D4'));
  });
});
