import { getApiUrl } from '../../config/api';
import { aiFetch } from './aiFetch';
import { authFetch } from './authHeaders';
import type { QuotaStatus } from './quotaDisplay';

export interface EphemeralTokenPayload {
  token: string;
  expireTime: string;
  newSessionExpireTime: string;
  model: string;
  mintedAt: string;
  resume?: string;
}

export interface TokenResponse {
  success: boolean;
  data?: EphemeralTokenPayload;
  error?: string;
  message?: string;
}

/**
 * Service to request a short-lived single-use ephemeral token from the Express backend.
 * The backend signs and provisions the token using its server-side GEMINI_API_KEY.
 */
export async function requestEphemeralToken(
  model?: string,
  purpose: 'conversation' | 'lesson_voice' = 'conversation',
  resume?: string
): Promise<EphemeralTokenPayload> {
  if (purpose === 'conversation') {
    const bridge = await aiFetch('/api/voice/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout?.(20000),
      body: JSON.stringify({ resume }),
    });
    if (![204, 404].includes(bridge.status)) {
      const data = await bridge.json().catch(() => null);
      if (!bridge.ok || typeof data?.token !== 'string') {
        const error = new Error('Voice session unavailable');
        error.name = data?.code || 'VOICE_UNAVAILABLE';
        throw error;
      }
      return {
        token: `bridge:${data.token}`, model: 'deepgram', resume: data.resume,
        mintedAt: new Date().toISOString(), expireTime: data.expires, newSessionExpireTime: data.expires,
      };
    }
    if (resume) throw new Error('Voice session expired');
  }
  const url = getApiUrl('/api/token');

  const response = await aiFetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout?.(20000),
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      purpose,
    }),
  });

  const json: TokenResponse = await response.json();

  if (!response.ok || !json.success || !json.data) {
    const errorMsg = json.message || json.error || `Failed to fetch token (HTTP ${response.status})`;
    const error = new Error(errorMsg);
    error.name = json.error === 'DAILY_QUOTA_REACHED' ? json.error : 'TokenRequestError';
    throw error;
  }

  return json.data;
}

export async function fetchSessionQuota(): Promise<QuotaStatus> {
  try {
    const response = await authFetch(getApiUrl('/api/token/quota'), {
      method: 'GET',
      credentials: 'include',
    });
    if (!response.ok) {
      return { status: 'error' };
    }
    const json = await response.json();
    const q = json?.quota;
    if (!json?.success || !q) {
      return { status: 'error' };
    }
    return {
      status: 'ready',
      scope: q.scope === 'unlimited' || q.scope === 'free' || q.scope === 'guest' ? q.scope : 'guest',
      used: typeof q.used === 'number' ? q.used : undefined,
      max: typeof q.max === 'number' ? q.max : undefined,
      remaining:
        q.remaining === 'unlimited' || typeof q.remaining === 'number' ? q.remaining : undefined,
      resetAtIso: typeof q.resetAtIso === 'string' ? q.resetAtIso : undefined,
    };
  } catch {
    return { status: 'error' };
  }
}

/**
 * Health check to verify if the server is reachable and if the master API key is present.
 */
export async function checkServerHealth(): Promise<{ status: string; apiKeyConfigured: boolean; defaultModel: string }> {
  const url = getApiUrl('/api/health');
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Server health check failed: ${response.statusText}`);
  }
  return response.json();
}
