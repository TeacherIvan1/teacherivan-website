import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { userStore, type StudentLearningStage } from './userStore.js';
import {
  extractMeetingCode,
  isValidGoogleMeetUrl,
  isConfirmedMeetStatus,
  normalizeVerifiedMeetUrl,
  type MeetProvisionStatus,
  type MeetProvider,
} from './googleMeetService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type BookingStartTime = '14:00' | '15:00' | '16:00' | '17:00' | '18:00' | '19:00';
export type BookingEndTime = '15:00' | '16:00' | '17:00' | '18:00' | '19:00' | '20:00';

export interface BookingFocusLesson {
  id: string;
  title: string;
  cefrBand?: string;
  unitLabel?: string;
  source?: 'path' | 'custom';
}

export const MIN_BOOKING_LEAD_TIME_HOURS = 4;
export const MIN_BOOKING_LEAD_TIME_MS = MIN_BOOKING_LEAD_TIME_HOURS * 60 * 60 * 1000;

export function getSlotStartTimestampMs(dateStr: string, startTime: string): number {
  return Date.parse(`${dateStr}T${startTime}:00-04:00`);
}

export function isSlotWithinLeadTime(
  dateStr: string,
  startTime: string,
  nowMs: number = Date.now()
): boolean {
  const slotStartMs = getSlotStartTimestampMs(dateStr, startTime);
  if (!Number.isFinite(slotStartMs)) return true;
  return slotStartMs - nowMs < MIN_BOOKING_LEAD_TIME_MS;
}

export const VALID_SLOTS: { start: BookingStartTime; end: BookingEndTime }[] = [
  { start: '14:00', end: '15:00' },
  { start: '15:00', end: '16:00' },
  { start: '16:00', end: '17:00' },
  { start: '17:00', end: '18:00' },
  { start: '18:00', end: '19:00' },
  { start: '19:00', end: '20:00' },
];

export interface Booking {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentCountry: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
  startTime: BookingStartTime;
  endTime: BookingEndTime;
  learningGoal: string;
  status?: 'confirmed' | 'cancelled';
  meetLink?: string;
  meetUrl?: string;
  meetingCode?: string;
  meetStatus?: MeetProvisionStatus | 'auto_generated';
  meetEventId?: string;
  calendarEventId?: string;
  meetProvider?: MeetProvider;
  focusLessons?: BookingFocusLesson[];
  studentStageSnapshot?: StudentLearningStage;
  createdAt: string;
  updatedAt?: string;
}

export class BookingStore {
  private dataFilePath: string;
  private cancelledFilePath: string;
  private bookings: Map<string, Booking> = new Map(); // key = id
  private cancelledBookingIds: Set<string> = new Set();
  private onSaveHook?: () => void;

  public setOnSaveHook(hook: () => void): void {
    this.onSaveHook = hook;
  }

