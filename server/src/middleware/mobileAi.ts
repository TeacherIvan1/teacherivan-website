import { NextFunction, Response } from 'express';
import { AuthenticatedRequest, optionalAuth } from './auth.js';

const mobileOrigins = new Set(['capacitor://app.teacherivan.com', 'https://app.teacherivan.com']);

export function requireMobileAiAccess(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!mobileOrigins.has(req.get('Origin') ?? '')) {
    next();
    return;
  }
  optionalAuth(req, res, () => {
    const now = new Date();
    now.setUTCFullYear(now.getUTCFullYear() - 18);
    const birth = req.user?.dateOfBirth;
    const parsedBirth = new Date(birth ?? '');
    const isAdult = typeof birth === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(birth)
      && Number.isFinite(parsedBirth.getTime()) && parsedBirth.toISOString().slice(0, 10) === birth
      && birth <= now.toISOString().slice(0, 10);
    if (process.env.MOBILE_AI_ENABLED !== 'true' || !isAdult
      || req.get('X-AI-Consent') !== 'teacher-ivan-ai-v2') {
      res.status(403).json({ code: 'MOBILE_AI_UNAVAILABLE' });
      return;
    }
    next();
  });
}
