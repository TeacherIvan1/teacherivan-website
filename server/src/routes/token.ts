import { Router, Response } from 'express';
import { mintEphemeralToken } from '../services/geminiAuth.js';
import { userStore } from '../services/userStore.js';
import { guestQuotaStore, getNextUtcResetIso } from '../services/guestQuotaStore.js';
import { AuthenticatedRequest, optionalAuth } from '../middleware/auth.js';

const router = Router();

function getGuestQuotaKey(req: AuthenticatedRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
    ? forwarded.split(',')[0]
    : undefined;
  return (firstForwarded || req.ip || req.socket?.remoteAddress || 'guest:unknown').trim();
}

function buildQuotaPayload(req: AuthenticatedRequest) {
  const userIdOrEmail = req.user?.id;
  if (userIdOrEmail) {
    const q = userStore.getDailyQuota(userIdOrEmail);
    const remaining: number | 'unlimited' = q.max === -1 ? 'unlimited' : Math.max(0, q.max - q.used);
    return {
      scope: q.max === -1 ? ('unlimited' as const) : ('free' as const),
      used: q.used,
      max: q.max,
      remaining,
      resetAtIso: getNextUtcResetIso(),
    };
  }
  return guestQuotaStore.getQuota(getGuestQuotaKey(req));
}

/**
 * GET /api/token/quota
 * Returns authoritative remaining daily attempts for guests and signed-in accounts
 * without incrementing usage.
 */
router.get('/quota', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    quota: buildQuotaPayload(req),
  });
});

/**
 * Handles minting a short-lived ephemeral token for client-side Live API connections.
 * Supports both GET and POST requests. Enforces daily simulator quotas by plan & guest IP.
 */
async function handleTokenRequest(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const requestedModel = (req.body?.model || req.query?.model) as string | undefined;
    const purpose = ((req.body?.purpose || req.query?.purpose || 'conversation') as string).trim();
    const userIdOrEmail = req.user?.id;

    let quotaResult: { allowed: boolean; reason?: string; quota: Record<string, unknown> } | undefined;

    // Interactive map / diagnostic retry prompts ('lesson_voice') mint a voice token without consuming daily practice quota
    if (purpose !== 'lesson_voice') {
      if (userIdOrEmail) {
        const userQuota = userStore.checkAndIncrementDailyQuota(userIdOrEmail);
        if (!userQuota.allowed) {
          res.status(403).json({
            success: false,
            error: 'DAILY_QUOTA_REACHED',
            message: userQuota.reason || 'Has alcanzado tu límite diario de sesiones del simulador de voz.',
            quota: {
              ...userQuota.quota,
              scope: userQuota.quota.max === -1 ? 'unlimited' : 'free',
              remaining: userQuota.quota.max === -1 ? 'unlimited' : Math.max(0, userQuota.quota.max - userQuota.quota.used),
              resetAtIso: getNextUtcResetIso(),
            },
          });
          return;
        }
        quotaResult = {
          allowed: true,
          quota: {
            ...userQuota.quota,
            scope: userQuota.quota.max === -1 ? 'unlimited' : 'free',
            remaining: userQuota.quota.max === -1 ? 'unlimited' : Math.max(0, userQuota.quota.max - userQuota.quota.used),
            resetAtIso: getNextUtcResetIso(),
          },
        };
      } else {
        const guestConsume = guestQuotaStore.consume(getGuestQuotaKey(req));
        if (!guestConsume.allowed) {
          res.status(403).json({
            success: false,
            error: 'DAILY_QUOTA_REACHED',
            message: 'Has alcanzado el límite de intentos gratuitos de hoy. Se reinicia a las 00:00 UTC.',
            quota: guestConsume.quota,
          });
          return;
        }
        quotaResult = { allowed: true, quota: { ...guestConsume.quota } };
      }
    }

    const tokenData = await mintEphemeralToken(requestedModel);

    res.status(200).json({
      success: true,
      data: tokenData,
      quota: quotaResult?.quota,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown server error';
    console.error('[Token Route Error]:', message);

    res.status(500).json({
      success: false,
      error: message,
    });
  }
}

router.get('/', optionalAuth, handleTokenRequest);
router.post('/', optionalAuth, handleTokenRequest);

export default router;
