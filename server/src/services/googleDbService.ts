/**
 * ==============================================================================
 * Teacher Ivan Platform - Authoritative 2-Way Google Database Service
 * File: server/src/services/googleDbService.ts
 * ==============================================================================
 * Connects directly to Teacher Ivan's protected Google Sheet in Google Drive
 * via Google Sheets API v4 using Service Account credentials.
 *
 * Provides real-time 2-way read/write sync:
 *  - Tab 'Users' (20 columns)
 *  - Tab 'Bookings' (12 columns)
 *
 * Ensures data survives ephemeral Render restarts and allows live administrative
 * management directly from Google Sheets or the Admin Dev Mode dashboard.
 * ==============================================================================
 */

import { google, sheets_v4 } from 'googleapis';
import crypto from 'crypto';
import { User, userStore, StudentPlan, LearningGoals } from './userStore.js';
import { Booking, bookingStore, BookingStartTime, BookingEndTime } from './bookingStore.js';
import {
  isValidGoogleMeetUrl,
  isConfirmedMeetStatus,
  normalizeVerifiedMeetUrl,
  extractMeetingCode,
} from './googleMeetService.js';

export function isGoogleSheetsSyncDisabled(): boolean {
  return (
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.VITEST) ||
    Boolean(process.env.JEST_WORKER_ID) ||
    process.env.DISABLE_GOOGLE_SHEETS_SYNC === 'true'
  );
}

export function isSyntheticTestUser(user: {
  email?: string;
  username?: string;
  fullName?: string;
  dateOfBirth?: string;
}): boolean {
  const email = (user.email || '').trim().toLowerCase();
  const username = (user.username || '').trim().toLowerCase();
  const fullName = (user.fullName || '').trim().toLowerCase();
  const dob = (user.dateOfBirth || '').trim();

  if (/@example\.com$/i.test(email)) return true;
  if (/^valeria_\d+/i.test(email) || email.includes('valeria_')) return true;
  if (/^valeria_\d+/i.test(username) || username.startsWith('valeria_')) return true;
  if (/^student_\d+/i.test(email) || /^student_\d+/i.test(username)) return true;
  if (fullName === 'valeria mendoza' || fullName.includes('valeria mendoza')) return true;
  if (dob === '1999-05-14' && (fullName.includes('valeria') || email.includes('valeria') || email.endsWith('@example.com'))) {
    return true;
  }
  return false;
}

export function sanitizeSheetPhone(rawPhone: unknown): string {
  if (rawPhone === undefined || rawPhone === null) return '';
  let trimmed = String(rawPhone).trim();
  if (!trimmed || /^'?#(ERROR|NAME|VALUE|REF|N\/A|DIV\/0)[!?]?$/i.test(trimmed)) {
    return '';
  }
  if (trimmed.startsWith('=')) {
    trimmed = trimmed.slice(1).trim();
  }
  return trimmed;
}

