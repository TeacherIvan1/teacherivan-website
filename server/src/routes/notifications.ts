import { Router, Response } from 'express';
import { requireAuth, requireAdmin, AuthenticatedRequest } from '../middleware/auth.js';
import {
  notificationStore,
  PushAudience,
  NotificationActionView,
} from '../services/notificationStore.js';
import { userStore } from '../services/userStore.js';
import { bookingStore } from '../services/bookingStore.js';
import { evaluateServerReminders } from '../services/reminderEvaluator.js';

const router = Router();

const VALID_AUDIENCES: PushAudience[] = ['all', 'free', 'essential', 'pro', 'executive', 'user'];
const VALID_ACTIONS: NotificationActionView[] = ['map', 'simulator', 'schedule', 'path', ''];

function normalizeActionView(raw: unknown): NotificationActionView {
  if (raw === 'path' || raw === 'lesson-generator') return 'map';
  if (typeof raw === 'string' && VALID_ACTIONS.includes(raw as NotificationActionView)) {
    return raw as NotificationActionView;
  }
  return '';
}

/**
 * POST /api/admin/notifications/push
 * Restricted to authenticated Admin users (e.g., ivan@teacherivan.com).
 */
router.post('/admin/notifications/push', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { title, body, audience = 'all', targetUserId, targetEmail, actionView = '' } = req.body || {};

    if (!title || typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 120) {
      return res.status(400).json({
        error: 'Notification title is required (2 to 120 characters).',
        errorEs: 'El título de la notificación es obligatorio (2 a 120 caracteres).',
        errorEn: 'Notification title is required (2 to 120 characters).',
      });
    }

    if (!body || typeof body !== 'string' || body.trim().length < 2 || body.trim().length > 500) {
      return res.status(400).json({
        error: 'Notification message body is required (2 to 500 characters).',
        errorEs: 'El mensaje de la notificación es obligatorio (2 a 500 caracteres).',
        errorEn: 'Notification message body is required (2 to 500 characters).',
      });
    }

    const safeAudience: PushAudience = VALID_AUDIENCES.includes(audience) ? audience : 'all';
    const safeAction: NotificationActionView = normalizeActionView(actionView);

    if (safeAudience === 'user' && !targetUserId && !targetEmail) {
      return res.status(400).json({
        error: 'Target student ID or email is required when audience is set to user.',
        errorEs: 'Debes seleccionar un estudiante específico.',
        errorEn: 'Target student is required when audience is set to user.',
      });
    }

    const notification = notificationStore.createNotification({
      title,
      body,
      audience: safeAudience,
      targetUserId,
      targetEmail,
      actionView: safeAction,
      createdBy: req.user?.email || 'ivan@teacherivan.com',
    });

    const allUsers = userStore.getAllUsers();
    const matchedCount = allUsers.filter((u) => notificationStore.doesNotificationMatchUser(notification, u)).length;

    return res.status(200).json({
      status: 'ok',
      notification,
      matchedCount,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/admin/notifications/push Error]:', msg);
    return res.status(500).json({ error: 'Failed to dispatch push notification.' });
  }
});

/**
 * GET /api/admin/notifications
 * Returns recent dispatched push notifications for Admin Dev Mode history.
 */
router.get('/admin/notifications', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  try {
    const notifications = notificationStore.getAllNotifications();
    return res.status(200).json({
      status: 'ok',
      notifications,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[GET /api/admin/notifications Error]:', msg);
    return res.status(500).json({ error: 'Failed to list admin notifications.' });
  }
});

/**
 * GET /api/notifications/me
 * Returns matching admin push notifications and server-evaluated automated reminders.
 */
router.get('/notifications/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const notifications = notificationStore.getNotificationsForUser(user).map((n) => ({
      ...n,
      actionView: normalizeActionView(n.actionView),
    }));
    const bookings = bookingStore.getBookingsForStudent(user.id || user.email);
    const automatedReminders = evaluateServerReminders(user, bookings);

    return res.status(200).json({
      status: 'ok',
      notifications,
      automatedReminders,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[GET /api/notifications/me Error]:', msg);
    return res.status(500).json({ error: 'Failed to fetch user notifications.' });
  }
});

/**
 * POST /api/notifications/:id/read
 * Marks a push notification read for the authenticated user.
 */
router.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const ok = notificationStore.markAsRead(id, req.user!.id);
    return res.status(200).json({ status: 'ok', marked: ok });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/notifications/:id/read Error]:', msg);
    return res.status(500).json({ error: 'Failed to mark notification read.' });
  }
});

export default router;
