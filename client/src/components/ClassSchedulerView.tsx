import { isStoreApp } from '../config/mobile';
import React, { useState, useEffect, useCallback } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  RefreshCw,
  Sparkles,
  UserCheck,
  CalendarDays,
  ShieldCheck,
  ExternalLink,
  X,
  BookOpen,
  Play,
  Target,
  Pin,
  Video,
  Copy,
  Check,
  CalendarPlus,
} from 'lucide-react';
import { useAuthStore } from '../modules/auth/authStore';
import type { StudentLearningStage } from '../modules/auth/types';
import { authFetch } from '../modules/auth/authHeaders';
import { useTranslation } from '../modules/i18n/languageStore';
import { getApiUrl } from '../config/api';
import { TEACHER_PHONE } from '../config/contact';
import {
  BOOKINGS_UPDATED_EVENT,
  getCancelledBookingIds,
  recordCancelledBookingIds,
  isBookingActive,
  getStudentBookingsCache,
  saveStudentBookingsCache,
  purgeBookingFromAllLocalCaches,
  upsertBookingInAllLocalCaches,
  mergeBookingsAdditive,
  getVerifiedMeetUrl,
  type BookingFocusLesson,
  type BookingRecord,
  type MeetProvisionStatus,
  type MeetProvider,
} from '../modules/auth/vaultSync';
import {
  buildPersonalizedPathSections,
  findLessonAcrossAllGoalPaths,
  findPathLessonById,
  getDefaultSectionIdForBand,
} from '../modules/curriculum/pathCurriculum';
import { usePathStore, computeStudentStageSnapshot } from '../modules/curriculum/pathStore';
import { useSprintStore } from '../modules/sprint/sprintStore';
import { Badge, Button, Card } from '../design-system/astryx';

export const VALID_HOURS = [
  { start: '14:00', end: '15:00', label: '14:00 - 15:00' },
  { start: '15:00', end: '16:00', label: '15:00 - 16:00' },
  { start: '16:00', end: '17:00', label: '16:00 - 17:00' },
  { start: '17:00', end: '18:00', label: '17:00 - 18:00' },
  { start: '18:00', end: '19:00', label: '18:00 - 19:00' },
  { start: '19:00', end: '20:00', label: '19:00 - 20:00' },
] as const;

export const MIN_BOOKING_LEAD_TIME_HOURS = 4;
export const MIN_BOOKING_LEAD_TIME_MS = MIN_BOOKING_LEAD_TIME_HOURS * 60 * 60 * 1000;

export function getSlotStartTimestampMs(dateStr: string, startTime: string): number {
  return Date.parse(`${dateStr}T${startTime}:00-04:00`);
}

export function isSlotTooSoon(dateStr: string, startTime: string, nowMs: number = Date.now()): boolean {
  const slotStartMs = getSlotStartTimestampMs(dateStr, startTime);
  if (!Number.isFinite(slotStartMs)) return true;
  return slotStartMs - nowMs < MIN_BOOKING_LEAD_TIME_MS;
}

export interface Booking {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentCountry: string;
  date: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  learningGoal: string;
  status?: 'confirmed' | 'cancelled';
  meetLink?: string;
  meetUrl?: string;
  meetingCode?: string;
  meetStatus?: MeetProvisionStatus;
  meetEventId?: string;
  calendarEventId?: string;
  meetProvider?: MeetProvider;
  focusLessons?: BookingFocusLesson[];
  studentStageSnapshot?: StudentLearningStage;
  createdAt: string;
  updatedAt?: string;
}

