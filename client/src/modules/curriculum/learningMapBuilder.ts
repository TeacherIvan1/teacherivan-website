import type { StudentPlan } from '../auth/types';
import { translateFocusSkill, translatePrimaryGoal } from '../i18n/goalLabels';
import type { CefrBand, WeeklyRoadmapMilestone } from './cefrTypes';

export interface LearningMapActivity {
  id: string;
  titleEn: string;
  titleEs: string;
  kind: 'sprint_day' | 'voice_lab' | 'custom_lesson' | 'live_class';
  actionView: 'path' | 'simulator' | 'lesson-generator' | 'schedule';
  dayIndex?: number;
  scenarioId?: string;
  lessonTopic?: string;
  cefrBand: CefrBand;
}

export interface LearningMapWeek extends WeeklyRoadmapMilestone {
  status: 'completed' | 'current' | 'upcoming';
  activities: LearningMapActivity[];
}

const BAND_ORDER: CefrBand[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

export function normalizeCefrBand(rawLevel?: string): CefrBand {
  const upper = (rawLevel || '').trim().toUpperCase();
  if (upper.startsWith('A1')) return 'A1';
  if (upper.startsWith('A2')) return 'A2';
  if (upper.startsWith('B2')) return 'B2';
  if (upper.startsWith('C1') || upper.includes('IELTS') || upper.startsWith('C2')) return 'C1';
  return 'B1';
}

function getScenarioForGoal(primaryGoal: string): string {
  const g = primaryGoal.toLowerCase();
  if (g.includes('interview')) return 'job-interview';
  if (g.includes('scholarship')) return 'scholarship-interview';
  if (g.includes('ielts')) return 'ielts-speaking';
  return 'casual-coffee';
}

export function buildClientLearningMap(params: {
  targetLevel?: string;
  primaryGoal?: string;
  focusSkill?: string;
  personalObjective?: string;
  plan?: StudentPlan;
  completedStages?: number[];
  completedWeeks?: number[];
  serverMap?: WeeklyRoadmapMilestone[];
}): LearningMapWeek[] {
  const {
    targetLevel = 'B1',
    primaryGoal = 'Tech & Job Interviews',
    focusSkill = 'Speaking Fluency & Pronunciation',
    personalObjective = 'Speak English with natural confidence',
    plan = 'free',
    completedStages = [],
    completedWeeks = [],
    serverMap,
  } = params;

  const targetBand = normalizeCefrBand(targetLevel);
  const idx = BAND_ORDER.indexOf(targetBand);
  const startBand: CefrBand = idx > 0 ? BAND_ORDER[idx - 1] : 'A1';
  const scenarioId = getScenarioForGoal(primaryGoal);

  const goalEn = translatePrimaryGoal(primaryGoal, 'en');
  const goalEs = translatePrimaryGoal(primaryGoal, 'es');
  const skillEn = translateFocusSkill(focusSkill, 'en');
  const skillEs = translateFocusSkill(focusSkill, 'es');

  const hasLiveClasses = plan === 'pro' || plan === 'executive';
  const paceEn =
    plan === 'executive'
      ? '5x 1-on-1 classes/wk + 15m/day Voice Lab'
      : plan === 'pro'
      ? '3x 1-on-1 classes/wk + 15m/day Voice Lab'
      : '15m/day Voice Lab + custom worksheets';
  const paceEs =
    plan === 'executive'
      ? '5 clases 1-a-1/sem + 15m/día Lab de Voz'
      : plan === 'pro'
      ? '3 clases 1-a-1/sem + 15m/día Lab de Voz'
      : '15m/día Lab de Voz + fichas imprimibles';

  const baseWeeks: WeeklyRoadmapMilestone[] =
    serverMap && serverMap.length === 4
      ? serverMap
      : [
          {
            week: 1,
            cefrStart: startBand,
            cefrEnd: targetBand,
            cefrCode: `${startBand}.2 → ${targetBand}.1`,
            titleEn: `Week 1: Core Reflexes & ${goalEn}`,
            titleEs: `Semana 1: Desbloqueo Oral y ${goalEs}`,
            canDoEn: `Build automatic response patterns around "${personalObjective}" without mental translation.`,
            canDoEs: `Construye reflejos de respuesta automática enfocados en "${personalObjective}" sin traducir en tu mente.`,
            focusAreasEn: [skillEn, 'Core sentence stems', 'Real-time self-correction'],
            focusAreasEs: [skillEs, 'Estructuras clave de respuesta', 'Corrección natural al instante'],
            estimatedPaceEn: paceEn,
            estimatedPaceEs: paceEs,
          },
          {
            week: 2,
            cefrStart: targetBand,
            cefrEnd: targetBand,
            cefrCode: `${targetBand}.1`,
            titleEn: `Week 2: ${targetBand} Grammar & Collocations`,
            titleEs: `Semana 2: Gramática ${targetBand} y Colocaciones`,
            canDoEn: `Connect ideas using CEFR ${targetBand} discourse markers and high-frequency collocations.`,
            canDoEs: `Conecta tus ideas usando marcadores discursivos MCER ${targetBand} y colocaciones naturales.`,
            focusAreasEn: ['Target syntax framing', 'Preposition accuracy', 'Listening comprehension'],
            focusAreasEs: ['Sintaxis aplicada', 'Precisión en preposiciones', 'Comprensión auditiva'],
            estimatedPaceEn: paceEn,
            estimatedPaceEs: paceEs,
          },
          {
            week: 3,
            cefrStart: targetBand,
            cefrEnd: targetBand,
            cefrCode: `${targetBand}.2`,
            titleEn: `Week 3: Scenario Immersion & Fluency`,
            titleEs: `Semana 3: Inmersión en Tu Objetivo`,
            canDoEn: `Handle unexpected follow-up questions in "${goalEn}" with >75% active speaking flow.`,
            canDoEs: `Responde preguntas imprevistas en "${goalEs}" manteniendo fluidez y ritmo constante.`,
            focusAreasEn: [goalEn, 'Spontaneous argumentation', 'Executive / academic tone'],
            focusAreasEs: [goalEs, 'Argumentación espontánea', 'Registro profesional o académico'],
            estimatedPaceEn: paceEn,
            estimatedPaceEs: paceEs,
          },
          {
            week: 4,
            cefrStart: targetBand,
            cefrEnd: targetBand,
            cefrCode: `${targetBand} Milestone`,
            titleEn: `Week 4: ${targetBand} Certification & Live Review`,
            titleEs: `Semana 4: Consolidación y Validación ${targetBand}`,
            canDoEn: `Demonstrate consistent CEFR ${targetBand} readiness aligned to "${personalObjective}".`,
            canDoEs: `Demuestra dominio consistente del nivel MCER ${targetBand} alineado a "${personalObjective}".`,
            focusAreasEn: ['Full spoken mock', 'CEFR scorecard check', 'Next-level roadmap'],
            focusAreasEs: ['Simulacro oral completo', 'Calibración MCER', 'Proyección al siguiente nivel'],
            estimatedPaceEn: paceEn,
            estimatedPaceEs: paceEs,
          },
        ];

  // Determine current active week dynamically from completedWeeks or sprint stage count
  const highestCompletedWeek =
    completedWeeks.length > 0
      ? Math.max(...completedWeeks)
      : completedStages.length === 5
      ? 1
      : 0;
  const activeWeekNum = Math.min(4, highestCompletedWeek + 1);

  return baseWeeks.map((wk) => {
    const isCompleted = completedWeeks.includes(wk.week) || (wk.week === 1 && completedStages.length === 5);
    const status: LearningMapWeek['status'] = isCompleted
      ? 'completed'
      : wk.week === activeWeekNum
      ? 'current'
      : 'upcoming';

    const activities: LearningMapActivity[] = [
      {
        id: `wk-${wk.week}-sprint`,
        titleEn: wk.week === 1 ? 'Daily Sprint Micro-Habits (D1–D5)' : `Week ${wk.week} Collocation & Grammar Drill`,
        titleEs: wk.week === 1 ? 'Micro-Hábitos del Sprint (D1–D5)' : `Práctica de Colocaciones Semana ${wk.week}`,
        kind: 'sprint_day',
        actionView: 'path',
        dayIndex: Math.min(4, wk.week - 1),
        cefrBand: wk.cefrEnd,
      },
      {
        id: `wk-${wk.week}-voice`,
        titleEn: `24/7 Voice Lab Roleplay (${goalEn})`,
        titleEs: `Simulación en Lab de Voz (${goalEs})`,
        kind: 'voice_lab',
        actionView: 'simulator',
        scenarioId,
        cefrBand: wk.cefrEnd,
      },
      {
        id: `wk-${wk.week}-lesson`,
        titleEn: `Generate ${wk.cefrCode} Printable Worksheet`,
        titleEs: `Generar Lección y Ficha ${wk.cefrCode}`,
        kind: 'custom_lesson',
        actionView: 'lesson-generator',
        lessonTopic: `${goalEn} — ${wk.titleEn.replace(/^Week \d:\s*/i, '')}`,
        cefrBand: wk.cefrEnd,
      },
    ];

    if (hasLiveClasses) {
      activities.push({
        id: `wk-${wk.week}-live`,
        titleEn: 'Book 1-on-1 Live Feedback Session',
        titleEs: 'Agendar Clase 1-a-1 en Vivo',
        kind: 'live_class',
        actionView: 'schedule',
        cefrBand: wk.cefrEnd,
      });
    }

    return {
      ...wk,
      status,
      activities,
    };
  });
}
