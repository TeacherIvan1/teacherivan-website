import crypto from 'crypto';
import { google } from 'googleapis';
import { sanitizePrivateKey } from './googleDbService.js';

export type MeetProvisionStatus =
  | 'confirmed'
  | 'pending_host_link'
  | 'calendar_created'
  | 'configured_room';

export type MeetProvider = 'google-calendar-meet' | 'configured-room' | 'pending';

export interface GoogleMeetAccess {
  meetLink: string;
  meetUrl: string;
  meetingCode: string;
  meetStatus: MeetProvisionStatus;
  meetEventId?: string;
  calendarEventId?: string;
  meetProvider: MeetProvider;
}

const VALID_MEET_PATH_RE = /^\/([a-z]{3}-[a-z]{4}-[a-z]{3}|lookup\/[a-z0-9_-]{4,})$/i;

/**
 * Validates that a URL is a real Google Meet HTTPS URL (xxx-yyyy-zzz or /lookup/...).
 */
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

export function normalizeVerifiedMeetUrl(rawUrl?: string): string | null {
  const cleaned = (rawUrl || '').trim();
  if (!cleaned) return null;
  const candidate = /^https?:\/\//i.test(cleaned)
    ? cleaned
    : `https://meet.google.com/${cleaned.replace(/^\/+/, '')}`;
  return isValidGoogleMeetUrl(candidate) ? candidate.replace(/\/+$/, '') : null;
}

export function isConfirmedMeetStatus(status?: string): boolean {
  return status === 'confirmed' || status === 'calendar_created' || status === 'configured_room';
}

export function extractMeetingCode(rawUrl: string): string {
  const cleaned = (rawUrl || '').trim();
  const match = cleaned.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3}|lookup\/[a-z0-9_-]{4,})/i);
  if (match && match[1]) {
    return match[1].toLowerCase();
  }
  return '';
}

export const GOOGLE_CALENDAR_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
];

let runtimeCalendarRefreshToken = '';

export function setRuntimeCalendarRefreshToken(token: string): void {
  runtimeCalendarRefreshToken = token.trim();
}

export function createCalendarOAuthClient(redirectUri?: string) {
  const oauthClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const oauthClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!oauthClientId || !oauthClientSecret) {
    return null;
  }
  return new google.auth.OAuth2(oauthClientId, oauthClientSecret, redirectUri);
}

export type GoogleMeetProvisionStatus = {
  configured: boolean;
  mode: 'oauth2' | 'service_account' | 'fallback_room' | 'pending';
  calendarId: string;
  oauthReady: boolean;
};

export function getGoogleMeetProvisionStatus(): GoogleMeetProvisionStatus {
  const calendarId =
    (
      process.env.GOOGLE_CALENDAR_ID ||
      process.env.GOOGLE_MEET_CALENDAR_ID ||
      'primary'
    ).trim() || 'primary';

  const oauthClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const oauthClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const oauthReady = Boolean(oauthClientId && oauthClientSecret);
  const refreshToken = (
    runtimeCalendarRefreshToken ||
    process.env.GOOGLE_CALENDAR_REFRESH_TOKEN ||
    process.env.GOOGLE_OAUTH_REFRESH_TOKEN ||
    ''
  ).trim();

  if (refreshToken && oauthReady) {
    return {
      configured: true,
      mode: 'oauth2',
      calendarId,
      oauthReady: true,
    };
  }

  const rawCalendarId = (
    process.env.GOOGLE_CALENDAR_ID ||
    process.env.GOOGLE_MEET_CALENDAR_ID ||
    ''
  ).trim();
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const privateKey = sanitizePrivateKey(process.env.GOOGLE_PRIVATE_KEY);
  if (rawCalendarId && clientEmail && privateKey) {
    return {
      configured: true,
      mode: 'service_account',
      calendarId: rawCalendarId,
      oauthReady,
    };
  }

  const fallbackUrl = (
    process.env.GOOGLE_MEET_FALLBACK_URL ||
    process.env.DEFAULT_MEET_LINK ||
    ''
  ).trim();
  if (normalizeVerifiedMeetUrl(fallbackUrl)) {
    return {
      configured: true,
      mode: 'fallback_room',
      calendarId,
      oauthReady,
    };
  }

  return {
    configured: false,
    mode: 'pending',
    calendarId,
    oauthReady,
  };
}

