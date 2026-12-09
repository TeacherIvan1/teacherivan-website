import { Router, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthenticatedRequest, requireAuth, optionalAuth } from '../middleware/auth.js';
import { sendServiceEmail } from '../services/emailService.js';

const router = Router();
router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));

async function deliverRequest(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { type, note } = req.body ?? {};
  const validType = ['delete_account', 'access_data', 'correct_data', 'report_ai_content'].includes(type);
  if (!validType || (type === 'report_ai_content' && (typeof note !== 'string' || !note.trim() || note.length > 1000))) {
    res.status(400).json({ error: 'INVALID_REQUEST' });
    return;
  }
  if (type !== 'report_ai_content' && !req.user) {
    res.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    return;
  }
  const kind = type === 'report_ai_content' ? 'ai_content_report' : 'privacy_request';
  const user = req.user;
  const text = [
    `Request: ${type}`,
    ...(user ? [`Account ID: ${user.id}`, `Reply to account email: ${user.email}`] : []),
    ...(type === 'report_ai_content' ? ['', note.trim()] : []),
  ].join('\n');
  const result = await sendServiceEmail({
    to: process.env.PRIVACY_REQUEST_EMAIL?.trim() || 'ivan@teacherivan.com',
    subject: type === 'report_ai_content' ? 'Teacher Ivan | AI content report' : `Teacher Ivan | ${type}`,
    text,
  }, { type: kind });
  if (!result.delivered) {
    res.status(503).json({ error: 'DELIVERY_UNAVAILABLE' });
    return;
  }
  res.status(202).json({ status: 'received' });
}

router.post('/account', requireAuth, (req, res, next) => { void deliverRequest(req, res).catch(next); });
router.post('/report-ai', optionalAuth, (req, res, next) => {
  if (req.body?.type !== 'report_ai_content') {
    res.status(400).json({ error: 'INVALID_REQUEST' });
    return;
  }
  void deliverRequest(req, res).catch(next);
});

export default router;
