/**
 * Centralized Gemini Live voice configuration (backend source of truth).
 * Sole conversational and lesson voice provider: Google Gemini Developer API (AI Studio).
 */

export const ACTIVE_GEMINI_LIVE_MODEL = 'gemini-live-1';
export const GEMINI_LIVE_PROVIDER = 'gemini-live' as const;

export const GEMINI_LIVE_VOICES = {
  'teacher-ivan': 'Achird',
  emma: 'Sulafat',
} as const;

export type GeminiLiveProvider = typeof GEMINI_LIVE_PROVIDER;
export type GeminiLiveVoices = typeof GEMINI_LIVE_VOICES;

let warnedDeprecatedModel = false;

/**
 * Returns the single active Gemini Live model ID.
 * Deprecated gemini-2.5* overrides are ignored so stale environment variables
 * cannot silently downgrade the live voice tutor.
 */
export function getGeminiLiveModel(): string {
  const raw = process.env.GEMINI_LIVE_MODEL?.trim();
  if (!raw) {
    return ACTIVE_GEMINI_LIVE_MODEL;
  }

  const normalized = raw.replace(/^models\//, '');
  if (!normalized.startsWith('gemini-live-')) {
    if (!warnedDeprecatedModel) {
      warnedDeprecatedModel = true;
      console.warn(
        `[GeminiLiveConfig] Ignoring unsupported GEMINI_LIVE_MODEL="${normalized}". Using "${ACTIVE_GEMINI_LIVE_MODEL}".`
      );
    }
    return ACTIVE_GEMINI_LIVE_MODEL;
  }

  return normalized;
}

/**
 * Resets the deprecation warning flag (intended for unit tests).
 */
export function resetGeminiLiveConfigWarning(): void {
  warnedDeprecatedModel = false;
}
