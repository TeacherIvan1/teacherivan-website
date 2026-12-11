import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { Router, Request, Response } from 'express';
import { bookingStore, BookingStartTime, VALID_SLOTS, isSlotWithinLeadTime } from '../services/bookingStore.js';
import { googleDbService } from '../services/googleDbService.js';
import { userStore } from '../services/userStore.js';
import {
  GOOGLE_CALENDAR_OAUTH_SCOPES,
  createCalendarOAuthClient,
  getGoogleMeetProvisionStatus,
  provisionGoogleMeetForBooking,
  setRuntimeCalendarRefreshToken,
  updateGoogleMeetForReschedule,
  cancelGoogleMeetEvent,
  normalizeVerifiedMeetUrl,
} from '../services/googleMeetService.js';
import { requireAuth, requireAdmin, optionalAuth, AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

/**
 * GET /api/bookings?weekStart=YYYY-MM-DD&force=true
 * Returns active bookings for the specified week (or all if not specified) plus authoritative cancelled IDs
 */
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.query.force === 'true') {
      await googleDbService.syncFromGoogleDb(true);
    }
    const weekStart = req.query.weekStart as string | undefined;
    const bookings = weekStart
      ? bookingStore.getBookingsForWeek(weekStart)
      : bookingStore.getAllBookings();

    return res.status(200).json({
      status: 'ok',
      total: bookings.length,
      bookings,
      cancelledBookingIds: bookingStore.getCancelledBookingIds(),
      googleDbStatus: googleDbService.getStatus(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[GET /api/bookings Error]:', msg);
    return res.status(500).json({ error: 'Internal server error fetching bookings' });
  }
});

/**
 * POST /api/bookings
 * Body: { date, startTime, learningGoal }
 * Strictly authenticated; provisions Google Meet access automatically.
 */
router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const { date, startTime, learningGoal, focusLessons, studentStageSnapshot } = req.body || {};

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        error: 'Valid date (YYYY-MM-DD) is required.',
        errorEs: 'Se requiere una fecha válida (AAAA-MM-DD).',
        errorEn: 'Valid date (YYYY-MM-DD) is required.',
      });
    }
    if (!startTime) {
      return res.status(400).json({
        error: 'Class start time is required.',
        errorEs: 'La hora de inicio de la clase es requerida.',
        errorEn: 'Class start time is required.',
      });
    }

    const slot = VALID_SLOTS.find((s) => s.start === startTime);
    if (!slot) {
      return res.status(400).json({
        error: 'Invalid class time slot. Available hours are 14:00 to 20:00.',
        errorEs: 'Horario no válido. Las clases son de 14:00 a 20:00 BOT.',
        errorEn: 'Invalid class time slot. Available hours are 14:00 to 20:00.',
      });
    }

    if (isSlotWithinLeadTime(date, slot.start)) {
      return res.status(400).json({
        code: 'BOOKING_LEAD_TIME_REQUIRED',
        error: 'Classes must be booked at least 4 hours before the start time.',
        errorEs: 'Solo puedes reservar una clase con al menos 4 horas de anticipación.',
        errorEn: 'You can only book a class at least 4 hours before it starts.',
      });
    }

    const plan = user.plan || (user.role === 'admin' ? 'executive' : 'free');
    let maxWeeklyClasses = 0;
    if (user.role === 'admin') {
      maxWeeklyClasses = 99;
    } else if (plan === 'pro') {
      maxWeeklyClasses = 3;
    } else if (plan === 'executive') {
      maxWeeklyClasses = 5;
    } else {
      maxWeeklyClasses = 0;
    }

    if (maxWeeklyClasses === 0) {
      const quotaMessage =
        plan === 'essential'
          ? 'El Plan Essential (300 BOB) es 100% autónomo (Laboratorio de Voz 24/7 y Mapa Interactivo). Para agendar clases en vivo 1 a 1, cambia al Plan Pro (580 BOB, 3 clases por semana) o Executive (850 BOB, 5 clases por semana).'
          : 'El plan Gratuito no incluye clases en vivo 1 a 1. Activa el Plan Pro (580 BOB, 3 clases por semana) o Executive (850 BOB, 5 clases por semana) por WhatsApp para agendar.';
      return res.status(403).json({
        error: quotaMessage,
        errorEs: quotaMessage,
        errorEn: 'Live 1-on-1 classes require an active Pro or Executive plan.',
      });
    }

    const resolvedGoal = learningGoal || user.learningGoals?.primaryGoal || 'Daily Conversational Fluency';
    const meetAccess = await provisionGoogleMeetForBooking({
      studentName: user.fullName,
      studentEmail: user.email,
      date,
      startTime: slot.start,
      endTime: slot.end,
      learningGoal: resolvedGoal,
    });

    const booking = bookingStore.createBooking({
      studentId: user.id,
      studentName: user.fullName,
      studentEmail: user.email,
      studentCountry: user.country || 'Bolivia',
      date,
      startTime: slot.start as BookingStartTime,
      learningGoal: resolvedGoal,
      maxWeeklyClasses,
      focusLessons: Array.isArray(focusLessons) ? focusLessons : undefined,
      studentStageSnapshot: studentStageSnapshot || user.learningStage,
      meetLink: meetAccess.meetLink,
      meetUrl: meetAccess.meetUrl,
      meetingCode: meetAccess.meetingCode,
      meetStatus: meetAccess.meetStatus,
      meetEventId: meetAccess.meetEventId,
      calendarEventId: meetAccess.calendarEventId,
      meetProvider: meetAccess.meetProvider,
    });

    googleDbService.upsertBookingInGoogleDb(booking).catch((dbErr) => {
      console.warn('[Google DB] Async upsert booking notice:', dbErr);
    });

    return res.status(201).json({
      status: 'ok',
      booking,
      bookings: bookingStore.getAllBookings(),
      cancelledBookingIds: bookingStore.getCancelledBookingIds(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/bookings Error]:', msg);

    if (msg.includes('already booked')) {
      return res.status(409).json({ error: msg });
    }
    if (msg.includes('límite') || msg.includes('limit') || msg.includes('already have a class')) {
      return res.status(403).json({ error: msg });
    }

    return res.status(400).json({ error: msg });
  }
});