  constructor(customPath?: string) {
    const isTestEnv =
      process.env.NODE_ENV === 'test' ||
      Boolean(process.env.VITEST) ||
      Boolean(process.env.JEST_WORKER_ID);

    if (customPath) {
      this.dataFilePath = customPath;
    } else if (process.env.USER_DATA_DIR) {
      const dataDir = path.resolve(process.env.USER_DATA_DIR);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.dataFilePath = path.join(dataDir, 'bookings.json');
    } else if (isTestEnv) {
      const testDir = path.join(os.tmpdir(), 'teacherivan-test-data');
      if (!fs.existsSync(testDir)) {
        fs.mkdirSync(testDir, { recursive: true });
      }
      this.dataFilePath = path.join(testDir, `bookings-${process.pid}.json`);
    } else {
      const dataDir = path.resolve(__dirname, '../../data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.dataFilePath = path.join(dataDir, 'bookings.json');
    }
    this.cancelledFilePath = `${this.dataFilePath}.cancelled.json`;
    this.loadFromDisk();
  }

  public loadFromDisk(): void {
    try {
      this.cancelledBookingIds.clear();
      if (fs.existsSync(this.cancelledFilePath)) {
        const rawCancelled = fs.readFileSync(this.cancelledFilePath, 'utf8');
        if (rawCancelled.trim()) {
          const cancelledList: unknown = JSON.parse(rawCancelled);
          if (Array.isArray(cancelledList)) {
            for (const cid of cancelledList) {
              if (typeof cid === 'string' && cid.trim()) {
                this.cancelledBookingIds.add(cid.trim());
              }
            }
          }
        }
      }

      if (fs.existsSync(this.dataFilePath)) {
        const raw = fs.readFileSync(this.dataFilePath, 'utf8');
        if (raw.trim()) {
          const list: Booking[] = JSON.parse(raw);
          this.bookings.clear();
          for (const b of list) {
            if (!b || !b.id) continue;
            if (b.status === 'cancelled') {
              this.cancelledBookingIds.add(b.id);
              continue;
            }
            if (this.cancelledBookingIds.has(b.id)) continue;
            this.bookings.set(b.id, this.sanitizeBookingMeetFields({ ...b, status: 'confirmed' }));
          }
        }
      } else {
        this.saveToDisk();
      }
    } catch (err) {
      console.error('[BookingStore] Error loading bookings from disk:', err);
      this.bookings = new Map();
    }
  }

  public saveCancelledToDisk(): void {
    try {
      const dir = path.dirname(this.cancelledFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const list = Array.from(this.cancelledBookingIds).slice(-500);
      const tmpPath = `${this.cancelledFilePath}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2), 'utf8');
      try {
        fs.renameSync(tmpPath, this.cancelledFilePath);
      } catch (renameErr: any) {
        if (renameErr.code === 'EPERM' || renameErr.code === 'EBUSY') {
          fs.copyFileSync(tmpPath, this.cancelledFilePath);
          try { fs.unlinkSync(tmpPath); } catch {}
        } else {
          throw renameErr;
        }
      }
      this.onSaveHook?.();
    } catch (err) {
      console.error('[BookingStore] Error writing cancelled booking IDs to disk:', err);
    }
  }

  public saveToDisk(): void {
    try {
      const dir = path.dirname(this.dataFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const list = Array.from(this.bookings.values());
      const tmpPath = `${this.dataFilePath}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2), 'utf8');
      try {
        fs.renameSync(tmpPath, this.dataFilePath);
      } catch (renameErr: any) {
        if (renameErr.code === 'EPERM' || renameErr.code === 'EBUSY') {
          fs.copyFileSync(tmpPath, this.dataFilePath);
          try { fs.unlinkSync(tmpPath); } catch {}
        } else {
          throw renameErr;
        }
      }
      this.onSaveHook?.();
    } catch (err) {
      console.error('[BookingStore] Error writing bookings to disk:', err);
    }
  }

  public getCancelledBookingIds(): string[] {
    return Array.from(this.cancelledBookingIds);
  }

  public isCancelled(id: string): boolean {
    return this.cancelledBookingIds.has(id);
  }

  public markCancelled(id: string): void {
    if (!id) return;
    this.cancelledBookingIds.add(id);
    const hadActive = this.bookings.delete(id);
    if (hadActive) {
      this.saveToDisk();
    }
    this.saveCancelledToDisk();
  }

  public rehydrateBookings(incomingBookings: Booking[], incomingCancelledIds?: string[]): Booking[] {
    if (Array.isArray(incomingCancelledIds)) {
      for (const cid of incomingCancelledIds) {
        if (typeof cid === 'string' && cid.trim()) {
          this.cancelledBookingIds.add(cid.trim());
          this.bookings.delete(cid.trim());
        }
      }
    }

    if (Array.isArray(incomingBookings)) {
      for (const b of incomingBookings) {
        if (!b || !b.id) continue;
        if (b.status === 'cancelled') {
          this.cancelledBookingIds.add(b.id);
          this.bookings.delete(b.id);
          continue;
        }
        if (this.cancelledBookingIds.has(b.id)) continue;
        if (!this.bookings.has(b.id)) {
          this.bookings.set(b.id, this.sanitizeBookingMeetFields({ ...b, status: 'confirmed' }));
        }
      }
    }

    this.saveToDisk();
    this.saveCancelledToDisk();
    return this.getAllBookings();
  }

  public getAllBookings(): Booking[] {
    return Array.from(this.bookings.values())
      .filter((b) => b.status !== 'cancelled' && !this.cancelledBookingIds.has(b.id))
      .sort((a, b) => {
        const cmpDate = a.date.localeCompare(b.date);
        if (cmpDate !== 0) return cmpDate;
        return a.startTime.localeCompare(b.startTime);
      });
  }

  public getBookingsForStudent(studentIdOrEmail: string): Booking[] {
    if (!studentIdOrEmail) return [];
    const norm = studentIdOrEmail.trim().toLowerCase();
    return this.getAllBookings().filter(
      (b) => b.studentId === studentIdOrEmail || (b.studentEmail && b.studentEmail.toLowerCase() === norm)
    );
  }

  public getBookingsForWeek(weekStartIso: string): Booking[] {
    // Calculate week start and week end (7 days)
    const startDate = new Date(weekStartIso);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(startDate);
    endDate.setDate(startDate.getDate() + 7);

    return this.getAllBookings().filter((b) => {
      const bDate = new Date(`${b.date}T00:00:00`);
      return bDate >= startDate && bDate < endDate;
    });
  }

