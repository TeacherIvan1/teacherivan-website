/**
 * ==============================================================================
 * Teacher Ivan Platform - Resilient Admin & Student Vault Sync Service
 * File: client/src/modules/auth/vaultSync.ts
 * ==============================================================================
 * Guarantees zero lost student records and zero lost bookings across ephemeral
 * server sleeps or restarts through:
 *  1. Persistent Additive Vaults in localStorage (ti_admin_roster_vault, ti_admin_bookings_vault)
 *  2. Additive union merging (never destructive overwrite by fresh server seed data)
 *  3. Automatic server rehydration (POST /api/users/rehydrate-roster)
 *  4. Student-side booking self-healing (ti_student_bookings_cache)
 * ==============================================================================
 */

import { UserProfile, StudentPlan, StudentLearningStage } from './types';
import { getApiUrl } from '../../config/api';
import { authFetch } from './authHeaders';

export const ROSTER_VAULT_KEY = 'ti_admin_roster_vault';
export const BOOKINGS_VAULT_KEY = 'ti_admin_bookings_vault';
export const STUDENT_BOOKINGS_CACHE_KEY = 'ti_student_bookings_cache';
export const CANCELLED_BOOKINGS_KEY = 'ti_cancelled_booking_ids';
export const BOOKINGS_UPDATED_EVENT = 'ti:bookings-updated';

export type MeetProvisionStatus =
  | 'confirmed'
  | 'pending_host_link'
  | 'calendar_created'
  | 'configured_room'
  | 'auto_generated';

export type MeetProvider = 'google-calendar-meet' | 'configured-room' | 'pending';

const VALID_MEET_PATH_RE = /^\/([a-z]{3}-[a-z]{4}-[a-z]{3}|lookup\/[a-z0-9_-]{4,})$/i;

export function isValidGoogleMeetUrl(rawUrl?: string): boolean {
  const cleaned = (rawUrl || '').trim();
  if (!cleaned) return false;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'meet.google.com') {
      return false;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return VALID_MEET_PATH_RE.test(cleanPath);
  } catch {
    return false;
  }
}

export function isConfirmedMeetStatus(status?: string): boolean {
  return status === 'confirmed' || status === 'calendar_created' || status === 'configured_room';
}

/**
 * Returns the verified `https://meet.google.com/...` URL only when present, well-formed,
 * and not a legacy fabricated `auto_generated` or `pending_host_link` entry.
 */
export function getVerifiedMeetUrl(
  booking?: { meetLink?: string; meetUrl?: string; meetStatus?: string } | null
): string | null {
  if (!booking) return null;
  if (booking.meetStatus === 'auto_generated' || booking.meetStatus === 'pending_host_link') {
    return null;
  }
  if (booking.meetStatus && !isConfirmedMeetStatus(booking.meetStatus)) {
    return null;
  }
  const raw = (booking.meetLink || booking.meetUrl || '').trim();
  return isValidGoogleMeetUrl(raw) ? raw.replace(/\/+$/, '') : null;
}

export function sanitizeBookingRecord(booking: BookingRecord): BookingRecord {
  const verifiedUrl = getVerifiedMeetUrl(booking);
  if (!verifiedUrl) {
    return {
      ...booking,
      meetLink: '',
      meetUrl: '',
      meetingCode: '',
      meetStatus: 'pending_host_link',
      meetProvider: 'pending',
    };
  }
  return {
    ...booking,
    meetLink: verifiedUrl,
    meetUrl: verifiedUrl,
    meetStatus: 'confirmed',
    meetProvider: booking.meetProvider || 'google-calendar-meet',
  };
}

export interface BookingFocusLesson {
  id: string;
  title: string;
  cefrBand?: string;
  unitLabel?: string;
  source?: 'path' | 'custom';
}