async function handleRescheduleBooking(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user!;
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const { date, startTime } = req.body || {};

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        error: 'Valid new date (YYYY-MM-DD) is required.',
        errorEs: 'Se requiere una nueva fecha válida (AAAA-MM-DD).',
        errorEn: 'Valid new date (YYYY-MM-DD) is required.',
      });
    }
    if (!startTime) {
      return res.status(400).json({
        error: 'New class start time is required.',
        errorEs: 'La nueva hora de inicio es obligatoria.',
        errorEn: 'New class start time is required.',
      });
    }

    const slot = VALID_SLOTS.find((s) => s.start === startTime);
    if (!slot) {
      return res.status(400).json({
        error: 'Invalid class time slot. Available hours are 14:00 to 20:00.',
        errorEs: 'Horario no válido. Las clases son de 14:00 a 20:00 BOT.',
        errorEn: 'Invalid class time slot. Available hours are 14:00 to 20:00.',
      });
    }

    if (isSlotWithinLeadTime(date, slot.start)) {
      return res.status(400).json({
        code: 'BOOKING_LEAD_TIME_REQUIRED',
        error: 'Classes must be booked at least 4 hours before the start time.',
        errorEs: 'Solo puedes reprogramar una clase con al menos 4 horas de anticipación.',
        errorEn: 'You can only reschedule a class at least 4 hours before it starts.',
      });
    }

    const existing = bookingStore.getBookingById(id);
    if (!existing || existing.status === 'cancelled' || bookingStore.isCancelled(id)) {
      return res.status(404).json({
        error: 'Booking not found or already cancelled.',
        errorEs: 'No se encontró la reserva o ya fue cancelada.',
        errorEn: 'Booking not found or already cancelled.',
      });
    }

    const isOwner =
      existing.studentId === user.id ||
      existing.studentEmail.toLowerCase() === user.email.toLowerCase();
    const isAdmin = user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        error: 'Forbidden: You cannot reschedule another student booking.',
        errorEs: 'Acceso denegado: No puedes reprogramar la clase de otro estudiante.',
        errorEn: 'Forbidden: You cannot reschedule another student booking.',
      });
    }

    const meetAccess = await updateGoogleMeetForReschedule(existing, {
      bookingId: existing.id,
      studentName: existing.studentName,
      studentEmail: existing.studentEmail,
      date,
      startTime: slot.start,
      endTime: slot.end,
      learningGoal: existing.learningGoal,
    });

    const updated = bookingStore.rescheduleBooking(id, {
      date,
      startTime: slot.start as BookingStartTime,
      meetLink: meetAccess.meetLink,
      meetUrl: meetAccess.meetUrl,
      meetingCode: meetAccess.meetingCode,
      meetStatus: meetAccess.meetStatus,
      meetEventId: meetAccess.meetEventId,
      calendarEventId: meetAccess.calendarEventId,
      meetProvider: meetAccess.meetProvider,
    });

    googleDbService.upsertBookingInGoogleDb(updated).catch((dbErr) => {
      console.warn('[Google DB] Async reschedule upsert notice:', dbErr);
    });

    return res.status(200).json({
      status: 'ok',
      booking: updated,
      bookings: bookingStore.getAllBookings(),
      cancelledBookingIds: bookingStore.getCancelledBookingIds(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Reschedule Booking Error]:', msg);
    if (msg.includes('already booked')) {
      return res.status(409).json({ error: msg });
    }
    return res.status(400).json({ error: msg });
  }
}