  public getBookingById(id: string): Booking | undefined {
    return this.bookings.get(id);
  }

  public getDayOfWeek(dateStr: string): 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | null {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return null;
    const date = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const day = date.getDay(); // 0 = Sun, 1 = Mon, ... 5 = Fri, 6 = Sat
    switch (day) {
      case 1: return 'Monday';
      case 2: return 'Tuesday';
      case 3: return 'Wednesday';
      case 4: return 'Thursday';
      case 5: return 'Friday';
      default: return null;
    }
  }

  public getWeekStart(dateStr: string): string {
    const parts = dateStr.split('-');
    const date = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const day = date.getDay(); // 0 is Sun, 1 is Mon
    const diff = date.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
    const monday = new Date(date.setDate(diff));
    return monday.toISOString().split('T')[0];
  }

  public createBooking(data: {
    studentId: string;
    studentName: string;
    studentEmail: string;
    studentCountry: string;
    date: string; // YYYY-MM-DD
    startTime: BookingStartTime;
    learningGoal?: string;
    maxWeeklyClasses?: number;
    focusLessons?: BookingFocusLesson[];
    studentStageSnapshot?: StudentLearningStage;
    meetLink?: string;
    meetUrl?: string;
    meetingCode?: string;
    meetStatus?: MeetProvisionStatus;
    meetEventId?: string;
    calendarEventId?: string;
    meetProvider?: MeetProvider;
    nowMs?: number;
  }): Booking {
    // 1. Verify Day of Week (Monday to Friday only)
    const dayOfWeek = this.getDayOfWeek(data.date);
    if (!dayOfWeek) {
      throw new Error('Classes can only be scheduled Monday through Friday.');
    }

    // 2. Verify Valid Time Slot
    const slot = VALID_SLOTS.find((s) => s.start === data.startTime);
    if (!slot) {
      throw new Error('Invalid class time slot. Available hours are 14:00 to 20:00.');
    }

    // 2b. Require at least 4 hours advance notice before the class start time
    if (isSlotWithinLeadTime(data.date, slot.start, data.nowMs)) {
      throw new Error('Classes must be booked at least 4 hours before the start time.');
    }

    // 3. Prevent Double Booking of the exact slot by another student
    for (const b of this.bookings.values()) {
      if (b.date === data.date && b.startTime === data.startTime) {
        throw new Error(`The slot on ${data.date} at ${data.startTime} is already booked.`);
      }
    }

    // 4. Verify Student Plan & Weekly Limit
    const user = userStore.findById(data.studentId) || userStore.findByEmail(data.studentEmail);
    const plan = user?.plan;
    let allowedWeekly = data.maxWeeklyClasses;

    if (allowedWeekly === undefined) {
      if (user) {
        if (user.role === 'admin') {
          allowedWeekly = 99;
        } else if (plan === 'free' || !plan) {
          allowedWeekly = 0;
        } else if (plan === 'essential') {
          // Essential (300 BOB) is 100% autonomous 24/7 Voice Lab + Custom Resources (0 live 1-on-1 classes)
          allowedWeekly = 0;
        } else if (plan === 'pro') {
          // Pro (580 BOB) includes 3 live 1-on-1 classes per week
          allowedWeekly = 3;
        } else if (plan === 'executive') {
          // Executive (850 BOB) includes 5 live 1-on-1 classes per week (daily Mon–Fri)
          allowedWeekly = 5;
        } else {
          allowedWeekly = user.maxWeeklyClasses ?? 0;
        }
      } else {
        // Fallback for tests or direct calls
        allowedWeekly = 1;
      }
    }

    if (allowedWeekly === 0) {
      if (plan === 'essential') {
        throw new Error(
          'El Plan Essential (300 BOB) es 100% autónomo (Laboratorio de Voz 24/7 y Mapa Interactivo). Para agendar clases en vivo 1 a 1, actualiza al Plan Pro (580 BOB, 3 clases por semana) o Executive (850 BOB, 5 clases por semana).'
        );
      }
      throw new Error(
        'El plan Gratuito no incluye clases en vivo 1 a 1. Activa el Plan Pro (580 BOB, 3 clases por semana) o Executive (850 BOB, 5 clases por semana) por WhatsApp para agendar.'
      );
    }

    // 5. Limit active bookings per student per week according to plan
    const targetWeekStart = this.getWeekStart(data.date);
    const existingInWeek = Array.from(this.bookings.values()).filter(
      (b) =>
        (b.studentId === data.studentId || b.studentEmail.toLowerCase() === data.studentEmail.toLowerCase()) &&
        this.getWeekStart(b.date) === targetWeekStart
    );

    if (existingInWeek.length >= allowedWeekly) {
      if (allowedWeekly === 1) {
        throw new Error(
          `You already have a class scheduled on ${existingInWeek[0].date} at ${existingInWeek[0].startTime}. Please reschedule or cancel it first.`
        );
      } else {
        throw new Error(
          `Has alcanzado el límite de ${allowedWeekly} clases para esta semana con tu plan actual. Por favor reprograma o cancela una clase previa.`
        );
      }
    }

    const id = `bkg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const candidateLink = normalizeVerifiedMeetUrl(data.meetLink || data.meetUrl);
    const hasConfirmedLink = Boolean(
      candidateLink && (!data.meetStatus || isConfirmedMeetStatus(data.meetStatus))
    );
    const resolvedMeetLink = hasConfirmedLink && candidateLink ? candidateLink : '';
    const resolvedCode = resolvedMeetLink ? (data.meetingCode || extractMeetingCode(resolvedMeetLink)).trim() : '';
    const eventId = data.meetEventId || data.calendarEventId;

    const newBooking: Booking = {
      id,
      studentId: data.studentId,
      studentName: data.studentName.trim(),
      studentEmail: data.studentEmail.trim().toLowerCase(),
      studentCountry: data.studentCountry || 'Bolivia',
      date: data.date,
      dayOfWeek,
      startTime: slot.start,
      endTime: slot.end,
      learningGoal: data.learningGoal ? data.learningGoal.trim() : 'General Fluency & Pronunciation',
      status: 'confirmed',
      meetLink: resolvedMeetLink,
      meetUrl: resolvedMeetLink,
      meetingCode: resolvedCode,
      meetStatus: resolvedMeetLink ? 'confirmed' : 'pending_host_link',
      meetProvider: resolvedMeetLink
        ? data.meetProvider || (eventId ? 'google-calendar-meet' : 'configured-room')
        : 'pending',
      ...(eventId ? { meetEventId: eventId, calendarEventId: eventId } : {}),
      ...(Array.isArray(data.focusLessons) && data.focusLessons.length > 0 ? { focusLessons: data.focusLessons } : {}),
      ...(data.studentStageSnapshot ? { studentStageSnapshot: data.studentStageSnapshot } : {}),
      createdAt: new Date().toISOString(),
    };

    this.bookings.set(newBooking.id, newBooking);
    this.saveToDisk();
    return newBooking;
  }

  private sanitizeBookingMeetFields(booking: Booking): Booking {
    const rawUrl = booking.meetLink || booking.meetUrl;
    const rawStatus = booking.meetStatus as string | undefined;
    const verifiedUrl =
      rawStatus !== 'auto_generated' &&
      (!rawStatus || isConfirmedMeetStatus(rawStatus)) &&
      isValidGoogleMeetUrl(rawUrl)
        ? normalizeVerifiedMeetUrl(rawUrl)
        : null;

    if (!verifiedUrl) {
      const eventId = booking.meetEventId || booking.calendarEventId;
      return {
        ...booking,
        meetLink: '',
        meetUrl: '',
        meetingCode: '',
        meetStatus: 'pending_host_link',
        meetProvider: 'pending',
        ...(eventId ? { meetEventId: eventId, calendarEventId: eventId } : {}),
      };
    }

    const eventId = booking.meetEventId || booking.calendarEventId;
    return {
      ...booking,
      meetLink: verifiedUrl,
      meetUrl: verifiedUrl,
      meetingCode: extractMeetingCode(verifiedUrl),
      meetStatus: 'confirmed',
      meetProvider: booking.meetProvider || (eventId ? 'google-calendar-meet' : 'configured-room'),
      ...(eventId ? { meetEventId: eventId, calendarEventId: eventId } : {}),
    };
  }

  public updateBookingMeetLink(id: string, rawMeetLink: string): Booking {
    const booking = this.bookings.get(id);
    if (!booking || booking.status === 'cancelled' || this.cancelledBookingIds.has(id)) {
      throw new Error('Booking not found or already cancelled.');
    }
    const verified = normalizeVerifiedMeetUrl(rawMeetLink);
    if (!verified) {
      throw new Error('Please enter a valid Google Meet link (https://meet.google.com/xxx-yyyy-zzz).');
    }
    const eventId = booking.meetEventId || booking.calendarEventId;
    const updated: Booking = {
      ...booking,
      meetLink: verified,
      meetUrl: verified,
      meetingCode: extractMeetingCode(verified),
      meetStatus: 'confirmed',
      meetProvider: eventId ? 'google-calendar-meet' : 'configured-room',
      updatedAt: new Date().toISOString(),
    };
    this.bookings.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  public rescheduleBooking(
    id: string,
    updates: {
      date: string;
      startTime: BookingStartTime;
      meetLink?: string;
      meetUrl?: string;
      meetingCode?: string;
      meetStatus?: MeetProvisionStatus;
      meetEventId?: string;
      calendarEventId?: string;
      meetProvider?: MeetProvider;
      nowMs?: number;
    }
  ): Booking {
    const existing = this.bookings.get(id);
    if (!existing || existing.status === 'cancelled' || this.cancelledBookingIds.has(id)) {
      throw new Error('Booking not found or already cancelled.');
    }

    const dayOfWeek = this.getDayOfWeek(updates.date);
    if (!dayOfWeek) {
      throw new Error('Classes can only be scheduled Monday through Friday.');
    }

    const slot = VALID_SLOTS.find((s) => s.start === updates.startTime);
    if (!slot) {
      throw new Error('Invalid class time slot. Available hours are 14:00 to 20:00.');
    }

    if (isSlotWithinLeadTime(updates.date, slot.start, updates.nowMs)) {
      throw new Error('Classes must be booked at least 4 hours before the start time.');
    }

    for (const b of this.bookings.values()) {
      if (b.id !== id && b.status !== 'cancelled' && b.date === updates.date && b.startTime === updates.startTime) {
        throw new Error(`The slot on ${updates.date} at ${updates.startTime} is already booked.`);
      }
    }

    const updateUrl = normalizeVerifiedMeetUrl(updates.meetLink || updates.meetUrl);
    const existingSanitized = this.sanitizeBookingMeetFields(existing);
    const resolvedMeetLink =
      updateUrl && (!updates.meetStatus || isConfirmedMeetStatus(updates.meetStatus))
        ? updateUrl
        : existingSanitized.meetLink || '';
    const resolvedCode = resolvedMeetLink
      ? (updates.meetingCode || extractMeetingCode(resolvedMeetLink)).trim()
      : '';
    const eventId =
      updates.meetEventId ||
      updates.calendarEventId ||
      existing.meetEventId ||
      existing.calendarEventId;

    const updated: Booking = {
      ...existing,
      date: updates.date,
      dayOfWeek,
      startTime: slot.start,
      endTime: slot.end,
      status: 'confirmed',
      meetLink: resolvedMeetLink,
      meetUrl: resolvedMeetLink,
      meetingCode: resolvedCode,
      meetStatus: resolvedMeetLink ? 'confirmed' : 'pending_host_link',
      meetProvider: resolvedMeetLink
        ? updates.meetProvider || existingSanitized.meetProvider || (eventId ? 'google-calendar-meet' : 'configured-room')
        : 'pending',
      ...(eventId ? { meetEventId: eventId, calendarEventId: eventId } : {}),
      updatedAt: new Date().toISOString(),
    };

    this.bookings.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  public updateBookingFocusLessons(
    id: string,
    focusLessons: BookingFocusLesson[],
    studentStageSnapshot?: StudentLearningStage
  ): Booking | null {
    const booking = this.bookings.get(id);
    if (!booking) return null;

    const sanitizedLessons: BookingFocusLesson[] = (Array.isArray(focusLessons) ? focusLessons : [])
      .filter((item) => item && typeof item.id === 'string' && item.id.trim() && typeof item.title === 'string' && item.title.trim())
      .map((item) => ({
        id: item.id.trim(),
        title: item.title.trim(),
        cefrBand: item.cefrBand,
        unitLabel: item.unitLabel,
        source: item.source === 'custom' ? 'custom' : 'path',
      }));

    const updated: Booking = {
      ...booking,
      focusLessons: sanitizedLessons,
      ...(studentStageSnapshot ? { studentStageSnapshot } : {}),
    };
    this.bookings.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  public deleteBooking(id: string, studentIdOrEmail?: string): boolean {
    const booking = this.bookings.get(id);
    if (!booking) return false;

    // Optional student ownership check if provided
    if (studentIdOrEmail) {
      const match =
        booking.studentId === studentIdOrEmail ||
        booking.studentEmail.toLowerCase() === studentIdOrEmail.toLowerCase();
      if (!match) {
        throw new Error('Unauthorized to cancel this booking.');
      }
    }

    this.bookings.delete(id);
    this.cancelledBookingIds.add(id);
    this.saveToDisk();
    this.saveCancelledToDisk();
    return true;
  }
}

export const bookingStore = new BookingStore();