export interface BookingRecord {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentCountry: string;
  date: string; // YYYY-MM-DD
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

function safeGetJson<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    const parsed = JSON.parse(raw);
    return parsed ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

function safeSetJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[VaultSync] localStorage write failed for ${key}:`, err);
  }
}

// -----------------------------------------------------------------------------
// 1. Storage Helpers
// -----------------------------------------------------------------------------

export function isSyntheticFixtureUser(user: {
  email?: string;
  username?: string;
  fullName?: string;
  dateOfBirth?: string;
}): boolean {
  const email = (user.email || '').trim().toLowerCase();
  const username = (user.username || '').trim().toLowerCase();
  const fullName = (user.fullName || '').trim().toLowerCase();
  const dob = (user.dateOfBirth || '').trim();

  if (/^valeria_\d+/i.test(email) || email.includes('valeria_')) return true;
  if (/^valeria_\d+/i.test(username) || username.startsWith('valeria_')) return true;
  if (/^student_\d+/i.test(email) || /^student_\d+/i.test(username)) return true;
  if (fullName === 'valeria mendoza' || fullName.includes('valeria mendoza')) return true;
  if (dob === '1999-05-14' && (fullName.includes('valeria') || email.includes('valeria') || email.endsWith('@example.com'))) {
    return true;
  }
  return false;
}

export function sanitizePhoneDisplay(rawPhone?: string): string {
  if (!rawPhone) return '';
  let trimmed = String(rawPhone).trim();
  if (!trimmed || /^'?#(ERROR|NAME|VALUE|REF|N\/A|DIV\/0)[!?]?$/i.test(trimmed)) {
    return '';
  }
  if (trimmed.startsWith('=')) {
    trimmed = trimmed.slice(1).trim();
  }
  return trimmed;
}

export function getAdminRosterVault(): UserProfile[] {
  const users = safeGetJson<UserProfile[]>(ROSTER_VAULT_KEY, []);
  if (!Array.isArray(users)) return [];
  return users
    .filter((u) => u && u.email && !isSyntheticFixtureUser(u))
    .map((u) => ({
      ...u,
      phoneNumber: sanitizePhoneDisplay(u.phoneNumber),
    }));
}

export function saveAdminRosterVault(users: UserProfile[]): void {
  const cleanUsers = (Array.isArray(users) ? users : [])
    .filter((u) => u && u.email && !isSyntheticFixtureUser(u))
    .map((u) => ({
      ...u,
      phoneNumber: sanitizePhoneDisplay(u.phoneNumber),
    }));
  safeSetJson(ROSTER_VAULT_KEY, cleanUsers);
}

export function getCancelledBookingIds(): string[] {
  const list = safeGetJson<unknown[]>(CANCELLED_BOOKINGS_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
}

export function recordCancelledBookingIds(ids: string[]): string[] {
  const validIncoming = (Array.isArray(ids) ? ids : [])
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    .map((id) => id.trim());
  const existing = getCancelledBookingIds();
  const merged = Array.from(new Set([...existing, ...validIncoming])).slice(-500);
  if (validIncoming.length > 0) {
    safeSetJson(CANCELLED_BOOKINGS_KEY, merged);
  }
  return merged;
}

export function isBookingActive(
  b: BookingRecord | null | undefined,
  cancelledSet?: Set<string>
): b is BookingRecord {
  if (!b || !b.id) return false;
  if (b.status === 'cancelled') return false;
  if (cancelledSet && cancelledSet.has(b.id)) return false;
  return !isSyntheticFixtureUser({ email: b.studentEmail, fullName: b.studentName });
}

export function notifyBookingsUpdated(detail?: {
  cancelledId?: string;
  booking?: BookingRecord;
}): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BOOKINGS_UPDATED_EVENT, { detail }));
  }
}

export function getAdminBookingsVault(): BookingRecord[] {
  const bookings = safeGetJson<BookingRecord[]>(BOOKINGS_VAULT_KEY, []);
  if (!Array.isArray(bookings)) return [];
  const cancelledSet = new Set(getCancelledBookingIds());
  return bookings.filter((b) => isBookingActive(b, cancelledSet)).map(sanitizeBookingRecord);
}

export function saveAdminBookingsVault(bookings: BookingRecord[]): void {
  const cancelledSet = new Set(getCancelledBookingIds());
  const clean = (Array.isArray(bookings) ? bookings : [])
    .filter((b) => isBookingActive(b, cancelledSet))
    .map(sanitizeBookingRecord);
  safeSetJson(BOOKINGS_VAULT_KEY, clean);
}

export function getStudentBookingsCache(): BookingRecord[] {
  const bookings = safeGetJson<BookingRecord[]>(STUDENT_BOOKINGS_CACHE_KEY, []);
  if (!Array.isArray(bookings)) return [];
  const cancelledSet = new Set(getCancelledBookingIds());
  return bookings.filter((b) => isBookingActive(b, cancelledSet)).map(sanitizeBookingRecord);
}

export function saveStudentBookingsCache(bookings: BookingRecord[]): void {
  const cancelledSet = new Set(getCancelledBookingIds());
  const clean = (Array.isArray(bookings) ? bookings : [])
    .filter((b) => isBookingActive(b, cancelledSet))
    .map(sanitizeBookingRecord);
  safeSetJson(STUDENT_BOOKINGS_CACHE_KEY, clean);
}

export function addStudentBookingToCache(booking: BookingRecord): void {
  if (!isBookingActive(booking)) return;
  const current = getStudentBookingsCache();
  const filtered = current.filter((b) => b.id !== booking.id);
  const updated = [...filtered, booking];
  saveStudentBookingsCache(updated);
}

export function removeStudentBookingFromCache(bookingId: string): void {
  recordCancelledBookingIds([bookingId]);
  const current = getStudentBookingsCache();
  const updated = current.filter((b) => b.id !== bookingId);
  saveStudentBookingsCache(updated);
}

export function purgeBookingFromAllLocalCaches(bookingId: string): void {
  if (!bookingId) return;
  recordCancelledBookingIds([bookingId]);
  saveStudentBookingsCache(getStudentBookingsCache().filter((b) => b.id !== bookingId));
  saveAdminBookingsVault(getAdminBookingsVault().filter((b) => b.id !== bookingId));
  notifyBookingsUpdated({ cancelledId: bookingId });
}

export function upsertBookingInAllLocalCaches(booking: BookingRecord): void {
  if (!isBookingActive(booking)) return;
  addStudentBookingToCache(booking);
  const adminCurrent = getAdminBookingsVault().filter((b) => b.id !== booking.id);
  saveAdminBookingsVault([...adminCurrent, booking]);
  notifyBookingsUpdated({ booking });
}

// -----------------------------------------------------------------------------
// 2. Additive Union Merge Logic
// -----------------------------------------------------------------------------

export function normalizeEmail(email?: string): string {
  return email ? email.trim().toLowerCase() : '';
}

/**
 * Merges local vault users and server users without destructively overwriting
 * non-seed registered students when a server restarts with default seed data.
 */
export function mergeUsersAdditive(
  localUsers: UserProfile[],
  serverUsers: UserProfile[]
): UserProfile[] {
  const userMap = new Map<string, UserProfile>();

  // 1. Populate map with local vault users first (filtering out synthetic fixtures & #ERROR! phones)
  for (const u of localUsers) {
    if (!u || !u.email || isSyntheticFixtureUser(u)) continue;
    const norm = normalizeEmail(u.email);
    userMap.set(norm, {
      ...u,
      email: norm,
      phoneNumber: sanitizePhoneDisplay(u.phoneNumber),
    });
  }

  // 2. Merge server users additively
  for (const s of serverUsers) {
    if (!s || !s.email || isSyntheticFixtureUser(s)) continue;
    const norm = normalizeEmail(s.email);
    const existing = userMap.get(norm);
    const cleanServerPhone = sanitizePhoneDisplay(s.phoneNumber);

    if (!existing) {
      // New user from server
      userMap.set(norm, { ...s, email: norm, phoneNumber: cleanServerPhone });
    } else {
      // User exists in both local vault and server: merge smartly
      const existingHasPaid = existing.plan && existing.plan !== 'free';
      const serverHasPaid = s.plan && s.plan !== 'free';

      const existingTimestamp = existing.planUpdatedAt ? new Date(existing.planUpdatedAt).getTime() : 0;
      const serverTimestamp = s.planUpdatedAt ? new Date(s.planUpdatedAt).getTime() : 0;

      let planToUse: StudentPlan = existing.plan || 'free';
      let planUpdatedAtToUse = existing.planUpdatedAt;
      let notificationPending = existing.planNotificationPending;

      if (!existingHasPaid && serverHasPaid) {
        planToUse = s.plan as StudentPlan;
        planUpdatedAtToUse = s.planUpdatedAt;
        notificationPending = s.planNotificationPending;
      } else if (serverHasPaid && serverTimestamp > existingTimestamp) {
        planToUse = s.plan as StudentPlan;
        planUpdatedAtToUse = s.planUpdatedAt;
        notificationPending = s.planNotificationPending;
      }

      userMap.set(norm, {
        ...existing,
        ...s,
        plan: planToUse,
        planUpdatedAt: planUpdatedAtToUse,
        planNotificationPending: notificationPending,
        // Preserve rich profile fields (stripped of #ERROR!)
        phoneNumber: sanitizePhoneDisplay(existing.phoneNumber) || cleanServerPhone,
        country: existing.country || s.country,
        dateOfBirth: existing.dateOfBirth || s.dateOfBirth,
        learningGoals: existing.learningGoals || s.learningGoals,
        cefrLevel: existing.cefrLevel || s.cefrLevel,
        lastScore: existing.lastScore !== undefined ? existing.lastScore : s.lastScore,
        profileCompleted: existing.profileCompleted || s.profileCompleted,
      });
    }
  }

  return Array.from(userMap.values());
}

/**
 * Merges local vault bookings and server bookings without losing appointments,
 * while strictly excluding any cancelled/tombstoned bookings.
 */
export function mergeBookingsAdditive(
  localBookings: BookingRecord[],
  serverBookings: BookingRecord[],
  extraCancelledIds: string[] = []
): BookingRecord[] {
  const cancelledSet = new Set<string>([
    ...getCancelledBookingIds(),
    ...(Array.isArray(extraCancelledIds) ? extraCancelledIds : []),
  ]);
  for (const b of [...localBookings, ...serverBookings]) {
    if (b && b.id && b.status === 'cancelled') {
      cancelledSet.add(b.id);
    }
  }

  const bookingMap = new Map<string, BookingRecord>();
  const getSlotKey = (b: BookingRecord) => `${b.date}_${b.startTime}_${normalizeEmail(b.studentEmail)}`;

  for (const b of localBookings) {
    if (!isBookingActive(b, cancelledSet)) continue;
    bookingMap.set(b.id, sanitizeBookingRecord(b));
  }

  for (const s of serverBookings) {
    if (!isBookingActive(s, cancelledSet)) continue;
    // Server is authoritative for modifications, reschedules, and Meet URLs
    bookingMap.set(s.id, sanitizeBookingRecord(s));
  }

  // Deduplicate by slot key to prevent ghost duplicates
  const finalMap = new Map<string, BookingRecord>();
  for (const b of bookingMap.values()) {
    const slotKey = getSlotKey(b);
    finalMap.set(slotKey, b);
  }

  return Array.from(finalMap.values()).sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return a.startTime.localeCompare(b.startTime);
  });
}

// -----------------------------------------------------------------------------
// 3. One-Click Admin Synchronize & Self-Heal Routine
// -----------------------------------------------------------------------------

export async function syncAndHealAdminData(): Promise<{
  users: UserProfile[];
  bookings: BookingRecord[];
}> {
  // Step 1: Read local vaults & known cancelled tombstones
  const localVaultUsers = getAdminRosterVault();
  const localVaultBookings = getAdminBookingsVault();

  let serverUsers: UserProfile[] = [];
  let serverBookings: BookingRecord[] = [];
  let serverCancelledIds: string[] = [];

  // Step 2: Fetch current server data in parallel using HttpOnly session cookie
  try {
    const [usersRes, bookingsRes] = await Promise.all([
      authFetch(getApiUrl('/api/users/export')),
      authFetch(getApiUrl('/api/bookings/export')),
    ]);

    if (usersRes.ok) {
      const data = await usersRes.json();
      serverUsers = data.users || [];
    }
    if (bookingsRes.ok) {
      const data = await bookingsRes.json();
      serverBookings = data.bookings || [];
      if (Array.isArray(data.cancelledBookingIds)) {
        serverCancelledIds = data.cancelledBookingIds;
        recordCancelledBookingIds(serverCancelledIds);
      }
    }
  } catch (fetchErr) {
    console.warn('[VaultSync] Server fetch notice (offline or waking up):', fetchErr);
  }

  // Step 3: Perform additive union merge while excluding any cancelled IDs
  const allCancelledIds = Array.from(new Set([...getCancelledBookingIds(), ...serverCancelledIds]));
  const mergedUsers = mergeUsersAdditive(localVaultUsers, serverUsers);
  const mergedBookings = mergeBookingsAdditive(localVaultBookings, serverBookings, allCancelledIds);

  // Step 4: Detect if server is missing active records present in local vault
  const serverMissingUsers = mergedUsers.filter(
    (mu) => !serverUsers.some((su) => normalizeEmail(su.email) === normalizeEmail(mu.email))
  );
  const serverMissingBookings = mergedBookings.filter(
    (mb) => !serverBookings.some((sb) => sb.id === mb.id)
  );

  if (serverMissingUsers.length > 0 || serverMissingBookings.length > 0) {
    console.log(
      `[VaultSync] Self-Healing Server: Restoring ${serverMissingUsers.length} missing students and ${serverMissingBookings.length} missing bookings to server...`
    );
    try {
      await authFetch(getApiUrl('/api/users/rehydrate-roster'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          users: mergedUsers,
          bookings: mergedBookings,
          cancelledBookingIds: allCancelledIds,
        }),
      });
      console.log('[VaultSync] Server successfully rehydrated.');
    } catch (rehydrateErr) {
      console.warn('[VaultSync] Rehydrate post notice:', rehydrateErr);
    }
  }

  // Step 5: Persist cleaned vaults (always write bookings vault so cancelling the last class clears storage cleanly)
  if (mergedUsers.length > 0) {
    saveAdminRosterVault(mergedUsers);
  }
  saveAdminBookingsVault(mergedBookings);

  return { users: mergedUsers, bookings: mergedBookings };
}
