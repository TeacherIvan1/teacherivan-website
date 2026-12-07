import { create } from 'zustand';
import { getApiUrl } from '../../config/api';
import { authFetch } from '../auth/authHeaders';
import type { UserProfile } from '../auth/types';
import { getStudentBookingsCache } from '../auth/vaultSync';
import { evaluateAutomatedReminders, type EvaluatedReminder } from './reminderEngine';

export type NotificationActionView = 'map' | 'simulator' | 'schedule' | '';

function normalizeNotificationActionView(raw: unknown): NotificationActionView {
  if (raw === 'path' || raw === 'lesson-generator') return 'map';
  if (raw === 'map' || raw === 'simulator' || raw === 'schedule') return raw;
  return '';
}

export interface AppNotification {
  id: string;
  source: 'admin_push' | 'automated_reminder';
  kind?: EvaluatedReminder['kind'] | 'announcement';
  priority: 'high' | 'normal';
  titleEs: string;
  titleEn: string;
  bodyEs: string;
  bodyEn: string;
  actionView?: NotificationActionView;
  createdAt: string;
  read: boolean;
}

interface NotificationPrefs {
  remindersEnabled: boolean;
  browserPushEnabled: boolean;
}

interface NotificationState {
  notifications: AppNotification[];
  readIds: string[];
  dismissedIds: string[];
  seenToastIds: string[];
  activeToast: AppNotification | null;
  isCenterOpen: boolean;
  isLoading: boolean;
  prefs: NotificationPrefs;

  setCenterOpen: (open: boolean) => void;
  toggleCenter: () => void;
  dismissToast: () => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  dismissNotification: (id: string) => void;
  toggleRemindersEnabled: () => void;
  syncBrowserPermission: (granted: boolean) => void;
  requestBrowserNotifications: () => Promise<boolean>;
  refreshNotifications: (params: {
    user: UserProfile | null;
    completedStages: number[];
    lastActivityDate: string | null;
    allowToast?: boolean;
  }) => Promise<void>;
}

const READ_KEY = 'ti_notif_read_ids';
const DISMISSED_KEY = 'ti_notif_dismissed_ids';
const SEEN_TOAST_KEY = 'ti_notif_seen_toasts';
const PREFS_KEY = 'ti_notif_prefs';

function loadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {}
}