router.put('/:id', requireAuth, handleRescheduleBooking);
router.patch('/:id/reschedule', requireAuth, handleRescheduleBooking);

/**
 * DELETE /api/bookings/:id
 * Enforces ownership; authoritatively removes booking and records tombstone so caches never resurrect it.
 */
router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;

    const booking = bookingStore.getBookingById(id);
    if (!booking) {
      // Idempotent cancellation for already-deleted or stale client bookings
      if (bookingStore.isCancelled(id) || user.role === 'admin') {
        bookingStore.markCancelled(id);
        await googleDbService.deleteBookingInGoogleDb(id).catch(() => {});
        return res.status(200).json({
          status: 'ok',
          deletedId: id,
          bookings: bookingStore.getAllBookings(),
          cancelledBookingIds: bookingStore.getCancelledBookingIds(),
        });
      }
      return res.status(404).json({ error: 'Booking not found.' });
    }

    const isOwner =
      booking.studentId === user.id ||
      booking.studentEmail.toLowerCase() === user.email.toLowerCase();
    const isAdmin = user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        error: 'Forbidden: You cannot cancel another student booking.',
        errorEs: 'Acceso denegado: No puedes cancelar la clase de otro estudiante.',
        errorEn: 'Forbidden: You cannot cancel another student booking.',
      });
    }

    const success = bookingStore.deleteBooking(id, booking.studentId);
    if (!success) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    cancelGoogleMeetEvent(booking.meetEventId || booking.calendarEventId).catch(() => {});

    googleDbService.deleteBookingInGoogleDb(id).catch((dbErr) => {
      console.warn('[Google DB] Async cancel booking notice:', dbErr);
    });

    return res.status(200).json({
      status: 'ok',
      deletedId: id,
      bookings: bookingStore.getAllBookings(),
      cancelledBookingIds: bookingStore.getCancelledBookingIds(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[DELETE /api/bookings/:id Error]:', msg);
    return res.status(400).json({ error: msg });
  }
});

/**
 * PATCH /api/bookings/:id/focus-lessons
 * Allows the booking student or Teacher Ivan (admin) to pin/update specific
 * lessons ("Focus in Weekly Class") and attach live stage telemetry.
 */
router.patch('/:id/focus-lessons', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const { focusLessons, studentStageSnapshot } = req.body || {};

    const booking = bookingStore.getBookingById(id);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    const isOwner =
      booking.studentId === user.id ||
      booking.studentEmail.toLowerCase() === user.email.toLowerCase();
    const isAdmin = user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        error: 'Forbidden: You cannot modify another student class focus.',
        errorEs: 'Acceso denegado: No puedes modificar los temas de clase de otro estudiante.',
      });
    }

    if (!Array.isArray(focusLessons)) {
      return res.status(400).json({ error: 'focusLessons array is required.' });
    }

    const updated = bookingStore.updateBookingFocusLessons(id, focusLessons, studentStageSnapshot);
    if (!updated) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    return res.status(200).json({
      status: 'ok',
      booking: updated,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[PATCH /api/bookings/:id/focus-lessons Error]:', msg);
    return res.status(400).json({ error: msg });
  }
});

