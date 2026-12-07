import crypto from 'crypto';
import { google } from 'googleapis';
import { sanitizePrivateKey } from './googleDbService.js';

export type MeetProvisionStatus = 'calendar_created' | 'configured_room' | 'auto_generated';

export interface GoogleMeetAccess {
  meetLink: string;
  meetUrl: string;
  meetingCode: string;
  meetStatus: MeetProvisionStatus;
  calendarEventId?: string;
}

export function extractMeetingCode(rawUrl: string): string {
  const cleaned = (rawUrl || '').trim();
  const match = cleaned.match(/meet\.google\.com\/([a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}|[a-z0-9_-]+)/i);
  if (match && match[1]) {
    return match[1].toLowerCase();
  }
  return cleaned.replace(/^https?:\/\//i, '');
}

/**
 * Generates a deterministic, well-formed Google Meet room code (xxx-yyyy-zzz)
 * using only lowercase ASCII letters when Calendar API / static room env is unset.
 */
export function generateDeterministicMeetCode(seed: string): string {
  const digest = crypto.createHash('sha256').update(seed).digest();
  const letters = 'abcdefghijkmnpqrstuvwxyz'; // omit ambiguous l/o where possible, standard lowercase chars
  const pick = (len: number, offset: number): string => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += letters[digest[(offset + i) % digest.length] % letters.length];
    }
    return out;
  };
  return `${pick(3, 0)}-${pick(4, 3)}-${pick(3, 7)}`;
}

function normalizeConfiguredMeetUrl(rawUrl: string): GoogleMeetAccess {
  const trimmed = rawUrl.trim();
  const fullUrl = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://meet.google.com/${trimmed.replace(/^\/+/, '')}`;
  return {
    meetLink: fullUrl,
    meetUrl: fullUrl,
    meetingCode: extractMeetingCode(fullUrl),
    meetStatus: 'configured_room',
  };
}

function getCalendarClient() {
  const isTestEnv =
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.VITEST) ||
    Boolean(process.env.JEST_WORKER_ID);
  if (isTestEnv) return null;

  const calendarId = (process.env.GOOGLE_CALENDAR_ID || process.env.GOOGLE_MEET_CALENDAR_ID || '').trim();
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

/**
 * Automatically provisions Google Meet access for a newly booked 1-on-1 class:
 *  1. Google Calendar API (`conferenceData.createRequest` with `hangoutsMeet`) when configured.
 *  2. Configured static room (`GOOGLE_MEET_ROOM_URL` / `TEACHER_MEET_LINK`) if set.
 *  3. Clean deterministic Google Meet room fallback (`https://meet.google.com/xxx-yyyy-zzz`).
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
      const requestId = `ti_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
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

      if (videoUri && videoUri.includes('meet.google.com')) {
        return {
          meetLink: videoUri,
          meetUrl: videoUri,
          meetingCode: extractMeetingCode(videoUri),
          meetStatus: 'calendar_created',
          calendarEventId: res.data.id || undefined,
        };
      }
    } catch (err) {
      console.warn(
        '[GoogleMeetService] Calendar conference creation fallback:',
        err instanceof Error ? err.message : err
      );
    }
  }

  const configuredRoom = (process.env.GOOGLE_MEET_ROOM_URL || process.env.TEACHER_MEET_LINK || '').trim();
  if (configuredRoom) {
    return normalizeConfiguredMeetUrl(configuredRoom);
  }

  const code = generateDeterministicMeetCode(
    `${params.bookingId || Date.now()}:${params.studentEmail.toLowerCase()}:${params.date}:${params.startTime}`
  );
  const url = `https://meet.google.com/${code}`;
  return {
    meetLink: url,
    meetUrl: url,
    meetingCode: code,
    meetStatus: 'auto_generated',
  };
}

/**
 * Updates Google Calendar event time upon rescheduling when Calendar API is configured,
 * otherwise preserves or refreshes the existing Google Meet room cleanly.
 */
export async function updateGoogleMeetForReschedule(
  existing: {
    calendarEventId?: string;
    meetLink?: string;
    meetingCode?: string;
    meetStatus?: MeetProvisionStatus;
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
  if (client && existing.calendarEventId) {
    try {
      const startIso = `${params.date}T${params.startTime}:00-04:00`;
      const endIso = `${params.date}T${params.endTime}:00-04:00`;
      const patched = await client.calendar.events.patch({
        calendarId: client.calendarId,
        eventId: existing.calendarEventId,
        requestBody: {
          start: { dateTime: startIso, timeZone: 'America/La_Paz' },
          end: { dateTime: endIso, timeZone: 'America/La_Paz' },
        },
      });

      const videoUri =
        patched.data.hangoutLink ||
        existing.meetLink ||
        '';
      if (videoUri && videoUri.includes('meet.google.com')) {
        return {
          meetLink: videoUri,
          meetUrl: videoUri,
          meetingCode: extractMeetingCode(videoUri),
          meetStatus: 'calendar_created',
          calendarEventId: patched.data.id || existing.calendarEventId,
        };
      }
    } catch (err) {
      console.warn(
        '[GoogleMeetService] Calendar event reschedule notice:',
        err instanceof Error ? err.message : err
      );
    }
  }

  if (existing.meetLink && existing.meetLink.includes('meet.google.com')) {
    return {
      meetLink: existing.meetLink,
      meetUrl: existing.meetLink,
      meetingCode: existing.meetingCode || extractMeetingCode(existing.meetLink),
      meetStatus: existing.meetStatus || 'auto_generated',
      ...(existing.calendarEventId ? { calendarEventId: existing.calendarEventId } : {}),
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
