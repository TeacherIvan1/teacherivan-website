import { Router, Response } from 'express';
import { mintEphemeralToken } from '../services/geminiAuth.js';
import { userStore } from '../services/userStore.js';
import { AuthenticatedRequest, optionalAuth } from '../middleware/auth.js';

const router = Router();

/**
 * Handles minting a short-lived ephemeral token for client-side Live API connections.
 * Supports both GET and POST requests. Enforces daily simulator quotas by plan.
 */
async function handleTokenRequest(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const requestedModel = (req.body?.model || req.query?.model) as string | undefined;
    const purpose = ((req.body?.purpose || req.query?.purpose || 'conversation') as string).trim();
    const userIdOrEmail = req.user?.id;

    let quotaResult: { allowed: boolean; reason?: string; quota: { used: number; max: number; plan: string } } | undefined;

    // Interactive map lesson/guidebook voice prompts ('lesson_voice') mint a voice token without consuming daily Live Voice Lab conversation quota
    if (userIdOrEmail && purpose !== 'lesson_voice') {
      quotaResult = userStore.checkAndIncrementDailyQuota(userIdOrEmail);
      if (!quotaResult.allowed) {
        res.status(403).json({
          success: false,
          error: 'DAILY_QUOTA_REACHED',
          message: quotaResult.reason || 'Has alcanzado tu límite diario de sesiones del simulador de voz.',
          quota: quotaResult.quota,
        });
        return;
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
