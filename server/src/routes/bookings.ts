import { Router, Request, Response } from 'express';
import { bookingStore, BookingStartTime, VALID_SLOTS } from '../services/bookingStore.js';
import { googleDbService } from '../services/googleDbService.js';
import {
  provisionGoogleMeetForBooking,
  updateGoogleMeetForReschedule,
  cancelGoogleMeetEvent,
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
          ? 'El Plan Essential (300 BOB) es 100% autónomo (Laboratorio de Voz 24/7 y Recursos Ilimitados). Para agendar clases en vivo 1 a 1, actualiza al Plan Pro (580 BOB — 3 clases/sem) o Executive (850 BOB — 5 clases/sem).'
          : 'El plan Gratuito no incluye clases en vivo 1 a 1. Por favor activa el Plan Pro (580 BOB — 3 clases/sem) o Executive (850 BOB — 5 clases/sem) por WhatsApp para agendar.';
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
      calendarEventId: meetAccess.calendarEventId,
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
      calendarEventId: meetAccess.calendarEventId,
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

    cancelGoogleMeetEvent(booking.calendarEventId).catch(() => {});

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

export default router;
