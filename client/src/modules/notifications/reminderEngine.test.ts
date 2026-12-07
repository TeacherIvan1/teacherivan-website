import { describe, it } from 'node:test';
import assert from 'node:assert';
import { evaluateAutomatedReminders } from './reminderEngine';
import {
  setupMobileAutoNotificationPrompt,
  MOBILE_NOTIF_PROMPT_KEY,
} from './mobileNotificationAutoPrompt';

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
    assert.strictEqual(lesson.actionView, 'map');
    assert.ok(lesson.titleEs.includes('D4'));
    assert.strictEqual(res.some((r) => (r.actionView as string) === 'lesson-generator' || (r.actionView as string) === 'path'), false);
  });
});

describe('Mobile Auto Browser Notification Prompt', () => {
  it('requests permission automatically on mobile when default and avoids repeat loops', async () => {
    const prevWindow = (globalThis as any).window;
    const prevSessionStorage = (globalThis as any).sessionStorage;

    const storageMap = new Map<string, string>();
    const listeners = new Map<string, Array<() => void>>();
    let requestedCount = 0;

    (globalThis as any).sessionStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => storageMap.set(k, v),
      removeItem: (k: string) => storageMap.delete(k),
    };

    try {
      // 1. Mobile + 'default' -> binds gesture listeners and fires once on first interaction
      (globalThis as any).window = {
        innerWidth: 390,
        Notification: { permission: 'default' },
        addEventListener: (evt: string, fn: () => void) => {
          listeners.set(evt, [...(listeners.get(evt) || []), fn]);
        },
        removeEventListener: (evt: string, fn: () => void) => {
          listeners.set(evt, (listeners.get(evt) || []).filter((f) => f !== fn));
        },
      };

      const cleanup1 = setupMobileAutoNotificationPrompt(async () => {
        requestedCount += 1;
        return true;
      });
      const clickHandlers = listeners.get('click') || [];
      assert.strictEqual(clickHandlers.length, 1);
      clickHandlers[0]();
      cleanup1();
      assert.strictEqual(requestedCount, 1);
      assert.strictEqual(storageMap.get(MOBILE_NOTIF_PROMPT_KEY), '1');

      // 2. Subsequent mount in same session does NOT loop
      const cleanup2 = setupMobileAutoNotificationPrompt(async () => {
        requestedCount += 1;
        return true;
      });
      cleanup2();
      assert.strictEqual(requestedCount, 1);

      // 3. Denied permission never prompts
      storageMap.clear();
      (globalThis as any).window.Notification.permission = 'denied';
      let syncedDenied: boolean | undefined;
      setupMobileAutoNotificationPrompt(
        async () => {
          requestedCount += 1;
          return false;
        },
        (granted) => {
          syncedDenied = granted;
        }
      );
      assert.strictEqual(requestedCount, 1);
      assert.strictEqual(syncedDenied, false);
    } finally {
      (globalThis as any).window = prevWindow;
      (globalThis as any).sessionStorage = prevSessionStorage;
    }
  });
});