export function sanitizeSheetText(rawValue: unknown): string {
  if (rawValue === undefined || rawValue === null) return '';
  const trimmed = String(rawValue).trim();
  if (!trimmed || /^'?#(ERROR|NAME|VALUE|REF|N\/A|DIV\/0)[!?]?$/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export function sanitizeSheetId(input: string | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  return trimmed;
}

export function sanitizePrivateKey(rawKey: string | undefined): string | null {
  if (!rawKey) return null;
  let keyStr = rawKey.trim();
  if ((keyStr.startsWith('"') && keyStr.endsWith('"')) || (keyStr.startsWith("'") && keyStr.endsWith("'"))) {
    keyStr = keyStr.slice(1, -1);
  }
  keyStr = keyStr.replace(/\\n/g, '\n');

  const lines = keyStr.split('\n');
  const cleanedLines: string[] = [];
  let inKey = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.includes('BEGIN PRIVATE KEY') || trimmed.includes('END PRIVATE KEY')) {
      cleanedLines.push(trimmed);
      inKey = trimmed.includes('BEGIN PRIVATE KEY');
    } else if (inKey) {
      cleanedLines.push(trimmed.replace(/\s+/g, ''));
    } else {
      cleanedLines.push(trimmed);
    }
  }

  const cleanedPem = cleanedLines.join('\n');

  try {
    crypto.createPrivateKey(cleanedPem);
    return cleanedPem;
  } catch (err) {
    console.error('[GoogleDbService] Invalid private key PEM format:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export const USER_SHEET_HEADERS = [
  'ID',
  'Username',
  'Full Name',
  'Email',
  'Phone Number',
  'Date of Birth',
  'Country',
  'Auth Provider',
  'Role',
  'Plan',
  'Plan Updated At',
  'Weekly Classes Quota',
  'Daily AI Sessions Quota',
  'Daily Sessions Used',
  'Last Session Date',
  'Profile Completed',
  'CEFR Level',
  'Primary Goal',
  'Focus Skill',
  'Personal Objective / Notes',
  'Password Hash',
];

export const BOOKING_SHEET_HEADERS = [
  'Booking ID',
  'Date',
  'Day of Week',
  'Start Time',
  'End Time',
  'Student ID',
  'Student Name',
  'Student Email',
  'Student Country',
  'Learning Goal',
  'Status',
  'Created At',
  'Meet Link',
  'Meeting Code',
  'Meet Status',
];

export interface GoogleDbStatus {
  configured: boolean;
  sheetId?: string;
  hasServiceAccount: boolean;
  hasPrivateKey: boolean;
  lastSyncTime?: string;
  userCount: number;
  bookingCount: number;
  status: 'connected' | 'not_configured' | 'error';
  errorMessage?: string;
}

export class GoogleDbService {
  private sheetsClient: sheets_v4.Sheets | null = null;
  private spreadsheetId: string | null = null;
  private lastSyncTimestamp: number = 0;
  private readonly CACHE_TTL_MS = 15000; // 15s cache
  private isInitializing: boolean = false;
  private isInitialized: boolean = false;
  private lastError: string | null = null;

  constructor() {
    this.initClient();
  }

  private initClient(): boolean {
    if (isGoogleSheetsSyncDisabled()) {
      this.sheetsClient = null;
      this.spreadsheetId = null;
      return false;
    }

    const rawSheetId = process.env.GOOGLE_SHEET_ID;
    const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
    const rawPrivateKey = process.env.GOOGLE_PRIVATE_KEY;

    const sheetId = sanitizeSheetId(rawSheetId);
    const privateKey = sanitizePrivateKey(rawPrivateKey);

    if (!sheetId || !clientEmail || !privateKey) {
      this.sheetsClient = null;
      this.spreadsheetId = null;
      console.warn('[GoogleDB] Running in local-disk fallback until GOOGLE_SHEET_ID / Service Account vars are set');
      return false;
    }

    try {
      const auth = new google.auth.JWT({
        email: clientEmail,
        key: privateKey,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });

      this.sheetsClient = google.sheets({ version: 'v4', auth });
      this.spreadsheetId = sheetId;
      this.lastError = null;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[GoogleDbService] Initialization error:', msg);
      this.lastError = msg;
      this.sheetsClient = null;
      return false;
    }
  }

  public isConfigured(): boolean {
    if (isGoogleSheetsSyncDisabled()) {
      this.sheetsClient = null;
      this.spreadsheetId = null;
      return false;
    }
    if (!this.sheetsClient || !this.spreadsheetId) {
      return this.initClient();
    }
    return true;
  }

  public getStatus(): GoogleDbStatus {
    const configured = this.isConfigured();
    return {
      configured,
      sheetId: this.spreadsheetId || undefined,
      hasServiceAccount: Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL),
      hasPrivateKey: Boolean(process.env.GOOGLE_PRIVATE_KEY),
      lastSyncTime: this.lastSyncTimestamp ? new Date(this.lastSyncTimestamp).toISOString() : undefined,
      userCount: userStore.getAllUsers().length,
      bookingCount: bookingStore.getAllBookings().length,
      status: configured ? (this.lastError ? 'error' : 'connected') : 'not_configured',
      errorMessage: this.lastError || undefined,
    };
  }

  private async voiceUsageSheet() {
    if (!this.isConfigured() || !this.sheetsClient || !this.spreadsheetId) {
      throw new Error('Durable voice usage ledger is unavailable');
    }
    return { client: this.sheetsClient, spreadsheetId: this.spreadsheetId };
  }

  public async readVoiceUsageRows(): Promise<unknown[][]> {
    const { client, spreadsheetId } = await this.voiceUsageSheet();
    try {
      return (await client.spreadsheets.values.get({ spreadsheetId, range: 'VoiceUsage!A:D' })).data.values ?? [];
    } catch (error) {
      if ((error as { code?: number }).code !== 400) throw error;
      await client.spreadsheets.batchUpdate({
        spreadsheetId, requestBody: { requests: [{ addSheet: { properties: { title: 'VoiceUsage' } } }] },
      });
      return [];
    }
  }

  public async appendVoiceUsageRow(row: [string, number, number, number]): Promise<unknown[][]> {
    const { client, spreadsheetId } = await this.voiceUsageSheet();
    const result = await client.spreadsheets.values.append({
      spreadsheetId, range: 'VoiceUsage!A:D', valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS', requestBody: { values: [row] },
    }, { retry: false });
    const rowNumber = result.data.updates?.updatedRange?.match(/!A(\d+):D\d+$/)?.[1];
    if (!rowNumber) throw new Error('Voice ledger did not confirm the reservation');
    return (await client.spreadsheets.values.get({ spreadsheetId, range: `VoiceUsage!A1:D${rowNumber}` })).data.values ?? [];
  }

  /**
   * Checks whether the 'Users' and 'Bookings' sheets exist with proper headers.
   * If missing, creates the sheets and seeds the headers.
   */
  public async ensureTabsExist(): Promise<boolean> {
    if (!this.isConfigured() || !this.sheetsClient || !this.spreadsheetId) {
      return false;
    }

    try {
      const meta = await this.sheetsClient.spreadsheets.get({
        spreadsheetId: this.spreadsheetId,
      });

      const existingSheets = meta.data.sheets?.map((s) => s.properties?.title) || [];
      const requests: sheets_v4.Schema$Request[] = [];

      if (!existingSheets.includes('Users')) {
        requests.push({
          addSheet: {
            properties: {
              title: 'Users',
              gridProperties: { rowCount: 1000, columnCount: 21 },
            },
          },
        });
      }

      if (!existingSheets.includes('Bookings')) {
        requests.push({
          addSheet: {
            properties: {
              title: 'Bookings',
              gridProperties: { rowCount: 1000, columnCount: 15 },
            },
          },
        });
      }

      if (requests.length > 0) {
        await this.sheetsClient.spreadsheets.batchUpdate({
          spreadsheetId: this.spreadsheetId,
          requestBody: { requests },
        });
        console.log('[GoogleDbService] Created missing Google Sheets tabs (Users, Bookings).');
      }

      // Check and seed headers if empty or missing Password Hash column
      const userHeaderRes = await this.sheetsClient.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: 'Users!A1:U1',
      });

      const currentUserHeaders = userHeaderRes.data.values?.[0] || [];
      if (
        !userHeaderRes.data.values ||
        userHeaderRes.data.values.length === 0 ||
        currentUserHeaders.length < USER_SHEET_HEADERS.length
      ) {
        await this.sheetsClient.spreadsheets.values.update({
          spreadsheetId: this.spreadsheetId,
          range: 'Users!A1:U1',
          valueInputOption: 'RAW',
          requestBody: { values: [USER_SHEET_HEADERS] },
        });
      }

      const bookingHeaderRes = await this.sheetsClient.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: 'Bookings!A1:O1',
      });

      const currentBookingHeaders = bookingHeaderRes.data.values?.[0] || [];
      if (
        !bookingHeaderRes.data.values ||
        bookingHeaderRes.data.values.length === 0 ||
        currentBookingHeaders.length < BOOKING_SHEET_HEADERS.length
      ) {
        await this.sheetsClient.spreadsheets.values.update({
          spreadsheetId: this.spreadsheetId,
          range: 'Bookings!A1:O1',
          valueInputOption: 'RAW',
          requestBody: { values: [BOOKING_SHEET_HEADERS] },
        });
      }

      this.isInitialized = true;
      return true;
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (err?.code === 403 || msg.includes('403') || msg.toLowerCase().includes('permission')) {
        console.error(`[GoogleDbService] 403 Permission Denied: Please share the Google Sheet (${this.spreadsheetId}) with ${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || 'teacher-ivan-users@gemini-auto-project-515422.iam.gserviceaccount.com'} as Editor!`);
      } else {
        console.warn('[GoogleDbService] Notice ensuring tabs exist:', msg);
      }
      this.lastError = msg;
      return false;
    }
  }

  /**
   * Convert a User entity to a 21-column array
   */
  public userToRow(u: User): (string | number)[] {
    return [
      u.id || '',
      u.username || '',
      u.fullName || '',
      u.email || '',
      sanitizeSheetPhone(u.phoneNumber),
      u.dateOfBirth || '',
      u.country || '',
      u.authProvider || 'email',
      u.role || 'student',
      u.plan || 'free',
      u.planUpdatedAt || '',
      u.maxWeeklyClasses !== undefined ? u.maxWeeklyClasses : 0,
      u.maxDailySessions !== undefined ? u.maxDailySessions : 5,
      u.dailySessionsUsed !== undefined ? u.dailySessionsUsed : 0,
      u.lastSessionDate || '',
      u.profileCompleted ? 'TRUE' : 'FALSE',
      u.cefrLevel || u.learningGoals?.targetLevel || 'A2',
      u.learningGoals?.primaryGoal || '',
      u.learningGoals?.focusSkill || '',
      u.learningGoals?.personalObjective || '',
      u.password || '',
    ];
  }

  /**
   * Parse a row from the 'Users' tab into a partial User entity
   */
  public rowToUser(row: any[]): Partial<User> | null {
    if (!row || row.length < 4) return null;
    const id = row[0] ? String(row[0]).trim() : '';
    const username = row[1] ? String(row[1]).trim().replace(/^@/, '') : '';
    const fullName = row[2] ? String(row[2]).trim() : '';
    const email = row[3] ? String(row[3]).trim().toLowerCase() : '';

    if (!email || !email.includes('@')) return null;

    const cleanPhone = sanitizeSheetPhone(row[4]);
    const phoneNumber = cleanPhone || undefined;
    const dateOfBirth = row[5] ? String(row[5]).trim() : '';
    const country = row[6] ? String(row[6]).trim() : 'Bolivia';
    const authProvider = (row[7] === 'google' ? 'google' : 'email') as 'email' | 'google';
    const role = (row[8] === 'admin' ? 'admin' : 'student') as 'student' | 'admin';
    const plan = (['free', 'essential', 'pro', 'executive'].includes(String(row[9]).toLowerCase())
      ? String(row[9]).toLowerCase()
      : 'free') as StudentPlan;
    const planUpdatedAt = row[10] ? String(row[10]).trim() : undefined;
    const maxWeeklyClasses = row[11] !== undefined && row[11] !== '' ? parseInt(String(row[11]), 10) : undefined;
    const maxDailySessions = row[12] !== undefined && row[12] !== '' ? parseInt(String(row[12]), 10) : undefined;
    const dailySessionsUsed = row[13] !== undefined && row[13] !== '' ? parseInt(String(row[13]), 10) : 0;
    const lastSessionDate = row[14] ? String(row[14]).trim() : undefined;
    const profileCompleted = String(row[15]).toUpperCase() === 'TRUE';
    const cefrLevel = row[16] ? String(row[16]).trim() : undefined;
    const primaryGoal = row[17] ? String(row[17]).trim() : undefined;
    const focusSkill = row[18] ? String(row[18]).trim() : undefined;
    const personalObjective = row[19] ? String(row[19]).trim() : undefined;
    const rawPasswordHash = row[20] ? String(row[20]).trim() : '';

    const learningGoals: LearningGoals | undefined =
      primaryGoal || focusSkill || personalObjective || cefrLevel
        ? {
            targetLevel: cefrLevel || 'B1',
            primaryGoal: primaryGoal || 'Daily Conversational Fluency',
            focusSkill: focusSkill || 'Speaking Fluency & Pronunciation',
            personalObjective: personalObjective || '',
          }
        : undefined;

    return {
      id: id || undefined,
      username: username || undefined,
      ...(rawPasswordHash ? { password: rawPasswordHash } : {}),
      fullName: fullName || 'Student',
      email,
      phoneNumber,
      dateOfBirth,
      country,
      authProvider,
      role,
      plan,
      planUpdatedAt,
      maxWeeklyClasses,
      maxDailySessions,
      dailySessionsUsed,
      lastSessionDate,
      profileCompleted,
      cefrLevel,
      learningGoals,
    };
  }

  /**
   * Convert a Booking entity to a 15-column array
   */
  public bookingToRow(b: Booking): (string | number)[] {
    const rawUrl = b.meetLink || b.meetUrl || '';
    const hasVerifiedMeet =
      isConfirmedMeetStatus(b.meetStatus) && isValidGoogleMeetUrl(rawUrl);
    return [
      b.id || '',
      b.date || '',
      b.dayOfWeek || '',
      b.startTime || '',
      b.endTime || '',
      b.studentId || '',
      b.studentName || '',
      b.studentEmail || '',
      b.studentCountry || '',
      b.learningGoal || '',
      b.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED',
      b.createdAt || '',
      hasVerifiedMeet ? rawUrl : '',
      hasVerifiedMeet ? (b.meetingCode || extractMeetingCode(rawUrl)) : '',
      hasVerifiedMeet ? 'confirmed' : (b.meetStatus === 'pending_host_link' ? 'pending_host_link' : ''),
    ];
  }

  /**
   * Parse a row from the 'Bookings' tab into a Booking entity
   */
  public rowToBooking(row: any[]): Booking | null {
    if (!row || row.length < 8) return null;
    const id = row[0] ? String(row[0]).trim() : '';
    const date = row[1] ? String(row[1]).trim() : '';
    const dayOfWeek = row[2] as Booking['dayOfWeek'];
    const startTime = row[3] as BookingStartTime;
    const endTime = row[4] as BookingEndTime;
    const studentId = row[5] ? String(row[5]).trim() : '';
    const studentName = row[6] ? String(row[6]).trim() : '';
    const studentEmail = row[7] ? String(row[7]).trim() : '';
    const studentCountry = row[8] ? String(row[8]).trim() : 'Bolivia';
    const learningGoal = row[9] ? String(row[9]).trim() : 'Daily Conversational Fluency';
    const status = row[10] ? String(row[10]).trim().toUpperCase() : 'CONFIRMED';
    const createdAt = row[11] ? String(row[11]).trim() : new Date().toISOString();
    const rawMeetLink = row[12] ? String(row[12]).trim() : undefined;
    const rawMeetStatus = row[14] ? String(row[14]).trim() : undefined;

    if (!id || !date || !startTime || status === 'CANCELLED') {
      return null;
    }

    const verifiedMeetLink =
      rawMeetStatus !== 'auto_generated' &&
      (!rawMeetStatus || isConfirmedMeetStatus(rawMeetStatus)) &&
      isValidGoogleMeetUrl(rawMeetLink)
        ? normalizeVerifiedMeetUrl(rawMeetLink)
        : null;

    return {
      id,
      studentId: studentId || `usr_${studentEmail.replace(/[^a-z0-9]/gi, '_')}`,
      studentName,
      studentEmail,
      studentCountry,
      date,
      dayOfWeek: dayOfWeek || 'Monday',
      startTime,
      endTime: endTime || '15:00',
      learningGoal,
      status: 'confirmed',
      ...(verifiedMeetLink
        ? {
            meetLink: verifiedMeetLink,
            meetUrl: verifiedMeetLink,
            meetingCode: extractMeetingCode(verifiedMeetLink),
            meetStatus: 'confirmed' as const,
            meetProvider: 'google-calendar-meet' as const,
          }
        : rawMeetStatus
        ? {
            meetLink: '',
            meetUrl: '',
            meetingCode: '',
            meetStatus: 'pending_host_link' as const,
            meetProvider: 'pending' as const,
          }
        : {}),
      createdAt,
    };
  }

  /**
   * Two-Way Read Sync: fetches live updates from Google Sheets into server memory and disk
   * Includes 15-second debounce cache unless force === true.
   */
  public async syncFromGoogleDb(force: boolean = false): Promise<{
    synced: boolean;
    userCount: number;
    bookingCount: number;
    lastSyncTime?: string;
  }> {
    const now = Date.now();
    if (!force && this.lastSyncTimestamp && now - this.lastSyncTimestamp < this.CACHE_TTL_MS) {
      return {
        synced: false,
        userCount: userStore.getAllUsers().length,
        bookingCount: bookingStore.getAllBookings().length,
        lastSyncTime: new Date(this.lastSyncTimestamp).toISOString(),
      };
    }

    if (!this.isConfigured() || !this.sheetsClient || !this.spreadsheetId) {
      return {
        synced: false,
        userCount: userStore.getAllUsers().length,
        bookingCount: bookingStore.getAllBookings().length,
      };
    }

    try {
      if (!this.isInitialized) {
        await this.ensureTabsExist();
      }

      // 1. Sync Users Tab
      const usersRes = await this.sheetsClient.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: 'Users!A2:U',
      });

      const userRows = usersRes.data.values || [];
      let importedUsers = 0;
      for (const row of userRows) {
        const parsed = this.rowToUser(row);
        if (parsed && parsed.email && !isSyntheticTestUser(parsed)) {
          userStore.syncClientUser(parsed);
          importedUsers++;
        }
      }

      // 2. Sync Bookings Tab
      const bookingsRes = await this.sheetsClient.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: 'Bookings!A2:O',
      });

      const bookingRows = bookingsRes.data.values || [];
      const parsedBookings: Booking[] = [];
      const sheetCancelledIds: string[] = [];
      for (const row of bookingRows) {
        const rawId = row?.[0] ? String(row[0]).trim() : '';
        const rawStatus = row?.[10] ? String(row[10]).trim().toUpperCase() : '';
        if (rawId && rawStatus === 'CANCELLED') {
          sheetCancelledIds.push(rawId);
          continue;
        }
        const b = this.rowToBooking(row);
        if (b && !isSyntheticTestUser({ email: b.studentEmail, fullName: b.studentName })) {
          parsedBookings.push(b);
        }
      }

      if (parsedBookings.length > 0 || sheetCancelledIds.length > 0) {
        bookingStore.rehydrateBookings(parsedBookings, sheetCancelledIds);
      }

      this.lastSyncTimestamp = Date.now();
      this.lastError = null;

      console.log(
        `[GoogleDbService] ✓ Live 2-way sync complete: ${importedUsers} users, ${parsedBookings.length} active bookings.`
      );

      return {
        synced: true,
        userCount: userStore.getAllUsers().length,
        bookingCount: bookingStore.getAllBookings().length,
        lastSyncTime: new Date(this.lastSyncTimestamp).toISOString(),
      };
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      if (err?.code === 403 || msg.includes('403') || msg.toLowerCase().includes('permission')) {
        console.error(`[GoogleDbService] 403 Permission Denied: Please share the Google Sheet (${this.spreadsheetId}) with ${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || 'teacher-ivan-users@gemini-auto-project-515422.iam.gserviceaccount.com'} as Editor!`);
      } else {
        console.warn('[GoogleDbService] syncFromGoogleDb notice:', msg);
      }
      this.lastError = msg;
      return {
        synced: false,
        userCount: userStore.getAllUsers().length,
        bookingCount: bookingStore.getAllBookings().length,
      };
    }
  }

  /**
   * Upsert a student record in Google Sheets 'Users' tab
   */
  public async upsertUserInGoogleDb(user: User): Promise<boolean> {
    if (isGoogleSheetsSyncDisabled()) {
      return false;
    }
    if (isSyntheticTestUser(user)) {
      console.log(`[GoogleDbService] Skipping synthetic test user sync (${user.email}).`);
      return false;
    }
    if (!this.isConfigured() || !this.sheetsClient || !this.spreadsheetId) {
      return false;
    }

    try {
      if (!this.isInitialized) {
        await this.ensureTabsExist();
      }

      // Fetch existing user rows to check for match by ID or Email
      const res = await this.sheetsClient.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: 'Users!A:D',
      });

      const rows = res.data.values || [];
      let targetRowIndex = -1;

      for (let i = 1; i < rows.length; i++) {
        const rowId = rows[i]?.[0];
        const rowEmail = rows[i]?.[3];
        if (
          (rowId && user.id && rowId === user.id) ||
          (rowEmail && user.email && rowEmail.toLowerCase() === user.email.toLowerCase())
        ) {
          targetRowIndex = i + 1; // 1-based index in sheet
          break;
        }
      }

      const rowValues = this.userToRow(user);

      if (targetRowIndex > 0) {
        // Update existing row using RAW so leading '+' in phone numbers never triggers formula parsing (#ERROR!)
        await this.sheetsClient.spreadsheets.values.update({
          spreadsheetId: this.spreadsheetId,
          range: `Users!A${targetRowIndex}:U${targetRowIndex}`,
          valueInputOption: 'RAW',
          requestBody: { values: [rowValues] },
        });
        console.log(`[GoogleDbService] ✓ Updated user row ${targetRowIndex} for ${user.email} in Google Sheet.`);
      } else {
        // Append new row using RAW so leading '+' in phone numbers is stored verbatim as text
        await this.sheetsClient.spreadsheets.values.append({
          spreadsheetId: this.spreadsheetId,
          range: 'Users!A:U',
          valueInputOption: 'RAW',
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: [rowValues] },
        });
        console.log(`[GoogleDbService] ✓ Appended new user ${user.email} to Google Sheet.`);
      }

      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[GoogleDbService] upsertUserInGoogleDb notice:', msg);
      this.lastError = msg;
      return false;
    }
  }

  /**
   * Upsert a booking record in Google Sheets 'Bookings' tab
   */
  public async upsertBookingInGoogleDb(booking: Booking): Promise<boolean> {
    if (isGoogleSheetsSyncDisabled()) {
      return false;
    }
    if (isSyntheticTestUser({ email: booking.studentEmail, fullName: booking.studentName })) {
      console.log(`[GoogleDbService] Skipping synthetic test booking sync (${booking.studentEmail}).`);
      return false;
    }
    if (!this.isConfigured() || !this.sheetsClient || !this.spreadsheetId) {
      return false;
    }

    try {
      if (!this.isInitialized) {
        await this.ensureTabsExist();
      }

      const res = await this.sheetsClient.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: 'Bookings!A:A',
      });

      const rows = res.data.values || [];
      let targetRowIndex = -1;

      for (let i = 1; i < rows.length; i++) {
        const rowId = rows[i]?.[0];
        if (rowId && rowId === booking.id) {
          targetRowIndex = i + 1;
          break;
        }
      }

      const rowValues = this.bookingToRow(booking);

      if (targetRowIndex > 0) {
        await this.sheetsClient.spreadsheets.values.update({
          spreadsheetId: this.spreadsheetId,
          range: `Bookings!A${targetRowIndex}:O${targetRowIndex}`,
          valueInputOption: 'RAW',
          requestBody: { values: [rowValues] },
        });
        console.log(`[GoogleDbService] ✓ Updated booking row ${targetRowIndex} for ${booking.id} in Google Sheet.`);
      } else {
        await this.sheetsClient.spreadsheets.values.append({
          spreadsheetId: this.spreadsheetId,
          range: 'Bookings!A:O',
          valueInputOption: 'RAW',
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: [rowValues] },
        });
        console.log(`[GoogleDbService] ✓ Appended new booking ${booking.id} to Google Sheet.`);
      }

      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[GoogleDbService] upsertBookingInGoogleDb notice:', msg);
      this.lastError = msg;
      return false;
    }
  }

  /**
   * Mark a booking as CANCELLED in Google Sheets 'Bookings' tab
   */
  public async deleteBookingInGoogleDb(id: string): Promise<boolean> {
    if (isGoogleSheetsSyncDisabled()) {
      return false;
    }
    if (!this.isConfigured() || !this.sheetsClient || !this.spreadsheetId) {
      return false;
    }

    try {
      if (!this.isInitialized) {
        await this.ensureTabsExist();
      }

      const res = await this.sheetsClient.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: 'Bookings!A:A',
      });

      const rows = res.data.values || [];
      let targetRowIndex = -1;

      for (let i = 1; i < rows.length; i++) {
        if (rows[i]?.[0] === id) {
          targetRowIndex = i + 1;
          break;
        }
      }

      if (targetRowIndex > 0) {
        // Mark status as CANCELLED in column K
        await this.sheetsClient.spreadsheets.values.update({
          spreadsheetId: this.spreadsheetId,
          range: `Bookings!K${targetRowIndex}`,
          valueInputOption: 'RAW',
          requestBody: { values: [['CANCELLED']] },
        });
        console.log(`[GoogleDbService] ✓ Marked booking ${id} as CANCELLED at row ${targetRowIndex} in Google Sheet.`);
        return true;
      }

      return false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[GoogleDbService] deleteBookingInGoogleDb notice:', msg);
      this.lastError = msg;
      return false;
    }
  }
}

export const googleDbService = new GoogleDbService();
