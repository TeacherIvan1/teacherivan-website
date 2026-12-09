import { getApiUrl } from '../../config/api';
import { AI_CONSENT_VERSION, useAiConsent } from '../conversation/aiConsent';
import { useLanguageStore } from '../i18n/languageStore';
import { authFetch } from './authHeaders';

export async function aiFetch(input: string, init: RequestInit): Promise<Response> {
  const isEs = useLanguageStore.getState().lang === 'es';
  if (!useAiConsent.getState().accepted) {
    throw new Error(isEs ? 'Activa el permiso de IA para continuar.' : 'Enable AI access to continue.');
  }
  const headers = new Headers(init.headers);
  headers.set('X-AI-Consent', AI_CONSENT_VERSION);
  const response = await authFetch(input.startsWith('/') ? getApiUrl(input) : input, { ...init, headers });
  if (response.status === 403) {
    const data = await response.clone().json().catch(() => null);
    if (data?.code === 'MOBILE_AI_UNAVAILABLE') {
      const error = new Error(isEs
        ? 'Las funciones de IA no están disponibles para esta cuenta. Puedes seguir usando el mapa y la agenda.'
        : 'AI features are unavailable for this account. You can still use the map and schedule.');
      error.name = 'MOBILE_AI_UNAVAILABLE';
      throw error;
    }
  }
  return response;
}