function downloadBookingIcs(booking: Booking): void {
  const compactDate = booking.date.replace(/-/g, '');
  const startCompact = `${booking.startTime.replace(':', '')}00`;
  const endCompact = `${booking.endTime.replace(':', '')}00`;
  const meetUrl = getVerifiedMeetUrl(booking) || '';
  const summary = `Teacher Ivan 1-on-1 English Class (${booking.startTime} BOT)`;
  const description = [
    `Goal: ${booking.learningGoal}`,
    meetUrl ? `Google Meet: ${meetUrl}` : '',
    'Platform: https://teacherivan.com',
  ]
    .filter(Boolean)
    .join('\\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Teacher Ivan//Class Scheduler//EN',
    'BEGIN:VEVENT',
    `UID:${booking.id}@teacherivan.com`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `DTSTART;TZID=America/La_Paz:${compactDate}T${startCompact}`,
    `DTEND;TZID=America/La_Paz:${compactDate}T${endCompact}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    meetUrl ? `LOCATION:${meetUrl}` : 'LOCATION:Online (Teacher Ivan)',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `teacher-ivan-${booking.date}-${booking.startTime.replace(':', '')}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getMondayOfWeek(offsetWeeks = 0): Date {
  const now = new Date();
  // Bolivia is UTC-4: compute UTC-4 date
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const boliviaDate = new Date(utc - 4 * 3600000);

  const day = boliviaDate.getDay(); // 0 is Sun, 1 is Mon
  const diff = boliviaDate.getDate() - day + (day === 0 ? -6 : 1) + offsetWeeks * 7;
  const monday = new Date(boliviaDate.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

export function formatIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const ClassSchedulerView: React.FC = () => {
  const { user, isAuthenticated, openAuthModal, ensureSessionToken, syncWithServer } = useAuthStore();
  const { t, isEs } = useTranslation();
  const { profile, completedStages } = useSprintStore();
  const {
    activeGoalOverride,
    selectedSectionId,
    selectedUnitId,
    completedLessonIds,
    openLessonSimulator,
  } = usePathStore();

  const [weekOffset, setWeekOffset] = useState<number>(0); // 0 = current, 1 = next
  const [selectedMobileDayIndex, setSelectedMobileDayIndex] = useState<number>(0);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [savingFocusBookingId, setSavingFocusBookingId] = useState<string | null>(null);
  const [reschedulingBooking, setReschedulingBooking] = useState<Booking | null>(null);
  const [copiedMeetId, setCopiedMeetId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const mondayDate = getMondayOfWeek(weekOffset);
  const mondayIso = formatIsoDate(mondayDate);

  // Generate Mon-Fri days
  const weekDays = [0, 1, 2, 3, 4].map((i) => {
    const d = new Date(mondayDate);
    d.setDate(mondayDate.getDate() + i);
    const iso = formatIsoDate(d);
    const dayNamesEn = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const dayNamesEs = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
    const shortNamesEn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const shortNamesEs = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
    return {
      dateStr: iso,
      dayName: isEs ? dayNamesEs[i] : dayNamesEn[i],
      shortName: isEs ? shortNamesEs[i] : shortNamesEn[i],
      displayDate: `${d.getDate()}/${d.getMonth() + 1}`,
    };
  });

  const fetchBookings = useCallback(async (force = false) => {
    setIsLoading(true);
    setActionError(null);
    try {
      const res = await authFetch(
        getApiUrl(`/api/bookings?weekStart=${mondayIso}${force ? '&force=true' : ''}`)
      );
      const data = res.ok ? await res.json() : { bookings: [], cancelledBookingIds: [] };
      const serverCancelledIds: string[] = Array.isArray(data.cancelledBookingIds)
        ? data.cancelledBookingIds
        : [];
      if (serverCancelledIds.length > 0) {
        recordCancelledBookingIds(serverCancelledIds);
      }

      const cancelledSet = new Set(getCancelledBookingIds());
      const serverBookings: Booking[] = (data.bookings || []).filter((b: Booking) =>
        isBookingActive(b, cancelledSet)
      );

      // Clean student cache against authoritative cancelled IDs before considering rehydration
      const cached = getStudentBookingsCache().filter((b) => isBookingActive(b, cancelledSet));
      const startDate = new Date(`${mondayIso}T00:00:00`);
      const endDate = new Date(startDate);
      endDate.setDate(startDate.getDate() + 7);

      const myCachedThisWeek = cached.filter((b) => {
        const bDate = new Date(`${b.date}T00:00:00`);
        return bDate >= startDate && bDate < endDate;
      });

      const missingOnServer = myCachedThisWeek.filter(
        (mb) => !cancelledSet.has(mb.id) && !serverBookings.some((sb) => sb.id === mb.id)
      );

      if (missingOnServer.length > 0) {
        authFetch(getApiUrl('/api/users/rehydrate-roster'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            bookings: missingOnServer,
            cancelledBookingIds: Array.from(cancelledSet),
          }),
        }).catch(() => {});
      }

      const mergedAll = mergeBookingsAdditive(cached, serverBookings, Array.from(cancelledSet));
      saveStudentBookingsCache(mergedAll);

      const weekMerged = mergedAll.filter((b) => {
        const bDate = new Date(`${b.date}T00:00:00`);
        return bDate >= startDate && bDate < endDate;
      });

      setBookings(weekMerged);
    } catch (err: unknown) {
      console.error('[ClassSchedulerView] Error fetching bookings:', err);
      const cancelledSet = new Set(getCancelledBookingIds());
      const startDate = new Date(`${mondayIso}T00:00:00`);
      const endDate = new Date(startDate);
      endDate.setDate(startDate.getDate() + 7);
      const cached = getStudentBookingsCache().filter((b) => {
        if (!isBookingActive(b, cancelledSet)) return false;
        const bDate = new Date(`${b.date}T00:00:00`);
        return bDate >= startDate && bDate < endDate;
      });
      setBookings(cached);
    } finally {
      setIsLoading(false);
    }
  }, [mondayIso]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  // Synchronize immediately if Admin Dev Mode or another tab cancels/modifies a booking
  useEffect(() => {
    const handleExternalUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{ cancelledId?: string; booking?: BookingRecord }>)?.detail;
      if (detail?.cancelledId) {
        setBookings((prev) => prev.filter((b) => b.id !== detail.cancelledId));
        setReschedulingBooking((curr) => (curr?.id === detail.cancelledId ? null : curr));
      } else if (detail?.booking) {
        const nextB = detail.booking;
        setBookings((prev) => {
          const exists = prev.some((b) => b.id === nextB.id);
          return exists ? prev.map((b) => (b.id === nextB.id ? nextB : b)) : prev;
        });
      }
    };
    window.addEventListener(BOOKINGS_UPDATED_EVENT, handleExternalUpdate);
    return () => window.removeEventListener(BOOKINGS_UPDATED_EVENT, handleExternalUpdate);
  }, []);

  if (!isAuthenticated || !user) {
    return (
      <div className="py-8 sm:py-12 px-3 sm:px-4 max-w-4xl mx-auto w-full text-center space-y-4">
        <div className="p-6 sm:p-8 rounded-3xl bg-[var(--bg-surface)] dark:bg-[#12223a] border border-[var(--border-hairline)] dark:border-[#A7C7E7]/30 shadow-xl space-y-4">
          <CalendarDays size={44} className="mx-auto text-[#9A6515] dark:text-[#E09B30]" />
          <h2 className="font-montserrat font-extrabold text-xl sm:text-2xl text-[var(--text-primary)] dark:text-[#FAFAFA]">
            {t.scheduling.title}
          </h2>
          <p className="font-inter text-xs sm:text-sm text-[var(--text-secondary)] dark:text-[#A7C7E7] max-w-md mx-auto">
            {t.scheduling.subtitle}
          </p>
          <button
            type="button"
            onClick={() => openAuthModal('signup')}
            className="px-6 py-3 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-bold text-xs uppercase tracking-wider hover:bg-[#ECAA41] transition-all cursor-pointer shadow-lg"
          >
            {isEs ? 'Regístrate gratis para agendar' : 'Sign Up Free to Book Class'}
          </button>
        </div>
      </div>
    );
  }

  // Determine user's plan and weekly limits
  const userPlan = user.plan || (user.role === 'admin' ? 'executive' : 'free');
  const maxWeeklyClasses =
    user.role === 'admin'
      ? 99
      : user.maxWeeklyClasses !== undefined
      ? user.maxWeeklyClasses
      : userPlan === 'executive'
      ? 5
      : userPlan === 'pro'
      ? 3
      : 0;

  // Find user's active bookings for this week
  const normUserEmail = user.email.toLowerCase().trim();
  const myBookings = bookings.filter(
    (b) => b.studentId === user.id || b.studentEmail.toLowerCase().trim() === normUserEmail
  );

  const getPlanBadgeLabel = () => {
    switch (userPlan) {
      case 'essential':
        return isEs ? 'Plan Essential (Autónomo 24/7 • 0 clases en vivo)' : 'Essential Plan (Autonomous 24/7 • 0 live classes)';
      case 'pro':
        return isEs ? 'Plan Pro (3 clases/sem)' : 'Pro Plan (3 classes/wk)';
      case 'executive':
        return isEs ? 'Plan Executive (5 clases/sem)' : 'Executive Plan (5 classes/wk)';
      default:
        return isEs ? 'Plan Gratuito (0 clases en vivo)' : 'Free Plan (0 live classes)';
    }
  };

  const handleBookSlot = async (dateStr: string, startTime: string) => {
    setActionError(null);
    setActionSuccess(null);

    if (isSlotTooSoon(dateStr, startTime)) {
      setActionError(
        isEs
          ? 'Solo puedes reservar una clase con al menos 4 horas de anticipación.'
          : 'You can only book a class at least 4 hours before it starts.'
      );
      return;
    }

    // If Free Plan or Essential, prompt student to activate/upgrade plan via WhatsApp
    if (maxWeeklyClasses === 0 || userPlan === 'free' || userPlan === 'essential') {
      const upgradeMsg = userPlan === 'essential'
        ? (isEs
            ? 'Tu Plan Essential incluye práctica libre 24/7 en el Laboratorio de Voz y el Mapa Interactivo, pero no incluye clases en vivo 1 a 1. Escríbele a Teacher Ivan por WhatsApp para cambiar al Plan Pro (3 clases por semana) o Executive (5 clases por semana).'
            : 'The Essential Plan includes 24/7 Voice Lab and Interactive Map access, without 1-on-1 live classes. Message Teacher Ivan on WhatsApp to switch to Pro (3 classes/wk) or Executive (5 classes/wk).')
        : (isEs
            ? 'Tu cuenta gratuita incluye 5 sesiones diarias en el Laboratorio de Voz, pero no incluye clases en vivo 1 a 1. Escríbele a Teacher Ivan por WhatsApp para activar tu plan Pro (3 clases por semana) o Executive (5 clases por semana).'
            : 'Your free account includes 5 daily Voice Lab sessions, without 1-on-1 live classes. Message Teacher Ivan on WhatsApp to activate your Pro (3 classes/wk) or Executive (5 classes/wk) plan.');
      setActionError(isStoreApp
        ? (isEs ? 'Tu plan actual no incluye clases individuales.' : 'Your current plan does not include one-on-one classes.')
        : upgradeMsg);
      return;
    }

    // Check if user already booked maximum allowed classes for this week
    if (myBookings.length >= maxWeeklyClasses) {
      const limitMsg = isEs
        ? `Has alcanzado tu límite semanal (${myBookings.length}/${maxWeeklyClasses} clases agendadas). Reprograma una clase existente si deseas cambiar de horario.`
        : `You have reached your weekly limit (${myBookings.length}/${maxWeeklyClasses} classes booked). Reschedule an existing booking to pick a different time.`;
      setActionError(limitMsg);
      return;
    }

    try {
      setIsLoading(true);
      await ensureSessionToken();
      const payload = JSON.stringify({
        studentId: user.id,
        studentName: user.fullName,
        studentEmail: user.email,
        studentCountry: user.country || 'Bolivia',
        date: dateStr,
        startTime,
        learningGoal: user.learningGoals?.primaryGoal || 'Tech & Job Interviews',
        studentStageSnapshot: user.learningStage,
      });
      let res = await authFetch(getApiUrl('/api/bookings'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: payload,
      });

      if (res.status === 401) {
        await syncWithServer();
        res = await authFetch(getApiUrl('/api/bookings'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: payload,
        });
      }

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(
          (isEs ? data.errorEs : data.errorEn) || data.error || 'Failed to book slot.'
        );
      }

      if (data.booking) {
        upsertBookingInAllLocalCaches(data.booking);
      }

      setActionSuccess(t.scheduling.bookedSuccess);
      await fetchBookings(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRescheduleToSlot = async (
    targetBooking: Booking,
    newDateStr: string,
    newStartTime: string
  ) => {
    setActionError(null);
    setActionSuccess(null);

    if (isSlotTooSoon(newDateStr, newStartTime)) {
      setActionError(
        isEs
          ? 'Solo puedes reprogramar una clase con al menos 4 horas de anticipación.'
          : 'You can only reschedule a class at least 4 hours before it starts.'
      );
      return;
    }

    const endHour = VALID_HOURS.find((h) => h.start === newStartTime)?.end || targetBooking.endTime;
    const optimisticUpdated: Booking = {
      ...targetBooking,
      date: newDateStr,
      startTime: newStartTime,
      endTime: endHour,
      updatedAt: new Date().toISOString(),
    };

    // Immediately replace old slot with the rescheduled slot in local state & caches
    setBookings((prev) => prev.map((b) => (b.id === targetBooking.id ? optimisticUpdated : b)));
    upsertBookingInAllLocalCaches(optimisticUpdated);

    try {
      setIsLoading(true);
      await ensureSessionToken();
      const payload = JSON.stringify({
        date: newDateStr,
        startTime: newStartTime,
      });

      let res = await authFetch(getApiUrl(`/api/bookings/${targetBooking.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });

      if (res.status === 401) {
        await syncWithServer();
        res = await authFetch(getApiUrl(`/api/bookings/${targetBooking.id}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });
      }

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(
          (isEs ? data.errorEs : data.errorEn) || data.error || 'Failed to reschedule class.'
        );
      }

      if (data.booking) {
        upsertBookingInAllLocalCaches(data.booking);
      }
      setReschedulingBooking(null);
      setActionSuccess(
        isEs
          ? `Clase reprogramada con éxito para el ${newDateStr} a las ${newStartTime} BOT.`
          : `Class rescheduled successfully to ${newDateStr} at ${newStartTime} BOT.`
      );
      await fetchBookings(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      await fetchBookings(true);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyMeetLink = async (booking: Booking) => {
    const url = getVerifiedMeetUrl(booking);
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedMeetId(booking.id);
      setTimeout(() => {
        setCopiedMeetId((curr) => (curr === booking.id ? null : curr));
      }, 2200);
    } catch {}
  };

  const handleCancelBooking = async (bookingId: string) => {
    setActionError(null);
    setActionSuccess(null);

    const confirmCancel = window.confirm(
      isEs
        ? '¿Estás seguro de que deseas cancelar esta clase? El horario quedará disponible de inmediato.'
        : 'Are you sure you want to cancel this class? This slot will become available immediately.'
    );
    if (!confirmCancel) return;

    // Immediately clear cancelled booking from UI, student cache, admin vault & record tombstone
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
    setReschedulingBooking((curr) => (curr?.id === bookingId ? null : curr));
    purgeBookingFromAllLocalCaches(bookingId);

    try {
      setIsLoading(true);
      await ensureSessionToken();
      const payload = JSON.stringify({
        studentId: user.id,
        studentEmail: user.email,
      });
      let res = await authFetch(getApiUrl(`/api/bookings/${bookingId}`), {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: payload,
      });

      if (res.status === 401) {
        await syncWithServer();
        res = await authFetch(getApiUrl(`/api/bookings/${bookingId}`), {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
          },
          body: payload,
        });
      }

      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.cancelledBookingIds)) {
        recordCancelledBookingIds(data.cancelledBookingIds);
      }

      if (!res.ok && res.status !== 404) {
        throw new Error(
          (isEs ? data.errorEs : data.errorEn) || data.error || 'Failed to cancel booking.'
        );
      }

      setActionSuccess(t.scheduling.cancelSuccess);
      await fetchBookings(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      await fetchBookings(true);
    } finally {
      setIsLoading(false);
    }
  };

  // WhatsApp confirmation url builder (includes Google Meet access link only when verified)
  const getWhatsAppConfirmationUrl = (booking: Booking): string => {
    const meetUrl = getVerifiedMeetUrl(booking);
    const rawMsg = isEs
      ? `Hola Teacher Ivan! Confirmo mi clase semanal 1 a 1 de inglés para el ${booking.date} (${booking.dayOfWeek}) de ${booking.startTime} a ${booking.endTime} (Hora Bolivia). Mi meta de aprendizaje es: "${booking.learningGoal}". Estudiante: ${booking.studentName}.${meetUrl ? ` Enlace Google Meet: ${meetUrl}` : ' ¿Me confirmas el enlace de Google Meet?'} ¡Nos vemos!`
      : `Hello Teacher Ivan! I confirm my 1-on-1 English class scheduled for ${booking.date} (${booking.dayOfWeek}) from ${booking.startTime} to ${booking.endTime} (Bolivia Time). My learning goal is: "${booking.learningGoal}". Student: ${booking.studentName}.${meetUrl ? ` Google Meet Link: ${meetUrl}` : ' Could you share the Google Meet link?'} See you then!`;
    const cleanPhone = TEACHER_PHONE.replace(/[^0-9]/g, '');
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(rawMsg)}`;
  };

  const selectedMobileDay = weekDays[selectedMobileDayIndex] || weekDays[0];
  const nextStudentBooking = myBookings[0] || null;

  const targetLevel = user.learningGoals?.targetLevel || profile.cefrLevel || 'B1';
  const primaryGoal = activeGoalOverride || user.learningGoals?.primaryGoal || 'Daily Conversational Fluency';
  const focusSkill = user.learningGoals?.focusSkill || 'Speaking Fluency & Pronunciation';
  const personalObjective =
    user.learningGoals?.personalObjective || 'Speak English confidently in live conversations';

  const pathSections = buildPersonalizedPathSections({
    targetLevel,
    primaryGoal,
    focusSkill,
    personalObjective,
  });

  const liveStage = computeStudentStageSnapshot({
    sections: pathSections,
    selectedSectionId,
    selectedUnitId,
    targetLevel,
    completedLessonIds,
    completedSprintStages: completedStages,
    focusSkill,
    weakCompetency: profile.weakCompetency,
    isEs,
  });

  const activeSecObj =
    pathSections.find((s) => s.id === (selectedSectionId || getDefaultSectionIdForBand(pathSections, targetLevel))) ||
    pathSections[0];
  const activeUnitObj =
    activeSecObj.units.find((u) => u.id === selectedUnitId) || activeSecObj.units[0];
  const weekAllNodes = activeSecObj.units.flatMap((u) => u.nodes);
  const selectableLessons = [
    ...activeUnitObj.nodes,
    ...weekAllNodes.filter((n) => !activeUnitObj.nodes.some((curr) => curr.id === n.id)),
  ];

  const handleToggleFocusLesson = async (
    booking: Booking,
    lessonOption: { id: string; title: string; cefrBand?: string; unitLabel?: string; source?: 'path' | 'custom' }
  ) => {
    const current = booking.focusLessons || [];
    const exists = current.some((item) => item.id === lessonOption.id);
    const updatedFocus = exists
      ? current.filter((item) => item.id !== lessonOption.id)
      : [...current, lessonOption].slice(0, 5);

    setSavingFocusBookingId(booking.id);
    setActionError(null);

    // Update UI & cache optimistically
    setBookings((prev) =>
      prev.map((b) =>
        b.id === booking.id
          ? { ...b, focusLessons: updatedFocus, studentStageSnapshot: liveStage }
          : b
      )
    );
    saveStudentBookingsCache(
      getStudentBookingsCache().map((b) =>
        b.id === booking.id
          ? { ...b, focusLessons: updatedFocus, studentStageSnapshot: liveStage }
          : b
      )
    );

    try {
      await ensureSessionToken();
      const res = await authFetch(getApiUrl(`/api/bookings/${booking.id}/focus-lessons`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          focusLessons: updatedFocus,
          studentStageSnapshot: liveStage,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.booking) {
          upsertBookingInAllLocalCaches(json.booking);
        }
      }
    } catch {
      // Cache already holds latest selection
    } finally {
      setSavingFocusBookingId(null);
    }
  };

  const handleLaunchPinnedClassLesson = (booking: Booking, lessonId?: string) => {
    const targetId = lessonId || booking.focusLessons?.[0]?.id || liveStage.currentLessonId;
    const found =
      (targetId ? findPathLessonById(pathSections, targetId) : null) ||
      (targetId ? findLessonAcrossAllGoalPaths(targetId) : null) ||
      activeUnitObj.nodes[0];
    if (found) {
      openLessonSimulator(found, {
        bookingId: booking.id,
        studentName: booking.studentName,
        isLiveClassMode: true,
      });
    }
  };

  return (
    <div
      id="class-scheduler-view"
      className="flex-1 min-h-0 flex flex-col md:block w-full overflow-hidden md:overflow-visible animate-in fade-in duration-200"
    >
      {/* ========================================================================= */}
      {/* MOBILE ZERO-SCROLL 100dvh 'CLASES' VIEW (< 768px)                         */}
      {/* Compact ~76px header + 5-Day Strip + 2x3 Time-Slot Grid + 1-line status   */}
      {/* ========================================================================= */}
      <div
        id="mobile-classes-view"
        className="md:hidden flex-1 min-h-0 h-full flex flex-col justify-between gap-2.5 px-3.5 py-2.5 overflow-y-auto overscroll-contain"
      >
        {/* 1. Clean ~76px Header (Zero redundant badges or 3-line intros) */}
        <div className="shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-montserrat font-extrabold text-lg text-[var(--text-primary)] tracking-tight leading-tight">
              {isEs ? 'Agendar clase 1 a 1' : 'Book 1-on-1 class'}
            </h1>
            <span
              id="mobile-scheduler-quota-pill"
              className="px-2.5 py-1 rounded-full bg-[#E09B30]/15 border border-[#E09B30]/60 text-[#9A6515] dark:text-[#E09B30] text-xs font-montserrat font-extrabold shrink-0"
            >
              {myBookings.length} / {maxWeeklyClasses} {isEs ? 'sem.' : 'wk.'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="font-inter text-[11px] font-medium text-[#4A5568] dark:text-[#A7C7E7] whitespace-nowrap">
              {isEs ? 'Lun a vie, 14:00 a 20:00 BOT' : 'Mon to Fri, 14:00 to 20:00 BOT'}
            </span>

            {/* Compact Segmented Week Switch + Refresh */}
            <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] shrink-0">
              <button
                type="button"
                disabled={weekOffset === 0}
                onClick={() => setWeekOffset(0)}
                className={`min-h-[34px] px-2 rounded-lg text-[11px] font-montserrat font-bold flex items-center gap-0.5 cursor-pointer transition-colors ${
                  weekOffset === 0
                    ? 'bg-[#E09B30] text-[#091326] font-extrabold'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <ChevronLeft size={12} aria-hidden="true" />
                <span>{isEs ? 'Actual' : 'This'}</span>
              </button>
              <button
                type="button"
                disabled={weekOffset === 1}
                onClick={() => setWeekOffset(1)}
                className={`min-h-[34px] px-2 rounded-lg text-[11px] font-montserrat font-bold flex items-center gap-0.5 cursor-pointer transition-colors ${
                  weekOffset === 1
                    ? 'bg-[#E09B30] text-[#091326] font-extrabold'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <span>{isEs ? 'Próx.' : 'Next'}</span>
                <ChevronRight size={12} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => fetchBookings(true)}
                disabled={isLoading}
                aria-label={isEs ? 'Actualizar horarios' : 'Refresh schedule'}
                className="w-7 h-[34px] rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RefreshCw size={12} className={isLoading ? 'animate-spin' : ''} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* 2. Full 5-Day Strip (Mon–Fri, min-h-[48px]) */}
        <div
          id="mobile-scheduler-day-pills"
          className="shrink-0 grid grid-cols-5 gap-1.5"
          role="tablist"
          aria-label={isEs ? 'Días disponibles' : 'Available days'}
        >
          {weekDays.map((d, idx) => {
            const isSelected = selectedMobileDayIndex === idx;
            const dayNum = d.displayDate.split('/')[0];
            return (
              <button
                key={d.dateStr}
                type="button"
                role="tab"
                aria-selected={isSelected}
                id={`mobile-day-pill-${idx}`}
                onClick={() => setSelectedMobileDayIndex(idx)}
                className={`min-h-[48px] py-1.5 px-1 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center ${
                  isSelected
                    ? 'bg-[#E09B30] text-[#091326] border-[#E09B30] font-extrabold shadow-sm'
                    : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                }`}
              >
                <span className="text-[11px] font-montserrat font-extrabold leading-none">
                  {d.shortName}
                </span>
                <span className={`text-[11px] font-mono mt-1 leading-none ${isSelected ? 'text-[#091326]/90 font-bold' : 'text-[var(--text-secondary)]'}`}>
                  {dayNum}
                </span>
              </button>
            );
          })}
        </div>

        {/* 3. Clean 2x3 Time-Slot Grid (All 6 Slots Evenly Spaced & Tappable) */}
        <div
          id="mobile-scheduler-slots-grid"
          className="flex-1 min-h-0 grid grid-cols-2 grid-rows-3 gap-2.5 py-1"
        >
          {VALID_HOURS.map((hour) => {
            const existingBooking = bookings.find(
              (b) => b.date === selectedMobileDay.dateStr && b.startTime === hour.start
            );
            const isMySlot = Boolean(
              existingBooking &&
                (existingBooking.studentId === user.id ||
                  existingBooking.studentEmail.toLowerCase().trim() === normUserEmail)
            );
            const isBookedByOther = Boolean(existingBooking && !isMySlot);
            const slotStartMs = getSlotStartTimestampMs(selectedMobileDay.dateStr, hour.start);
            const isPastSlot = Number.isFinite(slotStartMs) && slotStartMs <= nowMs;
            const isLeadTimeLocked = !isMySlot && !isBookedByOther && isSlotTooSoon(selectedMobileDay.dateStr, hour.start, nowMs);

            if (isMySlot && existingBooking) {
              return (
                <button
                  key={`mobile-${selectedMobileDay.dateStr}-${hour.start}`}
                  id={`mobile-slot-${selectedMobileDay.dateStr}-${hour.start.replace(':', '')}`}
                  type="button"
                  onClick={() => handleCancelBooking(existingBooking.id)}
                  className="min-h-[56px] p-2.5 rounded-xl bg-[#E09B30] text-[#091326] border-2 border-[#E09B30] shadow-sm flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                >
                  <span className="font-montserrat font-extrabold text-sm leading-none">
                    {hour.start} BOT
                  </span>
                  <span className="text-[10px] font-montserrat font-bold uppercase tracking-wider flex items-center gap-1">
                    <UserCheck size={11} aria-hidden="true" />
                    <span>{isEs ? 'Reservada' : 'Booked'}</span>
                  </span>
                </button>
              );
            }

            if (isBookedByOther) {
              return (
                <div
                  key={`mobile-${selectedMobileDay.dateStr}-${hour.start}`}
                  id={`mobile-slot-${selectedMobileDay.dateStr}-${hour.start.replace(':', '')}`}
                  className="min-h-[56px] p-2.5 rounded-xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] opacity-55 flex flex-col items-center justify-center gap-0.5 select-none"
                >
                  <span className="font-montserrat font-bold text-sm text-[var(--text-secondary)] leading-none">
                    {hour.start} BOT
                  </span>
                  <span className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    {t.scheduling.bookedSlot}
                  </span>
                </div>
              );
            }

            if (isLeadTimeLocked) {
              return (
                <button
                  key={`mobile-${selectedMobileDay.dateStr}-${hour.start}`}
                  id={`mobile-slot-${selectedMobileDay.dateStr}-${hour.start.replace(':', '')}`}
                  type="button"
                  disabled
                  aria-disabled="true"
                  title={
                    isEs
                      ? 'Se requiere reservar con al menos 4 horas de anticipación.'
                      : 'Booking requires at least 4 hours advance notice.'
                  }
                  className="min-h-[56px] p-2.5 rounded-xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] opacity-55 flex flex-col items-center justify-center gap-0.5 cursor-not-allowed select-none"
                >
                  <span className="font-montserrat font-bold text-sm text-[var(--text-secondary)] leading-none">
                    {hour.start} BOT
                  </span>
                  <span className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    {isPastSlot
                      ? isEs
                        ? 'Pasado'
                        : 'Past'
                      : isEs
                      ? 'Cerrado (<4 h)'
                      : 'Closed (<4h)'}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={`mobile-${selectedMobileDay.dateStr}-${hour.start}`}
                id={`mobile-slot-${selectedMobileDay.dateStr}-${hour.start.replace(':', '')}`}
                type="button"
                disabled={isLoading}
                onClick={() =>
                  reschedulingBooking
                    ? handleRescheduleToSlot(reschedulingBooking, selectedMobileDay.dateStr, hour.start)
                    : handleBookSlot(selectedMobileDay.dateStr, hour.start)
                }
                className={`min-h-[56px] p-2.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[#1A3153] hover:text-[#FAFAFA] text-[var(--text-primary)] border transition-all flex flex-col items-center justify-center gap-0.5 cursor-pointer shadow-sm active:scale-[0.98] ${
                  reschedulingBooking
                    ? 'border-[#E09B30] ring-1 ring-[#E09B30]/40'
                    : 'border-[var(--border-hairline)] hover:border-[#E09B30]'
                }`}
              >
                <span className="font-montserrat font-extrabold text-sm leading-none">
                  {hour.start} BOT
                </span>
                <span className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
                  {reschedulingBooking
                    ? isEs
                      ? 'Mover Aquí'
                      : 'Move Here'
                    : isEs
                    ? 'Disponible'
                    : 'Available'}
                </span>
              </button>
            );
          })}
        </div>

        {/* 4. Compact 1-Line Bottom Status Strip */}
        <div
          id="mobile-scheduler-status-strip"
          className="shrink-0 min-h-[46px] px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs"
        >
          {actionError ? (
            <>
              <span className="text-red-600 dark:text-red-400 font-inter text-[11px] line-clamp-2 flex-1">
                {actionError}
              </span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Close"
                className="p-1 text-[var(--text-secondary)] shrink-0 cursor-pointer"
              >
                <X size={14} />
              </button>
            </>
          ) : actionSuccess ? (
            <>
              <span className="text-[#9A6515] dark:text-[#E09B30] font-montserrat font-bold text-[11px] truncate flex-1">
                {actionSuccess}
              </span>
              <button
                type="button"
                onClick={() => setActionSuccess(null)}
                aria-label="Close"
                className="p-1 text-[var(--text-secondary)] shrink-0 cursor-pointer"
              >
                <X size={14} />
              </button>
            </>
          ) : nextStudentBooking ? (
            <>
              <span className="font-montserrat font-bold text-[var(--text-primary)] truncate">
                {isEs ? 'Clase:' : 'Class:'}{' '}
                <span className="text-[#9A6515] dark:text-[#E09B30]">
                  {nextStudentBooking.dayOfWeek.slice(0, 3)} {nextStudentBooking.startTime}
                </span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {(() => {
                  const verifiedUrl = getVerifiedMeetUrl(nextStudentBooking);
                  return verifiedUrl ? (
                    <a
                      id={`mobile-join-meet-btn-${nextStudentBooking.id}`}
                      href={verifiedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1.5 rounded-lg bg-[#1A3153] text-[#E09B30] font-montserrat font-extrabold text-[10px] uppercase inline-flex items-center gap-1"
                    >
                      <Video size={11} aria-hidden="true" />
                      <span>Meet</span>
                    </a>
                  ) : (
                    <a
                      id={`mobile-pending-meet-btn-${nextStudentBooking.id}`}
                      href={getWhatsAppConfirmationUrl(nextStudentBooking)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-800 dark:text-amber-300 font-montserrat font-bold text-[10px] inline-flex items-center gap-1"
                    >
                      <MessageCircle size={11} aria-hidden="true" />
                      <span>{isEs ? 'Meet pend.' : 'Meet pending'}</span>
                    </a>
                  );
                })()}
                <button
                  type="button"
                  onClick={() =>
                    setReschedulingBooking(
                      reschedulingBooking?.id === nextStudentBooking.id ? null : nextStudentBooking
                    )
                  }
                  className="px-2 py-1.5 rounded-lg border border-[#E09B30]/50 text-[#9A6515] dark:text-[#E09B30] font-montserrat font-bold text-[10px] cursor-pointer"
                >
                  {reschedulingBooking?.id === nextStudentBooking.id
                    ? isEs
                      ? 'Listo'
                      : 'Done'
                    : isEs
                    ? 'Mover'
                    : 'Move'}
                </button>
                <button
                  type="button"
                  onClick={() => handleCancelBooking(nextStudentBooking.id)}
                  className="px-2 py-1.5 rounded-lg border border-red-500/40 text-red-600 dark:text-red-400 font-montserrat font-bold text-[10px] cursor-pointer"
                >
                  {isEs ? 'Cancelar' : 'Cancel'}
                </button>
              </div>
            </>
          ) : maxWeeklyClasses === 0 ? (
            isStoreApp ? (
              <span className="text-xs text-[var(--text-secondary)]">{isEs ? 'Tu plan no incluye clases individuales.' : 'Your plan does not include one-on-one classes.'}</span>
            ) : <>
              <span className="font-inter text-[11px] text-[var(--text-secondary)] truncate">
                {isEs ? 'Activa Pro o Executive para 1-a-1' : 'Upgrade to Pro/Executive for 1-on-1'}
              </span>
              <a
                href="https://wa.me/59172878330?text=%C2%A1Hola%20Teacher%20Ivan!%20Quiero%20activar%20clases%201-a-1%20en%20vivo%20en%20teacherivan.com."
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#E09B30] text-[#091326] font-montserrat font-extrabold text-[10px] uppercase shrink-0"
              >
                WhatsApp →
              </a>
            </>
          ) : (
            <span className="font-inter text-xs text-[var(--text-secondary)] flex items-center gap-2">
              <Clock size={14} className="text-[#9A6515] dark:text-[#E09B30] shrink-0" aria-hidden="true" />
              <span>{isEs ? 'Reserva con al menos 4 h de anticipación' : 'Book at least 4h in advance'}</span>
            </span>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* DESKTOP RICH 5-COLUMN SCHEDULER (>= 768px — Preserved)                    */}
      {/* ========================================================================= */}
      <div className="hidden md:flex py-6 px-6 max-w-7xl mx-auto w-full flex-1 flex-col gap-6 overflow-hidden">
      {/* Header Banner */}
      <div className="p-4 sm:p-7 rounded-3xl bg-[var(--bg-surface)] dark:bg-gradient-to-r dark:from-[#12223a] dark:to-[#1A3153] border-2 border-[#E09B30]/40 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 sm:gap-6 text-[var(--text-primary)] dark:text-[#FAFAFA]">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E09B30]/20 border border-[#E09B30] text-[#9A6515] dark:text-[#E09B30] text-[11px] font-montserrat font-bold uppercase tracking-wider">
            <Sparkles size={13} />
            <span>{isEs ? 'Clases en vivo 1 a 1' : 'Live 1-on-1 classes'}</span>
          </div>
          <h1 className="font-montserrat font-extrabold text-xl sm:text-3xl text-[var(--text-primary)] dark:text-[#FAFAFA] tracking-tight">
            {t.scheduling.title}
          </h1>
          <p className="font-inter text-xs sm:text-sm text-[var(--text-secondary)] dark:text-[#A7C7E7] max-w-2xl leading-relaxed">
            {t.scheduling.subtitle}
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-primary)] dark:text-[#FAFAFA] pt-1">
            <span className="flex items-center gap-1.5 text-[#9A6515] dark:text-[#E09B30] font-semibold">
              <Clock size={14} />
              <span>{t.scheduling.boliviaTimeNotice}</span>
            </span>
            <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-sunken)] dark:bg-[#1A3153] border border-[var(--border-hairline)] dark:border-[#A7C7E7]/30 text-[var(--text-secondary)] dark:text-[#A7C7E7]">
              <ShieldCheck size={13} className="text-[#9A6515] dark:text-[#E09B30]" />
              <span className="font-bold text-[var(--text-primary)] dark:text-[#FAFAFA]">{getPlanBadgeLabel()}</span>
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] dark:text-[#A7C7E7]">
              {myBookings.length} / {maxWeeklyClasses} {isEs ? 'clases agendadas' : 'classes booked'}
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] dark:text-[#A7C7E7]">
              {isEs ? 'Reserva con al menos 4 horas de anticipación' : 'Book at least 4 hours in advance'}
            </span>
          </div>
        </div>

        {/* Week Switcher Navigation */}
        <div className="flex items-center gap-1.5 sm:gap-2 bg-[var(--bg-sunken)] dark:bg-[#1A3153] p-1.5 rounded-2xl border border-[var(--border-hairline)] dark:border-[#A7C7E7]/30 shadow-inner self-stretch md:self-auto justify-between">
          <button
            type="button"
            id="scheduler-prev-week-btn"
            disabled={weekOffset === 0}
            onClick={() => setWeekOffset(0)}
            className={`px-3 py-2 rounded-xl text-xs font-montserrat font-bold flex items-center gap-1 transition-all cursor-pointer ${
              weekOffset === 0
                ? 'bg-[#E09B30] text-[#1A3153] shadow-md'
                : 'text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA] disabled:opacity-40 disabled:cursor-not-allowed'
            }`}
          >
            <ChevronLeft size={14} />
            <span>{t.scheduling.currentWeek}</span>
          </button>

          <button
            type="button"
            id="scheduler-next-week-btn"
            disabled={weekOffset === 1}
            onClick={() => setWeekOffset(1)}
            className={`px-3 py-2 rounded-xl text-xs font-montserrat font-bold flex items-center gap-1 transition-all cursor-pointer ${
              weekOffset === 1
                ? 'bg-[#E09B30] text-[#1A3153] shadow-md'
                : 'text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA] disabled:opacity-40 disabled:cursor-not-allowed'
            }`}
          >
            <span>{t.scheduling.nextWeek}</span>
            <ChevronRight size={14} />
          </button>

          <button
            type="button"
            onClick={() => fetchBookings(true)}
            disabled={isLoading}
            className="p-2 rounded-xl text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA] hover:bg-black/5 dark:hover:bg-[#FAFAFA]/10 transition-colors cursor-pointer"
            title="Refresh schedule"
          >
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Upgrade Banner (If user has 0 weekly classes: Essential or Free) */}
      {!isStoreApp && maxWeeklyClasses === 0 && (
        <div
          id="free-plan-upgrade-banner"
          className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#12223a] to-[#1A3153] border-2 border-[#E09B30] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl animate-in fade-in"
        >
          <div className="space-y-1">
            <h3 className="font-montserrat font-extrabold text-sm sm:text-base text-[#FAFAFA] flex items-center gap-2">
              <Sparkles size={16} className="text-[#E09B30]" />
              <span>
                {userPlan === 'essential'
                  ? (isEs ? 'Plan Essential: Inmersión 100% Autónoma 24/7' : 'Essential Plan: 100% Autonomous 24/7 Immersion')
                  : (isEs ? 'Activa tu Plan para Agendar Clases en Vivo' : 'Activate a Plan to Book Live Classes')}
              </span>
            </h3>
            <p className="text-xs text-[#A7C7E7] max-w-xl">
              {userPlan === 'essential'
                ? (isEs
                    ? 'Tu Plan Essential incluye acceso 24/7 al Laboratorio de Voz y al Mapa Interactivo. Para sumar clases en vivo de 60 min con Teacher Ivan (3 por semana en Pro o 5 en Executive), solicita el cambio por WhatsApp.'
                    : 'Your Essential Plan includes 24/7 Voice Lab and Interactive Map access. To add 60-min live classes with Teacher Ivan (3/wk in Pro or 5/wk in Executive), request a plan switch on WhatsApp.')
                : (isEs
                    ? 'Tu cuenta gratuita incluye 5 sesiones diarias en el Laboratorio de Voz. Para reservar clases semanales de 1 hora (14:00 a 20:00 Bolivia), activa tu plan Pro (3 clases por semana) o Executive (5 clases por semana) por WhatsApp.'
                    : 'Your free account includes 5 daily Voice Lab sessions. To book weekly 1-hour live classes (14:00 to 20:00 Bolivia), activate your Pro (3 classes/wk) or Executive (5 classes/wk) plan on WhatsApp.')}
            </p>
          </div>
          <a
            id="scheduler-activate-whatsapp-btn"
            href={
              userPlan === 'essential'
                ? 'https://wa.me/59172878330?text=%C2%A1Hola%20Teacher%20Ivan!%20Tengo%20el%20Plan%20Essential%20en%20teacherivan.com%20y%20quiero%20hacer%20upgrade%20al%20Plan%20Pro%20(580%20BOB%2Fmes)%20o%20Executive%20(850%20BOB%2Fmes)%20para%20clases%201-a-1%20en%20vivo.'
                : 'https://wa.me/59172878330?text=%C2%A1Hola%20Teacher%20Ivan!%20Vi%20teacherivan.com%20y%20deseo%20activar%20mi%20plan%20de%20clases%201-a-1%20en%20vivo.'
            }
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider transition-all flex items-center gap-2 shadow-md shrink-0 cursor-pointer"
          >
            <MessageCircle size={15} />
            <span>
              {userPlan === 'essential'
                ? (isEs ? 'Upgrade a Pro / Executive por WhatsApp' : 'Upgrade to Pro / Executive on WhatsApp')
                : (isEs ? 'Activar Plan por WhatsApp' : 'Activate Plan on WhatsApp')}
            </span>
            <ExternalLink size={12} />
          </a>
        </div>
      )}

      {/* Notifications / Alerts */}
      {actionSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-600/30 dark:border-emerald-400/40 text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="text-xs hover:text-emerald-950 dark:hover:text-white cursor-pointer p-1"
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {actionError && (
        <div className="p-4 rounded-2xl bg-red-500/10 dark:bg-red-500/15 border border-red-600/30 dark:border-red-400/40 text-red-800 dark:text-red-200 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="text-red-600 dark:text-red-400 shrink-0" />
            <span>{actionError}</span>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            {!isStoreApp && (maxWeeklyClasses === 0 || userPlan === 'free') && (
              <a
                href="https://wa.me/59172878330?text=Hola%20Teacher%20Ivan!%20Quiero%20activar%20mi%20plan%20de%20clases%20de%20ingl%C3%A9s."
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 rounded-full bg-[#10b981] text-[#091326] font-montserrat font-bold text-[11px] uppercase tracking-wider flex items-center gap-1 cursor-pointer"
              >
                <MessageCircle size={12} />
                <span>WhatsApp</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs hover:text-red-950 dark:hover:text-white cursor-pointer p-1"
              aria-label="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Student Current Stage & Weekly Class Prep Summary Card */}
      <div
        id="class-prep-stage-card"
        className="p-4 sm:p-5 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[#1A3153] text-[#E09B30] text-[10px] font-montserrat font-black uppercase tracking-[0.15em] inline-flex items-center gap-1">
              <Target size={12} aria-hidden="true" />
              <span>{isEs ? 'Tu Etapa Actual en el Mapa Interactivo' : 'Your Live Interactive Map Stage'}</span>
            </span>
            <span className="text-xs font-mono font-bold text-[#9A6515] dark:text-[#E09B30] tabular-nums">
              {isEs
                ? `Semana ${liveStage.sectionNumber}/8 • ${liveStage.dayLabelEs || `Día ${liveStage.unitNumber}`}`
                : `Week ${liveStage.sectionNumber}/8 • ${liveStage.dayLabelEn || `Day ${liveStage.unitNumber}`}`}
            </span>
            <span className="text-xs font-inter text-[var(--text-secondary)] tabular-nums">
              {liveStage.completedUnitsCount ?? liveStage.completedLessonsCount}/{liveStage.totalUnitsCount ?? liveStage.totalLessonsCount}{' '}
              {isEs ? 'unidades completadas' : 'units completed'} •{' '}
              <strong>{liveStage.weeklyCompletionPct}%</strong>{' '}
              {isEs ? 'progreso semanal' : 'weekly progress'}
            </span>
          </div>
          <p className="font-montserrat font-bold text-sm text-[var(--text-primary)]">
            {liveStage.sectionTitle}: {liveStage.unitTitle}
          </p>
          <p className="font-inter text-xs text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">
              {isEs ? 'Enfoque actual:' : 'Current focus:'}
            </strong>{' '}
            {liveStage.currentFocus || focusSkill}
            {liveStage.weakSpot ? ` • ${isEs ? 'Refuerzo' : 'Practice area'}: ${liveStage.weakSpot}` : ''}
          </p>
        </div>

        {nextStudentBooking && (
          <button
            id="launch-next-class-prep-btn"
            type="button"
            onClick={() => handleLaunchPinnedClassLesson(nextStudentBooking)}
            className="px-4 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-sm cursor-pointer shrink-0"
          >
            <Play size={13} fill="currentColor" aria-hidden="true" />
            <span>
              {isEs ? 'Abrir Lección Seleccionada para Clase' : 'Launch Selected Lesson for Class'}
            </span>
          </button>
        )}
      </div>

      {/* Active Student Booking Highlight Cards */}
      {myBookings.length > 0 ? (
        <div className="space-y-3">
          {myBookings.map((booking) => (
            <div
              key={booking.id}
              id={`student-active-booking-${booking.id}`}
              className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-[#E09B30]/20 via-[#1A3153] to-[#12223a] border-2 border-[#E09B30] shadow-xl space-y-4"
            >
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#E09B30] text-[#1A3153] font-montserrat font-bold text-xs uppercase tracking-wider">
                      {t.scheduling.yourClass}
                    </span>
                    <span className="text-xs text-[#FAFAFA] font-bold">
                      {booking.date} ({booking.dayOfWeek})
                    </span>
                  </div>
                  <p className="font-montserrat font-extrabold text-base sm:text-lg text-[#FAFAFA] flex items-center gap-2">
                    <Clock size={18} className="text-[#E09B30]" />
                    <span>{booking.startTime} a {booking.endTime} (Hora Bolivia)</span>
                  </p>
                  <p className="text-xs text-[#A7C7E7]">
                    {isEs ? 'Objetivo:' : 'Goal:'} <span className="text-[#FAFAFA] font-semibold">{booking.learningGoal}</span>
                  </p>
                  {(() => {
                    const verifiedMeetUrl = getVerifiedMeetUrl(booking);
                    return verifiedMeetUrl ? (
                      <div
                        id={`booking-meet-access-${booking.id}`}
                        className="flex flex-wrap items-center gap-2 pt-1.5"
                      >
                        <a
                          id={`join-meet-btn-${booking.id}`}
                          href={verifiedMeetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-[#091326] font-montserrat font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition-colors"
                        >
                          <Video size={14} aria-hidden="true" />
                          <span>{isEs ? 'Unirse a Google Meet' : 'Join Google Meet'}</span>
                          <ExternalLink size={11} aria-hidden="true" />
                        </a>
                        <button
                          id={`copy-meet-btn-${booking.id}`}
                          type="button"
                          onClick={() => handleCopyMeetLink(booking)}
                          className="px-3 py-1.5 rounded-full bg-[#091326]/75 hover:bg-[#091326] border border-[#A7C7E7]/35 text-[#A7C7E7] hover:text-[#FAFAFA] font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedMeetId === booking.id ? (
                            <Check size={12} className="text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy size={12} aria-hidden="true" />
                          )}
                          <span>
                            {copiedMeetId === booking.id
                              ? isEs
                                ? 'Enlace copiado ✓'
                                : 'Link copied ✓'
                              : booking.meetingCode || 'Google Meet'}
                          </span>
                        </button>
                        <button
                          id={`download-ics-btn-${booking.id}`}
                          type="button"
                          onClick={() => downloadBookingIcs(booking)}
                          className="px-3 py-1.5 rounded-full bg-[#091326]/65 hover:bg-[#091326] border border-[#A7C7E7]/25 text-[#A7C7E7] hover:text-[#FAFAFA] font-montserrat font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CalendarPlus size={12} aria-hidden="true" />
                          <span>{isEs ? 'Calendario (.ics)' : 'Add to Calendar'}</span>
                        </button>
                      </div>
                    ) : (
                      <div
                        id={`booking-meet-pending-${booking.id}`}
                        className="flex flex-wrap items-center gap-2 pt-1.5"
                      >
                        <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 font-inter text-xs">
                          {isEs
                            ? 'Enlace de Google Meet pendiente de confirmación con Teacher Ivan'
                            : 'Google Meet link pending confirmation with Teacher Ivan'}
                        </span>
                        <a
                          id={`pending-meet-whatsapp-${booking.id}`}
                          href={getWhatsAppConfirmationUrl(booking)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-full bg-[#25D366]/20 hover:bg-[#25D366]/30 border border-[#25D366]/50 text-[#FAFAFA] font-montserrat font-bold text-[11px] inline-flex items-center gap-1.5"
                        >
                          <MessageCircle size={12} aria-hidden="true" />
                          <span>{isEs ? 'Solicitar enlace por WhatsApp' : 'Request link on WhatsApp'}</span>
                        </a>
                        <button
                          id={`download-ics-btn-${booking.id}`}
                          type="button"
                          onClick={() => downloadBookingIcs(booking)}
                          className="px-3 py-1.5 rounded-full bg-[#091326]/65 hover:bg-[#091326] border border-[#A7C7E7]/25 text-[#A7C7E7] hover:text-[#FAFAFA] font-montserrat font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CalendarPlus size={12} aria-hidden="true" />
                          <span>{isEs ? 'Calendario (.ics)' : 'Add to Calendar'}</span>
                        </button>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                  <button
                    id={`launch-class-lesson-btn-${booking.id}`}
                    type="button"
                    onClick={() => handleLaunchPinnedClassLesson(booking)}
                    className="px-4 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 shadow-md cursor-pointer"
                  >
                    <Play size={13} fill="currentColor" aria-hidden="true" />
                    <span>
                      {isEs ? 'Practicar Lección en Clase' : 'Launch Lesson for Class'}
                    </span>
                  </button>

                  <a
                    id={`confirm-booking-whatsapp-btn-${booking.id}`}
                    href={getWhatsAppConfirmationUrl(booking)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2.5 rounded-full bg-[#10b981] hover:bg-[#059669] text-white font-montserrat font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 cursor-pointer"
                  >
                    <MessageCircle size={15} />
                    <span>{t.scheduling.confirmWhatsApp}</span>
                    <ExternalLink size={12} />
                  </a>

                  <button
                    id={`reschedule-booking-btn-${booking.id}`}
                    type="button"
                    onClick={() =>
                      setReschedulingBooking((curr) => (curr?.id === booking.id ? null : booking))
                    }
                    disabled={isLoading}
                    className={`px-4 py-2.5 rounded-full border font-montserrat font-bold text-xs uppercase tracking-wider transition-all cursor-pointer ${
                      reschedulingBooking?.id === booking.id
                        ? 'bg-[#E09B30] text-[#091326] border-[#E09B30]'
                        : 'bg-[#FAFAFA]/10 hover:bg-[#E09B30]/20 text-[#E09B30] border-[#E09B30]/40'
                    }`}
                  >
                    {reschedulingBooking?.id === booking.id
                      ? isEs
                        ? 'Seleccionando horario...'
                        : 'Picking new slot...'
                      : isEs
                      ? 'Reprogramar'
                      : 'Reschedule'}
                  </button>

                  <button
                    id={`cancel-booking-btn-${booking.id}`}
                    type="button"
                    onClick={() => handleCancelBooking(booking.id)}
                    disabled={isLoading}
                    className="px-4 py-2.5 rounded-full bg-[#FAFAFA]/10 hover:bg-red-500/20 text-red-300 border border-red-400/30 font-montserrat font-bold text-xs uppercase tracking-wider transition-all cursor-pointer"
                  >
                    {isEs ? 'Cancelar' : 'Cancel'}
                  </button>
                </div>
              </div>

              {/* Focus in Weekly Class Picker */}
              <div className="pt-3 border-t border-[#A7C7E7]/20 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-montserrat font-bold text-[#E09B30] uppercase tracking-wider inline-flex items-center gap-1.5">
                    <Pin size={12} aria-hidden="true" />
                    <span>
                      {isEs
                        ? 'Enfoque para esta Clase 1-a-1 (Elige 1 o más lecciones):'
                        : 'Focus in Weekly Class (Select 1 or more lessons):'}
                    </span>
                  </span>
                  {savingFocusBookingId === booking.id && (
                    <span className="text-[11px] text-[#A7C7E7]">
                      {isEs ? 'Guardando...' : 'Saving...'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {selectableLessons.slice(0, 10).map((lessonOpt) => {
                    const isPinned = Boolean(
                      booking.focusLessons?.some((f) => f.id === lessonOpt.id)
                    );
                    const dayTag = isEs
                      ? lessonOpt.dayLabelEs.slice(0, 3)
                      : lessonOpt.dayLabelEn.slice(0, 3);
                    const label = `${dayTag}: ${isEs ? lessonOpt.titleEs : lessonOpt.titleEn}`;
                    return (
                      <button
                        key={lessonOpt.id}
                        type="button"
                        onClick={() =>
                          handleToggleFocusLesson(booking, {
                            id: lessonOpt.id,
                            title: isEs ? lessonOpt.titleEs : lessonOpt.titleEn,
                            cefrBand: lessonOpt.cefrBand,
                            unitLabel: `${isEs ? 'S' : 'W'}${lessonOpt.weekNumber}·${dayTag}`,
                            source: lessonOpt.source || 'path',
                          })
                        }
                        className={`px-3 py-1 rounded-full text-[11px] font-inter border inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                          isPinned
                            ? 'bg-[#E09B30] text-[#091326] border-[#E09B30] font-bold shadow-xs'
                            : 'bg-[#091326]/60 text-[#A7C7E7] border-[#A7C7E7]/30 hover:border-[#E09B30]'
                        }`}
                      >
                        <BookOpen size={11} aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] dark:bg-[#12223a] border border-[var(--border-hairline)] dark:border-[#A7C7E7]/25 text-xs text-[var(--text-secondary)] dark:text-[#A7C7E7] flex items-center gap-2.5">
          <Clock size={16} className="text-[#9A6515] dark:text-[#E09B30] shrink-0" />
          <span>{t.scheduling.noBookingYet}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DESKTOP 5-COLUMN SCHEDULE GRID (>=768px): FULL WEEK VIEW                   */}
      {/* ========================================================================= */}
      {reschedulingBooking && (
        <div
          id="reschedule-mode-banner"
          className="p-4 rounded-2xl bg-[#E09B30]/15 border-2 border-[#E09B30] text-[var(--text-primary)] dark:text-[#FAFAFA] flex flex-wrap items-center justify-between gap-3 animate-in fade-in"
        >
          <div className="flex items-center gap-2 text-xs font-montserrat font-bold">
            <Clock size={16} className="text-[#E09B30] shrink-0" />
            <span>
              {isEs
                ? `Modo Reprogramación: haz clic en un nuevo horario disponible para mover tu clase del ${reschedulingBooking.date} (${reschedulingBooking.startTime}).`
                : `Reschedule Mode: click any available time slot below to move your ${reschedulingBooking.date} (${reschedulingBooking.startTime}) class.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setReschedulingBooking(null)}
            className="px-3.5 py-1.5 rounded-full bg-[#1A3153] text-[#FAFAFA] hover:bg-[#091326] text-xs font-montserrat font-bold cursor-pointer"
          >
            {isEs ? 'Salir de Reprogramación' : 'Cancel Reschedule'}
          </button>
        </div>
      )}

      <div className="rounded-3xl bg-[var(--bg-surface)] dark:bg-[#12223a] border border-[var(--border-hairline)] dark:border-[#A7C7E7]/30 shadow-2xl p-6 overflow-hidden">
        <div>
          {/* Day Columns Header */}
          <div className="grid grid-cols-5 gap-3 pb-4 border-b border-[var(--border-hairline)] dark:border-[#A7C7E7]/20 text-center">
            {weekDays.map((d) => (
              <div key={d.dateStr} className="p-3 rounded-2xl bg-[var(--bg-sunken)] dark:bg-[#1A3153]/80 border border-[var(--border-hairline)] dark:border-[#A7C7E7]/25">
                <div className="font-montserrat font-extrabold text-sm text-[var(--text-primary)] dark:text-[#FAFAFA]">
                  {d.dayName}
                </div>
                <div className="font-inter text-xs text-[#9A6515] dark:text-[#E09B30] font-semibold mt-0.5">
                  {d.displayDate}
                </div>
              </div>
            ))}
          </div>

          {/* Time Slots Rows */}
          <div className="space-y-3 pt-4">
            {VALID_HOURS.map((hour) => (
              <div key={hour.start} className="grid grid-cols-5 gap-3">
                {weekDays.map((day) => {
                  const existingBooking = bookings.find(
                    (b) => b.date === day.dateStr && b.startTime === hour.start
                  );
                  const isMySlot = Boolean(
                    existingBooking &&
                      (existingBooking.studentId === user.id ||
                        existingBooking.studentEmail.toLowerCase().trim() === normUserEmail)
                  );
                  const isBookedByOther = Boolean(existingBooking && !isMySlot);
                  const slotStartMs = getSlotStartTimestampMs(day.dateStr, hour.start);
                  const isPastSlot = Number.isFinite(slotStartMs) && slotStartMs <= nowMs;
                  const isLeadTimeLocked = !isMySlot && !isBookedByOther && isSlotTooSoon(day.dateStr, hour.start, nowMs);

                  if (isMySlot) {
                    return (
                      <div
                        key={`${day.dateStr}-${hour.start}`}
                        id={`slot-${day.dateStr}-${hour.start.replace(':', '')}`}
                        className="p-3.5 rounded-2xl bg-[#E09B30] text-[#1A3153] border-2 border-[#FAFAFA] shadow-md flex flex-col justify-between transition-all"
                      >
                        <div className="flex items-center justify-between text-xs font-montserrat font-extrabold">
                          <span>{hour.label}</span>
                          <UserCheck size={14} />
                        </div>
                        <div className="text-[11px] font-bold mt-2 truncate">
                          {t.scheduling.yourClass}
                        </div>
                      </div>
                    );
                  }

                  if (isBookedByOther) {
                    return (
                      <div
                        key={`${day.dateStr}-${hour.start}`}
                        id={`slot-${day.dateStr}-${hour.start.replace(':', '')}`}
                        className="p-3.5 rounded-2xl bg-[var(--bg-sunken)]/60 dark:bg-[#1A3153]/40 border border-[var(--border-hairline)]/40 dark:border-[#A7C7E7]/15 text-[var(--text-secondary)]/50 dark:text-[#A7C7E7]/40 flex flex-col justify-between cursor-not-allowed select-none"
                        title={t.scheduling.bookedSlot}
                      >
                        <div className="text-xs font-montserrat font-semibold">
                          {hour.label}
                        </div>
                        <div className="text-[10px] uppercase font-bold tracking-wider mt-2">
                          {t.scheduling.bookedSlot}
                        </div>
                      </div>
                    );
                  }

                  if (isLeadTimeLocked) {
                    return (
                      <button
                        key={`${day.dateStr}-${hour.start}`}
                        id={`slot-${day.dateStr}-${hour.start.replace(':', '')}`}
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="p-3.5 rounded-2xl bg-[var(--bg-sunken)]/70 dark:bg-[#1A3153]/45 border border-[var(--border-hairline)] dark:border-[#A7C7E7]/15 text-[var(--text-secondary)]/65 dark:text-[#A7C7E7]/50 flex flex-col justify-between cursor-not-allowed select-none text-left"
                        title={
                          isEs
                            ? 'Solo puedes reservar con al menos 4 horas de anticipación.'
                            : 'Bookings require at least 4 hours advance notice.'
                        }
                      >
                        <div className="text-xs font-montserrat font-semibold flex items-center justify-between w-full">
                          <span>{hour.label}</span>
                          <Clock size={12} className="opacity-50" />
                        </div>
                        <div className="text-[10px] uppercase font-bold tracking-wider mt-2">
                          {isPastSlot
                            ? isEs
                              ? 'Pasado'
                              : 'Past'
                            : isEs
                            ? 'Cerrado (<4 h)'
                            : 'Closed (<4h)'}
                        </div>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={`${day.dateStr}-${hour.start}`}
                      id={`slot-${day.dateStr}-${hour.start.replace(':', '')}`}
                      type="button"
                      disabled={isLoading}
                      onClick={() =>
                        reschedulingBooking
                          ? handleRescheduleToSlot(reschedulingBooking, day.dateStr, hour.start)
                          : handleBookSlot(day.dateStr, hour.start)
                      }
                      className={`p-3.5 rounded-2xl bg-[var(--bg-sunken)] dark:bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[#E09B30] hover:text-[#1A3153] border transition-all duration-150 flex flex-col justify-between cursor-pointer group shadow-sm hover:shadow-md hover:scale-[1.02] ${
                        reschedulingBooking
                          ? 'border-[#E09B30] ring-2 ring-[#E09B30]/35'
                          : 'border-[var(--border-hairline)]'
                      }`}
                      title={
                        reschedulingBooking
                          ? `Move class to ${day.dayName} at ${hour.label}`
                          : `Book ${day.dayName} at ${hour.label}`
                      }
                    >
                      <div className="text-xs font-montserrat font-bold flex items-center justify-between w-full">
                        <span>{hour.label}</span>
                        <CalendarIcon size={12} className="opacity-40 group-hover:opacity-100" />
                      </div>
                      <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[var(--text-secondary)] group-hover:text-[#1A3153] mt-2">
                        {reschedulingBooking
                          ? isEs
                            ? 'Mover a este horario'
                            : 'Move to this slot'
                          : t.scheduling.availableSlot}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};

export default ClassSchedulerView;
