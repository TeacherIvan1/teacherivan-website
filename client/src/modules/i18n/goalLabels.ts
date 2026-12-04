import type { Language } from './types';

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1 / IELTS'] as const;

export const PRIMARY_GOALS = [
  'Tech & Job Interviews',
  'University Scholarship',
  'IELTS Exam Prep',
  'Business & Executive English',
  'Daily Conversational Fluency',
] as const;

export const FOCUS_SKILLS = [
  'Speaking Fluency & Pronunciation',
  'Grammar & Syntax Accuracy',
  'Professional Vocabulary & Collocations',
  'Listening Comprehension',
] as const;

const PRIMARY_GOAL_ES_MAP: Record<string, string> = {
  'Tech & Job Interviews': 'Entrevistas técnicas y laborales',
  'University Scholarship': 'Becas universitarias internacionales',
  'IELTS Exam Prep': 'Preparación para el examen IELTS',
  'Business & Executive English': 'Inglés de negocios y ejecutivo',
  'Daily Conversational Fluency': 'Fluidez conversacional diaria',
};

const FOCUS_SKILL_ES_MAP: Record<string, string> = {
  'Speaking Fluency & Pronunciation': 'Fluidez oral y pronunciación',
  'Grammar & Syntax Accuracy': 'Precisión gramatical y sintaxis',
  'Professional Vocabulary & Collocations': 'Vocabulario profesional y colocaciones',
  'Listening Comprehension': 'Comprensión auditiva',
};

const COUNTRY_LABELS: Record<string, { en: string; es: string }> = {
  Bolivia: { en: 'Bolivia (BO)', es: 'Bolivia (BO)' },
  Mexico: { en: 'Mexico (MX)', es: 'México (MX)' },
  Colombia: { en: 'Colombia (CO)', es: 'Colombia (CO)' },
  Peru: { en: 'Peru (PE)', es: 'Perú (PE)' },
  Argentina: { en: 'Argentina (AR)', es: 'Argentina (AR)' },
  Chile: { en: 'Chile (CL)', es: 'Chile (CL)' },
  Spain: { en: 'Spain (ES)', es: 'España (ES)' },
  USA: { en: 'United States (US)', es: 'Estados Unidos (US)' },
  Other: { en: 'Other (Global)', es: 'Otro país (Global)' },
};

export function translatePrimaryGoal(goal: string | undefined, lang: Language): string {
  if (!goal) {
    return lang === 'es' ? 'Fluidez conversacional diaria' : 'Daily Conversational Fluency';
  }
  if (lang !== 'es') return goal;
  return PRIMARY_GOAL_ES_MAP[goal] || goal;
}

export function translateFocusSkill(skill: string | undefined, lang: Language): string {
  if (!skill) {
    return lang === 'es' ? 'Fluidez oral y pronunciación' : 'Speaking Fluency & Pronunciation';
  }
  if (lang !== 'es') return skill;
  return FOCUS_SKILL_ES_MAP[skill] || skill;
}

export function translateCountry(country: string | undefined, lang: Language): string {
  if (!country) return 'Bolivia';
  const entry = COUNTRY_LABELS[country];
  if (!entry) return country;
  return lang === 'es' ? entry.es : entry.en;
}
