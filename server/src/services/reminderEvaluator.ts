import type { User } from './userStore.js';
import type { Booking } from './bookingStore.js';

export interface AutomatedReminder {
  id: string;
  kind: 'weekend_booking' | 'streak_risk' | 'pending_lesson';
  priority: 'high' | 'normal';
  titleEs: string;
  titleEn: string;
  bodyEs: string;
  bodyEn: string;
  actionView: 'schedule' | 'map' | 'simulator';
  createdAt: string;
}

/**
 * Returns date components in Bolivia Time (America/La_Paz, UTC-4, no DST).
 */
export function getBoliviaDateParts(now: Date = new Date()): {
  isoDate: string;
  dayOfWeek: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  hour: number;
  upcomingMondayIso: string;
  upcomingFridayIso: string;
} {
  const boliviaMs = now.getTime() - 4 * 60 * 60 * 1000;
  const bot = new Date(boliviaMs);
  const year = bot.getUTCFullYear();
  const month = String(bot.getUTCMonth() + 1).padStart(2, '0');
  const dayNum = String(bot.getUTCDate()).padStart(2, '0');
  const isoDate = `${year}-${month}-${dayNum}`;
  const dayOfWeek = bot.getUTCDay();
  const hour = bot.getUTCHours();

  // Compute upcoming Monday..Friday window for weekend reminder checks
  const daysUntilMonday = dayOfWeek === 6 ? 2 : dayOfWeek === 0 ? 1 : (8 - dayOfWeek);
  const monday = new Date(Date.UTC(year, bot.getUTCMonth(), bot.getUTCDate() + daysUntilMonday));
  const friday = new Date(monday.getTime() + 4 * 24 * 60 * 60 * 1000);

  return {
    isoDate,
    dayOfWeek,
    hour,
    upcomingMondayIso: monday.toISOString().split('T')[0],
    upcomingFridayIso: friday.toISOString().split('T')[0],
  };
}

/**
 * Evaluates server-known automated reminders (currently weekend 1-on-1 class booking
 * prompts for Pro & Executive plans and daily practice nudge if user hasn't practiced today).
 */
export function evaluateServerReminders(
  user: User,
  userBookings: Booking[],
  now: Date = new Date()
): AutomatedReminder[] {
  const reminders: AutomatedReminder[] = [];
  const { isoDate, dayOfWeek, upcomingMondayIso, upcomingFridayIso } = getBoliviaDateParts(now);

  const plan = user.plan || (user.role === 'admin' ? 'executive' : 'free');
  const weeklyQuota =
    user.role === 'admin'
      ? 5
      : plan === 'executive'
      ? 5
      : plan === 'pro'
      ? 3
      : Math.max(0, user.maxWeeklyClasses ?? 0);

  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6; // Sunday or Saturday
  if (isWeekend && weeklyQuota > 0) {
    const bookedNextWeek = userBookings.filter(
      (b) => b.date >= upcomingMondayIso && b.date <= upcomingFridayIso
    ).length;

    if (bookedNextWeek < weeklyQuota) {
      const remaining = weeklyQuota - bookedNextWeek;
      reminders.push({
        id: `auto_weekend_booking_${isoDate}`,
        kind: 'weekend_booking',
        priority: 'high',
        titleEs: 'Agenda tus clases 1-a-1 de la próxima semana',
        titleEn: 'Book next week\'s 1-on-1 classes early',
        bodyEs: `Es fin de semana y tienes ${remaining} clase(s) disponibles para agendar (lunes a viernes, 14:00 a 20:00 BOT). Reserva tus mejores horarios antes de que se llenen.`,
        bodyEn: `It's the weekend and you have ${remaining} class slot(s) remaining for next week (Monday to Friday, 14:00 to 20:00 BOT). Reserve your preferred times early.`,
        actionView: 'schedule',
        createdAt: now.toISOString(),
      });
    }
  }

  // Daily study nudge if user's last recorded session date is not today
  if (user.lastSessionDate && user.lastSessionDate !== isoDate) {
    reminders.push({
      id: `auto_streak_risk_${isoDate}`,
      kind: 'streak_risk',
      priority: 'normal',
      titleEs: 'Mantén activa tu racha de inglés hoy',
      titleEn: 'Keep your English study streak alive today',
      bodyEs: 'Dedica 10 minutos en Voz 24/7 o en el Mapa Interactivo para conservar tu hábito diario.',
      bodyEn: 'Spend 10 minutes in the 24/7 Voice Lab or Interactive Map today to protect your daily streak.',
      actionView: 'map',
      createdAt: now.toISOString(),
    });
  }

  return reminders;
}
