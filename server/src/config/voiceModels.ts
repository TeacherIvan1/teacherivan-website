/**
 * Centralized Deepgram Aura-2 voice configuration by tutor persona and spoken language.
 * Resolves voices strictly from the selected persona ('teacher-ivan' | 'emma')
 * and the language of the content being spoken ('en' | 'es').
 */

export type TutorPersonaId = 'teacher-ivan' | 'emma';
export type SpokenContentLanguage = 'en' | 'es';

export interface PersonaAura2VoiceMap {
  readonly en: string;
  readonly enAlternative: string;
  readonly es: string;
}

export const DEEPGRAM_AURA2_VOICES: Record<TutorPersonaId, PersonaAura2VoiceMap> = {
  'teacher-ivan': {
    en: 'aura-2-aries-en',
    enAlternative: 'aura-2-arcas-en',
    es: 'aura-2-sirio-es',
  },
  emma: {
    en: 'aura-2-vesta-en',
    enAlternative: 'aura-2-helena-en',
    es: 'aura-2-estrella-es',
  },
} as const;

export interface ResolvedDeepgramTtsModels {
  persona: TutorPersonaId;
  language: SpokenContentLanguage;
  primary: string;
  fallback: string;
  models: string[];
}

export function normalizeTutorPersona(persona?: string | null): TutorPersonaId {
  const normalized = (persona ?? '').trim().toLowerCase();
  if (normalized === 'emma') {
    return 'emma';
  }
  return 'teacher-ivan';
}

export function normalizeSpokenLanguage(language?: string | null): SpokenContentLanguage {
  const normalized = (language ?? '').trim().toLowerCase();
  if (normalized === 'es' || normalized.startsWith('es-') || normalized === 'spanish') {
    return 'es';
  }
  return 'en';
}

function readEnvModel(name: string): string | null {
  const raw = process.env[name]?.trim();
  return raw ? raw : null;
}

export function resolveDeepgramTtsModels(options: {
  persona?: string | null;
  language?: string | null;
  useAuditionAlternative?: boolean;
}): ResolvedDeepgramTtsModels {
  const persona = normalizeTutorPersona(options.persona);
  const language = normalizeSpokenLanguage(options.language);
  const config = DEEPGRAM_AURA2_VOICES[persona];

  if (language === 'es') {
    const envOverride =
      persona === 'emma'
        ? readEnvModel('DEEPGRAM_TTS_MODEL_EMMA_ES')
        : readEnvModel('DEEPGRAM_TTS_MODEL_IVAN_ES');
    const primary = envOverride ?? config.es;
    const fallback = config.es;
    const models = Array.from(new Set([primary, fallback]));
    return { persona, language, primary, fallback, models };
  }

  const envOverride =
    persona === 'emma'
      ? readEnvModel('DEEPGRAM_TTS_MODEL_EMMA')
      : readEnvModel('DEEPGRAM_TTS_MODEL_IVAN');

  const primary = options.useAuditionAlternative
    ? config.enAlternative
    : (envOverride ?? config.en);
  const fallback = options.useAuditionAlternative ? config.en : config.enAlternative;
  const models = Array.from(new Set([primary, fallback, config.en]));

  return { persona, language, primary, fallback, models };
}
