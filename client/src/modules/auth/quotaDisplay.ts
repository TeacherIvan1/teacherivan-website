export type LanguageCode = 'es' | 'en';

export interface QuotaStatus {
  status: 'loading' | 'ready' | 'error';
  scope?: 'guest' | 'free' | 'unlimited';
  used?: number;
  max?: number;
  remaining?: number | 'unlimited';
  resetAtIso?: string;
}

/**
 * Formats the remaining attempts badge accurately in Spanish or English.
 * Never returns an invented count while loading or on error.
 */
export function formatQuotaBadgeLabel(quota: QuotaStatus, lang: LanguageCode): string {
  const isEs = lang === 'es';
  if (quota.status === 'loading') {
    return isEs ? 'Comprobando intentos...' : 'Checking attempts...';
  }
  if (quota.status === 'error') {
    return isEs ? 'Intentos no disponibles' : 'Attempts unavailable';
  }
  if (quota.scope === 'unlimited' || quota.remaining === 'unlimited') {
    return isEs ? 'Sesiones diarias: ilimitadas' : 'Daily sessions: unlimited';
  }

  const remaining = typeof quota.remaining === 'number' ? Math.max(0, quota.remaining) : 0;
  if (remaining === 0) {
    return isEs ? 'Sin intentos gratis hoy' : 'No free attempts left today';
  }
  if (remaining === 1) {
    return isEs ? '1 intento gratis hoy' : '1 free attempt left today';
  }
  return isEs ? `${remaining} intentos gratis hoy` : `${remaining} free attempts left today`;
}

/**
 * Formats a concise reset note when daily free/guest attempts are exhausted.
 */
export function formatQuotaResetNote(quota: QuotaStatus, lang: LanguageCode): string {
  const isEs = lang === 'es';
  if (quota.status !== 'ready' || quota.remaining !== 0) {
    return '';
  }
  return isEs
    ? 'Se reinicia a las 00:00 UTC.'
    : 'Resets at 00:00 UTC.';
}
