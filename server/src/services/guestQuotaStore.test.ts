import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  MAX_GUEST_DAILY_ATTEMPTS,
  guestQuotaStore,
} from './guestQuotaStore.js';

describe('GuestQuotaStore - Daily Guest Attempts & UTC Reset', () => {
  beforeEach(() => {
    guestQuotaStore.resetForTests();
  });

  it('counts down accurately from 5 to 0 and rejects exhausted guests with resetAtIso', () => {
    const key = '203.0.113.10';
    const dayOne = new Date('2026-12-11T15:00:00.000Z');

    const initial = guestQuotaStore.getQuota(key, dayOne);
    assert.strictEqual(initial.scope, 'guest');
    assert.strictEqual(initial.max, MAX_GUEST_DAILY_ATTEMPTS);
    assert.strictEqual(initial.used, 0);
    assert.strictEqual(initial.remaining, 5);
    assert.strictEqual(initial.resetAtIso, '2026-12-12T00:00:00.000Z');

    for (let i = 1; i <= 5; i++) {
      const res = guestQuotaStore.consume(key, dayOne);
      assert.strictEqual(res.allowed, true);
      assert.strictEqual(res.quota.used, i);
      assert.strictEqual(res.quota.remaining, 5 - i);
    }

    const blocked = guestQuotaStore.consume(key, dayOne);
    assert.strictEqual(blocked.allowed, false);
    assert.strictEqual(blocked.quota.remaining, 0);
    assert.strictEqual(blocked.quota.used, 5);
  });

  it('resets guest quota cleanly across UTC day boundaries', () => {
    const key = '203.0.113.11';
    const dayOne = new Date('2026-12-11T23:55:00.000Z');
    const dayTwo = new Date('2026-12-12T00:05:00.000Z');

    for (let i = 0; i < 5; i++) {
      assert.strictEqual(guestQuotaStore.consume(key, dayOne).allowed, true);
    }
    assert.strictEqual(guestQuotaStore.consume(key, dayOne).allowed, false);

    const nextDayStatus = guestQuotaStore.getQuota(key, dayTwo);
    assert.strictEqual(nextDayStatus.used, 0);
    assert.strictEqual(nextDayStatus.remaining, 5);
    assert.strictEqual(nextDayStatus.resetAtIso, '2026-12-13T00:00:00.000Z');

    const nextConsume = guestQuotaStore.consume(key, dayTwo);
    assert.strictEqual(nextConsume.allowed, true);
    assert.strictEqual(nextConsume.quota.remaining, 4);
  });
});
