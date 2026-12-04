import type { UserProfile } from '../auth/types';

export type ReminderKind = 'streak_risk' | 'streak_milestone' | 'pending_lesson' | 'weekend_booking';

export interface EvaluatedReminder {
  id: string;
  kind: ReminderKind;
  priority: 'high' | 'normal';
  titleEs: string;
  titleEn: string;
  bodyEs: string;
  bodyEn: string;
  actionView: 'path' | 'simulator' | 'lesson-generator' | 'schedule';
  createdAt: string;
}

export interface ReminderEvaluationInput {
  user: Pick<UserProfile, 'id' | 'plan' | 'role' | 'maxWeeklyClasses' | 'lastSessionDate'> | null;
  completedStages: number[];
  lastActivityDate: string | null;
  bookedSlotsNextWeekCount: number;
  hasGeneratedLessons?: boolean;
  now?: Date;
}

/**
 * Computes Bolivia Time (GMT-4) date info cleanly for consistent weekend booking reminders.
 */
export function getLocalBoliviaCalendarInfo(now: Date = new Date()): {
  isoDate: string;
  dayOfWeek: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  isWeekend: boolean;
} {
  const boliviaMs = now.getTime() - 4 * 60 * 60 * 1000;
  const bot = new Date(boliviaMs);
  const year = bot.getUTCFullYear();
  const month = String(bot.getUTCMonth() + 1).padStart(2, '0');
  const dayNum = String(bot.getUTCDate()).padStart(2, '0');
  const dayOfWeek = bot.getUTCDay();
  return {
    isoDate: `${year}-${month}-${dayNum}`,
    dayOfWeek,
    isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
  };
}

/**
 * Pure automated reminder evaluator covering:
 * 1) Weekend 1-on-1 Class Booking Reminders (Sat & Sun for Pro/Executive allowances)
 * 2) Streak Risk / Streak Milestone Notifications
 * 3) Pending Daily Micro-Lesson / CEFR Sprint Reminders
 */
export function evaluateAutomatedReminders(input: ReminderEvaluationInput): EvaluatedReminder[] {
  const {
    user,
    completedStages,
    lastActivityDate,
    bookedSlotsNextWeekCount,
    now = new Date(),
  } = input;

  if (!user) return [];

  const reminders: EvaluatedReminder[] = [];
  const { isoDate, isWeekend } = getLocalBoliviaCalendarInfo(now);
  const createdAt = now.toISOString();

  const plan = user.plan || (user.role === 'admin' ? 'executive' : 'free');
  const weeklyAllowance =
    user.role === 'admin'
      ? 5
      : plan === 'executive'
      ? 5
      : plan === 'pro'
      ? 3
      : Math.max(0, user.maxWeeklyClasses ?? 0);

  // 1. Weekend Class Booking Reminder (Saturdays & Sundays for Pro/Executive tiers)
  if (isWeekend && weeklyAllowance > 0 && bookedSlotsNextWeekCount < weeklyAllowance) {
    const remaining = weeklyAllowance - bookedSlotsNextWeekCount;
    reminders.push({
      id: `auto_weekend_booking_${isoDate}`,
      kind: 'weekend_booking',
      priority: 'high',
      titleEs: 'Reserva tus clases 1-a-1 para la semana',
      titleEn: 'Reserve your upcoming week’s 1-on-1 classes',
      bodyEs: `Es fin de semana y aún tienes ${remaining} de ${weeklyAllowance} clases semanales disponibles (Lun–Vie 14:00–20:00 BOT). Agenda temprano para asegurar tu horario.`,
      bodyEn: `It’s the weekend and you still have ${remaining} of ${weeklyAllowance} weekly live class slot(s) open (Mon–Fri 14:00–20:00 BOT). Book early to lock in your best time.`,
      actionView: 'schedule',
      createdAt,
    });
  }

  // 2. Streak Milestone Celebration vs Streak Risk Alert
  const streakCount = completedStages.length;
  const effectiveLastDate = lastActivityDate || user.lastSessionDate || null;

  if (streakCount >= 3) {
    reminders.push({
      id: `auto_streak_milestone_${streakCount}_${isoDate}`,
      kind: 'streak_milestone',
      priority: 'normal',
      titleEs: `¡Racha activa de ${streakCount} días!`,
      titleEn: `${streakCount}-Day Study Streak Active!`,
      bodyEs:
        streakCount >= 5
          ? 'Completaste los 5 días del sprint semanal. Envía tu reporte o genera una nueva lección MCER.'
          : 'Excelente constancia esta semana. Sigue practicando 10 minutos hoy para completar tu racha.',
      bodyEn:
        streakCount >= 5
          ? 'You completed all 5 days of your weekly sprint! Share your report or generate a fresh CEFR lesson.'
          : 'Awesome consistency this week! Keep practicing 10 minutes today to extend your streak.',
      actionView: streakCount >= 5 ? 'lesson-generator' : 'path',
      createdAt,
    });
  } else if (!effectiveLastDate || effectiveLastDate !== isoDate) {
    reminders.push({
      id: `auto_streak_risk_${isoDate}`,
      kind: 'streak_risk',
      priority: 'normal',
      titleEs: 'Protege tu racha diaria de inglés',
      titleEn: 'Protect your daily English streak',
      bodyEs: 'Todavía no registras tu práctica de hoy. Una sesión breve de voz o una micro-lección mantiene tu ritmo activo.',
      bodyEn: 'You haven’t logged today’s practice yet. A quick Voice Lab turn or micro-lesson keeps your momentum going.',
      actionView: 'simulator',
      createdAt,
    });
  }

  // 3. Pending Daily Lesson Reminder (Next unfinished stage D1-D5)
  if (streakCount < 5) {
    const nextDayIdx = [0, 1, 2, 3, 4].find((d) => !completedStages.includes(d)) ?? 0;
    const dayLabel = `D${nextDayIdx + 1}`;
    reminders.push({
      id: `auto_pending_lesson_${dayLabel}_${isoDate}`,
      kind: 'pending_lesson',
      priority: 'normal',
      titleEs: `Actividad pendiente en Mi Ruta (${dayLabel})`,
      titleEn: `Next lesson ready in My Path (${dayLabel})`,
      bodyEs: `Tu módulo ${dayLabel} (10–15 min) está listo con objetivos MCER y vocabulario aplicado.`,
      bodyEn: `Your ${dayLabel} module (10–15 min) is waiting with CEFR targets and applied vocabulary.`,
      actionView: 'path',
      createdAt,
    });
  }

  return reminders;
}