function getCalendarClient() {
  const isTestEnv =
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.VITEST) ||
    Boolean(process.env.JEST_WORKER_ID);
  if (isTestEnv) return null;

  const calendarId = (
    process.env.GOOGLE_CALENDAR_ID ||
    process.env.GOOGLE_MEET_CALENDAR_ID ||
    ''
  ).trim();

  // Priority 1: OAuth2 Refresh Token (works for both personal Gmail and Google Workspace)
  const refreshToken = (
    runtimeCalendarRefreshToken ||
    process.env.GOOGLE_CALENDAR_REFRESH_TOKEN ||
    process.env.GOOGLE_OAUTH_REFRESH_TOKEN ||
    ''
  ).trim();
  const oauth2Client = createCalendarOAuthClient();

  if (refreshToken && oauth2Client) {
    try {
      oauth2Client.setCredentials({ refresh_token: refreshToken });
      const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
      return { calendar, calendarId: calendarId || 'primary' };
    } catch {
      // Fall through to Service Account JWT if OAuth2 setup fails
    }
  }

  // Priority 2: Service Account JWT (Google Workspace or domain-wide delegated calendar)
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const privateKey = sanitizePrivateKey(process.env.GOOGLE_PRIVATE_KEY);
  if (!calendarId || !clientEmail || !privateKey) {
    return null;
  }

  try {
    const impersonate = process.env.GOOGLE_CALENDAR_IMPERSONATE_EMAIL?.trim() || undefined;
    const auth = new google.auth.JWT({
      email: clientEmail,
      key: privateKey,
      scopes: ['https://www.googleapis.com/auth/calendar'],
      ...(impersonate ? { subject: impersonate } : {}),
    });
    const calendar = google.calendar({ version: 'v3', auth });
    return { calendar, calendarId };
  } catch {
    return null;
  }
}

function getConfiguredFallbackMeetAccess(): GoogleMeetAccess | null {
  const rawRoom = (
    process.env.GOOGLE_MEET_FALLBACK_URL ||
    process.env.DEFAULT_MEET_LINK ||
    process.env.GOOGLE_MEET_ROOM_URL ||
    process.env.TEACHER_MEET_LINK ||
    ''
  ).trim();
  if (!rawRoom) return null;

  const verifiedUrl = normalizeVerifiedMeetUrl(rawRoom);
  if (!verifiedUrl) {
    console.warn('[GoogleMeetService] Ignoring invalid configured fallback Meet URL:', rawRoom);
    return null;
  }

  return {
    meetLink: verifiedUrl,
    meetUrl: verifiedUrl,
    meetingCode: extractMeetingCode(verifiedUrl),
    meetStatus: 'confirmed',
    meetProvider: 'configured-room',
  };
}

function pendingHostMeetAccess(): GoogleMeetAccess {
  return {
    meetLink: '',
    meetUrl: '',
    meetingCode: '',
    meetStatus: 'pending_host_link',
    meetProvider: 'pending',
  };
}

/**
 * Provisions real Google Meet access for a newly booked 1-on-1 class:
 *  1. Google Calendar API (`conferenceData.createRequest` with `hangoutsMeet`) via OAuth2 or Service Account.
 *  2. Verified configured fallback room (`GOOGLE_MEET_FALLBACK_URL` / `DEFAULT_MEET_LINK` / `GOOGLE_MEET_ROOM_URL` / `TEACHER_MEET_LINK`).
 *  3. Otherwise returns `meetStatus: 'pending_host_link'` with empty URLs (never fabricates fake meeting codes).
 */