/**
 * PATCH /api/bookings/:id/meet-link
 * Admin-only endpoint to attach a verified Google Meet link to a booking.
 */
router.patch('/:id/meet-link', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const rawMeetLink = typeof req.body?.meetLink === 'string' ? req.body.meetLink : req.body?.meetUrl;
    const verified = normalizeVerifiedMeetUrl(rawMeetLink);

    if (!verified) {
      return res.status(400).json({
        error: 'Please enter a valid Google Meet link (https://meet.google.com/xxx-yyyy-zzz).',
        errorEs: 'Ingresa un enlace válido de Google Meet (https://meet.google.com/xxx-yyyy-zzz).',
        errorEn: 'Please enter a valid Google Meet link (https://meet.google.com/xxx-yyyy-zzz).',
      });
    }

    const updated = bookingStore.updateBookingMeetLink(id, verified);
    googleDbService.upsertBookingInGoogleDb(updated).catch((dbErr) => {
      console.warn('[Google DB] Async meet-link upsert notice:', dbErr);
    });

    return res.status(200).json({
      status: 'ok',
      booking: updated,
      bookings: bookingStore.getAllBookings(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[PATCH /api/bookings/:id/meet-link Error]:', msg);
    return res.status(400).json({ error: msg });
  }
});

/**
 * GET /api/bookings/export
 * Admin overview of all active booked classes + cancelled tombstones
 */
router.get('/export', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  try {
    const all = bookingStore.getAllBookings();
    return res.status(200).json({
      status: 'ok',
      total: all.length,
      bookings: all,
      cancelledBookingIds: bookingStore.getCancelledBookingIds(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[GET /api/bookings/export Error]:', msg);
    return res.status(500).json({ error: 'Internal server error exporting bookings' });
  }
});

const oauthStateSecret =
  process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface CalendarOAuthStatePayload {
  purpose: 'calendar_oauth';
  adminUserId: string;
  redirectUri: string;
  nonce: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveCalendarOAuthRedirectUri(req: Request): string {
  const explicit = process.env.GOOGLE_CALENDAR_OAUTH_REDIRECT_URI?.trim();
  if (explicit) return explicit;

  const backendUrl = process.env.BACKEND_URL?.trim();
  if (backendUrl) {
    return `${backendUrl.replace(/\/+$/, '')}/api/bookings/calendar-oauth/callback`;
  }

  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  const protocol = forwardedProto || req.protocol || 'https';
  const defaultHost =
    process.env.PUBLIC_API_URL?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '') ||
    'teacherivan-website.onrender.com';
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || defaultHost)
    .split(',')[0]
    .trim();

  return `${protocol}://${host}/api/bookings/calendar-oauth/callback`;
}

/**
 * GET /api/bookings/calendar-status
 * Admin-only check of Google Meet / Calendar provisioning readiness.
 */
router.get('/calendar-status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({
    status: 'ok',
    ...getGoogleMeetProvisionStatus(),
  });
});

/**
 * GET /api/bookings/calendar-oauth/start
 * Admin-only entry point to authorize Google Calendar OAuth2 and obtain a refresh token.
 */
router.get('/calendar-oauth/start', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const adminUserId = req.user?.id;
  if (!adminUserId) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const redirectUri = resolveCalendarOAuthRedirectUri(req);
  const oauth2Client = createCalendarOAuthClient(redirectUri);
  if (!oauth2Client) {
    return res.status(503).json({
      error: 'Google OAuth client credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured.',
    });
  }

  const statePayload: CalendarOAuthStatePayload = {
    purpose: 'calendar_oauth',
    adminUserId,
    redirectUri,
    nonce: crypto.randomBytes(16).toString('hex'),
  };

  const stateToken = jwt.sign(statePayload, oauthStateSecret, { expiresIn: '10m' });
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: true,
    scope: GOOGLE_CALENDAR_OAUTH_SCOPES,
    state: stateToken,
  });

  const acceptHeader = String(req.headers.accept || '');
  if (req.query.format === 'json' || (acceptHeader.includes('application/json') && !acceptHeader.includes('text/html'))) {
    return res.status(200).json({
      status: 'ok',
      authUrl,
      redirectUri,
    });
  }

  return res.redirect(authUrl);
});