function getInitialPrefs(): NotificationPrefs {
  const loaded = loadJson<NotificationPrefs>(PREFS_KEY, {
    remindersEnabled: true,
    browserPushEnabled: false,
  });
  if (typeof window !== 'undefined' && 'Notification' in window && window.Notification) {
    return {
      ...loaded,
      browserPushEnabled: window.Notification.permission === 'granted',
    };
  }
  return loaded;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  readIds: loadJson<string[]>(READ_KEY, []),
  dismissedIds: loadJson<string[]>(DISMISSED_KEY, []),
  seenToastIds: loadJson<string[]>(SEEN_TOAST_KEY, []),
  activeToast: null,
  isCenterOpen: false,
  isLoading: false,
  prefs: getInitialPrefs(),

  setCenterOpen: (open) => set({ isCenterOpen: open }),
  toggleCenter: () => set((s) => ({ isCenterOpen: !s.isCenterOpen })),
  dismissToast: () => set({ activeToast: null }),

  markRead: (id) => {
    const nextRead = Array.from(new Set([...get().readIds, id])).slice(-200);
    saveJson(READ_KEY, nextRead);
    set((s) => ({
      readIds: nextRead,
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
    if (id.startsWith('push_') && typeof fetch === 'function') {
      authFetch(getApiUrl(`/api/notifications/${encodeURIComponent(id)}/read`), {
        method: 'POST',
      }).catch(() => {});
    }
  },

  markAllRead: () => {
    const currentNotifications = get().notifications;
    const ids = currentNotifications.map((n) => n.id);
    const nextRead = Array.from(new Set([...get().readIds, ...ids])).slice(-200);
    saveJson(READ_KEY, nextRead);
    set((s) => ({
      readIds: nextRead,
      notifications: s.notifications.map((n) => ({ ...n, read: true })),
    }));
    if (typeof fetch === 'function') {
      for (const n of currentNotifications) {
        if (!n.read && n.id.startsWith('push_')) {
          authFetch(getApiUrl(`/api/notifications/${encodeURIComponent(n.id)}/read`), {
            method: 'POST',
          }).catch(() => {});
        }
      }
    }
  },

  dismissNotification: (id) => {
    const nextDismissed = Array.from(new Set([...get().dismissedIds, id])).slice(-200);
    saveJson(DISMISSED_KEY, nextDismissed);
    set((s) => ({
      dismissedIds: nextDismissed,
      notifications: s.notifications.filter((n) => n.id !== id),
      activeToast: s.activeToast?.id === id ? null : s.activeToast,
    }));
  },

  toggleRemindersEnabled: () => {
    const nextPrefs = { ...get().prefs, remindersEnabled: !get().prefs.remindersEnabled };
    saveJson(PREFS_KEY, nextPrefs);
    set({ prefs: nextPrefs });
  },

  syncBrowserPermission: (granted) => {
    if (get().prefs.browserPushEnabled === granted) return;
    const nextPrefs = { ...get().prefs, browserPushEnabled: granted };
    saveJson(PREFS_KEY, nextPrefs);
    set({ prefs: nextPrefs });
  },

  requestBrowserNotifications: async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    try {
      const permission = await window.Notification.requestPermission();
      const enabled = permission === 'granted';
      const nextPrefs = { ...get().prefs, browserPushEnabled: enabled };
      saveJson(PREFS_KEY, nextPrefs);
      set({ prefs: nextPrefs });
      return enabled;
    } catch {
      return false;
    }
  },

  refreshNotifications: async ({ user, completedStages, lastActivityDate, allowToast = false }) => {
    if (!user) {
      set({ notifications: [], activeToast: null });
      return;
    }

    const { readIds, dismissedIds, seenToastIds, prefs } = get();
    const readSet = new Set(readIds);
    const dismissedSet = new Set(dismissedIds);

    // 1. Fetch persisted Admin Push announcements & server reminders
    let serverPushes: AppNotification[] = [];
    try {
      const res = await authFetch(getApiUrl('/api/notifications/me'), {
        method: 'GET',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications)) {
          serverPushes = data.notifications
            .filter((p: any) => p && p.id && !dismissedSet.has(p.id))
            .map((p: any) => ({
              id: p.id,
              source: 'admin_push' as const,
              kind: 'announcement' as const,
              priority: 'high' as const,
              titleEs: p.title,
              titleEn: p.title,
              bodyEs: p.body,
              bodyEn: p.body,
              actionView: normalizeNotificationActionView(p.actionView),
              createdAt: p.createdAt,
              read: Boolean(p.read) || readSet.has(p.id),
            }));
        }
      }
    } catch {
      // Non-blocking on offline or server wakeup
    }

    // 2. Evaluate Automated Reminders (Streaks, Pending Lessons, Weekend Bookings)
    let autoItems: AppNotification[] = [];
    if (prefs.remindersEnabled) {
      const cachedBookings = getStudentBookingsCache();
      const normEmail = (user.email || '').toLowerCase().trim();
      const now = new Date();
      const boliviaMs = now.getTime() - 4 * 60 * 60 * 1000;
      const bot = new Date(boliviaMs);
      const dayOfWeek = bot.getUTCDay();
      const daysUntilMonday = dayOfWeek === 6 ? 2 : dayOfWeek === 0 ? 1 : (8 - dayOfWeek);
      const monday = new Date(Date.UTC(bot.getUTCFullYear(), bot.getUTCMonth(), bot.getUTCDate() + daysUntilMonday));
      const friday = new Date(monday.getTime() + 4 * 24 * 60 * 60 * 1000);
      const monIso = monday.toISOString().split('T')[0];
      const friIso = friday.toISOString().split('T')[0];

      const nextWeekBookings = cachedBookings.filter(
        (b) =>
          (b.studentId === user.id || b.studentEmail.toLowerCase().trim() === normEmail) &&
          b.date >= monIso &&
          b.date <= friIso
      ).length;

      const evaluated = evaluateAutomatedReminders({
        user,
        completedStages,
        lastActivityDate,
        bookedSlotsNextWeekCount: nextWeekBookings,
        now,
      });

      autoItems = evaluated
        .filter((r) => !dismissedSet.has(r.id))
        .map((r) => ({
          id: r.id,
          source: 'automated_reminder' as const,
          kind: r.kind,
          priority: r.priority,
          titleEs: r.titleEs,
          titleEn: r.titleEn,
          bodyEs: r.bodyEs,
          bodyEn: r.bodyEn,
          actionView: r.actionView,
          createdAt: r.createdAt,
          read: readSet.has(r.id),
        }));
    }

    const merged = [...serverPushes, ...autoItems];

    // Toast only newly arrived unread admin push announcements after initial boot
    if (allowToast) {
      const unseenAdminPush = serverPushes.find((n) => !n.read && !seenToastIds.includes(n.id));
      if (unseenAdminPush) {
        const nextSeen = Array.from(new Set([...seenToastIds, unseenAdminPush.id])).slice(-100);
        saveJson(SEEN_TOAST_KEY, nextSeen);
        set({ notifications: merged, seenToastIds: nextSeen, activeToast: unseenAdminPush });

        if (
          prefs.browserPushEnabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted'
        ) {
          try {
            const isEsLocale =
              typeof document !== 'undefined' && document.documentElement.lang === 'es';
            new window.Notification(
              isEsLocale ? unseenAdminPush.titleEs : unseenAdminPush.titleEn,
              { body: isEsLocale ? unseenAdminPush.bodyEs : unseenAdminPush.bodyEn }
            );
          } catch {}
        }
        return;
      }
    }

    set({ notifications: merged });
  },
}));