export async function provisionGoogleMeetForBooking(params: {
  bookingId?: string;
  studentName: string;
  studentEmail: string;
  date: string;
  startTime: string;
  endTime: string;
  learningGoal: string;
}): Promise<GoogleMeetAccess> {
  const client = getCalendarClient();
  if (client) {
    try {
      const requestId = params.bookingId || `ti_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const startIso = `${params.date}T${params.startTime}:00-04:00`;
      const endIso = `${params.date}T${params.endTime}:00-04:00`;

      const res = await client.calendar.events.insert({
        calendarId: client.calendarId,
        conferenceDataVersion: 1,
        requestBody: {
          summary: `Teacher Ivan 1-on-1 English Class — ${params.studentName}`,
          description: [
            `Student: ${params.studentName} (${params.studentEmail})`,
            `Goal: ${params.learningGoal}`,
            `Platform: https://teacherivan.com`,
          ].join('\n'),
          start: { dateTime: startIso, timeZone: 'America/La_Paz' },
          end: { dateTime: endIso, timeZone: 'America/La_Paz' },
          conferenceData: {
            createRequest: {
              requestId,
              conferenceSolutionKey: { type: 'hangoutsMeet' },
            },
          },
        },
      });

      const videoUri =
        res.data.hangoutLink ||
        res.data.conferenceData?.entryPoints?.find((ep) => ep.entryPointType === 'video')?.uri ||
        '';
      const verifiedUri = normalizeVerifiedMeetUrl(videoUri);

      if (verifiedUri) {
        const eventId = res.data.id || undefined;
        return {
          meetLink: verifiedUri,
          meetUrl: verifiedUri,
          meetingCode: extractMeetingCode(verifiedUri),
          meetStatus: 'confirmed',
          meetEventId: eventId,
          calendarEventId: eventId,
          meetProvider: 'google-calendar-meet',
        };
      }
    } catch (err) {
      console.warn(
        '[GoogleMeetService] Calendar conference creation fallback:',
        err instanceof Error ? err.message : err
      );
    }
  }

  const fallback = getConfiguredFallbackMeetAccess();
  if (fallback) {
    return fallback;
  }

  return pendingHostMeetAccess();
}

/**
 * Updates Google Calendar event time upon rescheduling when Calendar API is configured,
 * preserves verified Meet URLs, or provisions fresh Meet access for pending bookings.
 */
export async function updateGoogleMeetForReschedule(
  existing: {
    meetEventId?: string;
    calendarEventId?: string;
    meetLink?: string;
    meetingCode?: string;
    meetStatus?: MeetProvisionStatus | string;
    meetProvider?: MeetProvider;
  },
  params: {
    bookingId: string;
    studentName: string;
    studentEmail: string;
    date: string;
    startTime: string;
    endTime: string;
    learningGoal: string;
  }
): Promise<GoogleMeetAccess> {
  const client = getCalendarClient();
  const eventId = existing.meetEventId || existing.calendarEventId;
  if (client && eventId) {
    try {
      const startIso = `${params.date}T${params.startTime}:00-04:00`;
      const endIso = `${params.date}T${params.endTime}:00-04:00`;
      const patched = await client.calendar.events.patch({
        calendarId: client.calendarId,
        eventId,
        requestBody: {
          start: { dateTime: startIso, timeZone: 'America/La_Paz' },
          end: { dateTime: endIso, timeZone: 'America/La_Paz' },
        },
      });

      const videoUri =
        patched.data.hangoutLink ||
        patched.data.conferenceData?.entryPoints?.find((ep) => ep.entryPointType === 'video')?.uri ||
        existing.meetLink ||
        '';
      const verifiedUri = normalizeVerifiedMeetUrl(videoUri);
      if (verifiedUri) {
        const resolvedEventId = patched.data.id || eventId;
        return {
          meetLink: verifiedUri,
          meetUrl: verifiedUri,
          meetingCode: extractMeetingCode(verifiedUri),
          meetStatus: 'confirmed',
          meetEventId: resolvedEventId,
          calendarEventId: resolvedEventId,
          meetProvider: 'google-calendar-meet',
        };
      }
    } catch (err) {
      console.warn(
        '[GoogleMeetService] Calendar event reschedule notice:',
        err instanceof Error ? err.message : err
      );
    }
  }

  const verifiedExisting = normalizeVerifiedMeetUrl(existing.meetLink);
  if (verifiedExisting && isConfirmedMeetStatus(existing.meetStatus)) {
    return {
      meetLink: verifiedExisting,
      meetUrl: verifiedExisting,
      meetingCode: extractMeetingCode(verifiedExisting),
      meetStatus: 'confirmed',
      ...(eventId ? { meetEventId: eventId, calendarEventId: eventId } : {}),
      meetProvider:
        existing.meetProvider || (eventId ? 'google-calendar-meet' : 'configured-room'),
    };
  }

  return provisionGoogleMeetForBooking(params);
}

/**
 * Best-effort cancellation of any Calendar event associated with a cancelled booking.
 */
export async function cancelGoogleMeetEvent(calendarEventId?: string): Promise<void> {
  if (!calendarEventId) return;
  const client = getCalendarClient();
  if (!client) return;

  try {
    await client.calendar.events.delete({
      calendarId: client.calendarId,
      eventId: calendarEventId,
    });
  } catch (err) {
    console.warn(
      '[GoogleMeetService] Calendar event delete notice:',
      err instanceof Error ? err.message : err
    );
  }
}
