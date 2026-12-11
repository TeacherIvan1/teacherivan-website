import crypto from 'node:crypto';

export const MAX_GUEST_DAILY_ATTEMPTS = 5;

export interface DailyQuotaSnapshot {
  scope: 'guest' | 'free' | 'unlimited';
  used: number;
  max: number;
  remaining: number | 'unlimited';
  resetAtIso: string;
}

export function getUtcDateKey(now: Date = new Date()): string {
  return now.toISOString().split('T')[0];
}

export function getNextUtcResetIso(now: Date = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0));
  return next.toISOString();
}

export function hashGuestKey(rawIdentifier: string): string {
  return crypto
    .createHash('sha256')
    .update(rawIdentifier || 'guest:unknown')
    .digest('hex')
    .slice(0, 24);
}

class GuestQuotaStore {
  private entries = new Map<string, { dateKey: string; used: number }>();

  private pruneOldDays(todayKey: string): void {
    for (const [k, v] of this.entries) {
      if (v.dateKey !== todayKey) {
        this.entries.delete(k);
      }
    }
  }

  public getQuota(rawIdentifier: string, now: Date = new Date()): DailyQuotaSnapshot {
    const todayKey = getUtcDateKey(now);
    const key = hashGuestKey(rawIdentifier);
    const entry = this.entries.get(key);
    const used = entry && entry.dateKey === todayKey ? entry.used : 0;
    return {
      scope: 'guest',
      used,
      max: MAX_GUEST_DAILY_ATTEMPTS,
      remaining: Math.max(0, MAX_GUEST_DAILY_ATTEMPTS - used),
      resetAtIso: getNextUtcResetIso(now),
    };
  }

  public consume(
    rawIdentifier: string,
    now: Date = new Date()
  ): { allowed: boolean; quota: DailyQuotaSnapshot } {
    const todayKey = getUtcDateKey(now);
    this.pruneOldDays(todayKey);
    const key = hashGuestKey(rawIdentifier);
    const entry = this.entries.get(key);
    const currentUsed = entry && entry.dateKey === todayKey ? entry.used : 0;

    if (currentUsed >= MAX_GUEST_DAILY_ATTEMPTS) {
      return {
        allowed: false,
        quota: {
          scope: 'guest',
          used: currentUsed,
          max: MAX_GUEST_DAILY_ATTEMPTS,
          remaining: 0,
          resetAtIso: getNextUtcResetIso(now),
        },
      };
    }

    const nextUsed = currentUsed + 1;
    this.entries.set(key, { dateKey: todayKey, used: nextUsed });
    return {
      allowed: true,
      quota: {
        scope: 'guest',
        used: nextUsed,
        max: MAX_GUEST_DAILY_ATTEMPTS,
        remaining: Math.max(0, MAX_GUEST_DAILY_ATTEMPTS - nextUsed),
        resetAtIso: getNextUtcResetIso(now),
      },
    };
  }

  public resetForTests(): void {
    this.entries.clear();
  }
}

export const guestQuotaStore = new GuestQuotaStore();