/**
 * GET /api/bookings/calendar-oauth/callback
 * CSRF-protected OAuth2 callback verifying signed state + admin user, activating runtime
 * refresh token and rendering a no-store copy screen for GOOGLE_CALENDAR_REFRESH_TOKEN.
 */
router.get('/calendar-oauth/callback', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');

  const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
  if (errorParam) {
    return res.status(400).type('html').send(
      `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Calendar OAuth Cancelled</title></head><body style="font-family:Inter,system-ui,sans-serif;padding:32px;color:#1A3153;"><h1>Google Calendar authorization was not completed</h1><p>Error: ${escapeHtml(errorParam)}</p></body></html>`
    );
  }

  const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
  const stateParam = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  if (!code || !stateParam) {
    return res.status(400).type('html').send(
      '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Invalid OAuth Request</title></head><body style="font-family:Inter,system-ui,sans-serif;padding:32px;color:#1A3153;"><h1>Missing authorization code or state token.</h1></body></html>'
    );
  }

  let decoded: CalendarOAuthStatePayload;
  try {
    const rawDecoded = jwt.verify(stateParam, oauthStateSecret) as Partial<CalendarOAuthStatePayload>;
    if (
      rawDecoded.purpose !== 'calendar_oauth' ||
      typeof rawDecoded.adminUserId !== 'string' ||
      typeof rawDecoded.redirectUri !== 'string'
    ) {
      throw new Error('Invalid state payload');
    }
    decoded = rawDecoded as CalendarOAuthStatePayload;
  } catch {
    return res.status(403).type('html').send(
      '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Invalid State</title></head><body style="font-family:Inter,system-ui,sans-serif;padding:32px;color:#1A3153;"><h1>Invalid or expired authorization state.</h1><p>Please restart the Google Calendar OAuth flow as admin.</p></body></html>'
    );
  }

  const adminUser = userStore.findById(decoded.adminUserId);
  if (!adminUser || adminUser.role !== 'admin') {
    return res.status(403).type('html').send(
      '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Forbidden</title></head><body style="font-family:Inter,system-ui,sans-serif;padding:32px;color:#1A3153;"><h1>Admin privileges required.</h1></body></html>'
    );
  }

  const oauth2Client = createCalendarOAuthClient(decoded.redirectUri);
  if (!oauth2Client) {
    return res.status(503).type('html').send(
      '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>OAuth Not Configured</title></head><body style="font-family:Inter,system-ui,sans-serif;padding:32px;color:#1A3153;"><h1>Google OAuth credentials missing on server.</h1></body></html>'
    );
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    const refreshToken = tokens.refresh_token?.trim() || '';
    if (!refreshToken) {
      return res.status(400).type('html').send(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>No Refresh Token Returned</title></head><body style="font-family:Inter,system-ui,sans-serif;padding:32px;color:#1A3153;"><h1>Google did not return a refresh token.</h1><p>Revoke existing app consent in Google Account Security and run the consent prompt again.</p></body></html>'
      );
    }

    setRuntimeCalendarRefreshToken(refreshToken);

    return res.status(200).type('html').send(
      `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Google Calendar Connected - Teacher Ivan</title>
</head>
<body style="font-family:Inter,system-ui,sans-serif;background:#FAFAFA;color:#1A3153;padding:32px;max-width:760px;margin:0 auto;">
  <h1 style="margin-bottom:8px;">Google Calendar & Meet Connected</h1>
  <p>Runtime provisioning is now active on this server instance. Save the environment variable below in Render so it persists across restarts:</p>
  <pre style="background:#091326;color:#FAFAFA;padding:16px;border-radius:8px;overflow-x:auto;font-size:13px;">GOOGLE_CALENDAR_ID=primary
GOOGLE_CALENDAR_REFRESH_TOKEN=${escapeHtml(refreshToken)}</pre>
  <p style="font-size:14px;color:#4A5568;">Do not share this screen or commit this token to Git.</p>
</body>
</html>`
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[GET /api/bookings/calendar-oauth/callback Error]:', msg);
    return res.status(500).type('html').send(
      `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>OAuth Exchange Failed</title></head><body style="font-family:Inter,system-ui,sans-serif;padding:32px;color:#1A3153;"><h1>Failed to exchange OAuth authorization code.</h1><p>${escapeHtml(msg)}</p></body></html>`
    );
  }
});

export default router;
