import type { CefrBand } from './cefrTypes';
import type { LearnerLevel } from '../teaching/types';

export type StudyGoalKey =
  | 'daily-fluency'
  | 'job-interviews'
  | 'university-scholarship'
  | 'ielts-prep'
  | 'business-executive';

export type WeekdayKey =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday';

export interface WeekdayScheduleMeta {
  unitNumber: 1 | 2 | 3 | 4 | 5;
  slug: 'mon' | 'tue' | 'wed' | 'thu' | 'fri';
  dayOfWeek: WeekdayKey;
  dayLabelEn: string;
  dayLabelEs: string;
  shortDayEn: string;
  shortDayEs: string;
}

export const WEEKDAY_SCHEDULE: WeekdayScheduleMeta[] = [
  {
    unitNumber: 1,
    slug: 'mon',
    dayOfWeek: 'Monday',
    dayLabelEn: 'Monday',
    dayLabelEs: 'Lunes',
    shortDayEn: 'Mon',
    shortDayEs: 'Lun',
  },
  {
    unitNumber: 2,
    slug: 'tue',
    dayOfWeek: 'Tuesday',
    dayLabelEn: 'Tuesday',
    dayLabelEs: 'Martes',
    shortDayEn: 'Tue',
    shortDayEs: 'Mar',
  },
  {
    unitNumber: 3,
    slug: 'wed',
    dayOfWeek: 'Wednesday',
    dayLabelEn: 'Wednesday',
    dayLabelEs: 'Miércoles',
    shortDayEn: 'Wed',
    shortDayEs: 'Mié',
  },
  {
    unitNumber: 4,
    slug: 'thu',
    dayOfWeek: 'Thursday',
    dayLabelEn: 'Thursday',
    dayLabelEs: 'Jueves',
    shortDayEn: 'Thu',
    shortDayEs: 'Jue',
  },
  {
    unitNumber: 5,
    slug: 'fri',
    dayOfWeek: 'Friday',
    dayLabelEn: 'Friday',
    dayLabelEs: 'Viernes',
    shortDayEn: 'Fri',
    shortDayEs: 'Vie',
  },
];

export type NodePedagogicalRole =
  | 'foundation'
  | 'collocations'
  | 'applied'
  | 'production'
  | 'simulation';

export type PathExerciseType =
  | 'multiple_choice'
  | 'word_bank'
  | 'matching_pairs'
  | 'speaking_recast';

export interface GoalTrackMeta {
  key: StudyGoalKey;
  primaryGoalLabel: string;
  shortLabelEn: string;
  shortLabelEs: string;
  titleEn: string;
  titleEs: string;
  taglineEn: string;
  taglineEs: string;
  voiceScenarioId: string;
}

export const GOAL_TRACKS: GoalTrackMeta[] = [
  {
    key: 'daily-fluency',
    primaryGoalLabel: 'Daily Conversational Fluency',
    shortLabelEn: 'Daily Fluency',
    shortLabelEs: 'Fluidez Diaria',
    titleEn: 'Daily Conversational Fluency Path',
    titleEs: 'Ruta de Fluidez Conversacional Diaria',
    taglineEn: 'Respond naturally in everyday conversations, social plans, storytelling, and nuance.',
    taglineEs: 'Responde con naturalidad en charlas cotidianas, planes sociales, historias y matices.',
    voiceScenarioId: 'casual-coffee',
  },
  {
    key: 'job-interviews',
    primaryGoalLabel: 'Tech & Job Interviews',
    shortLabelEn: 'Job & Tech Interviews',
    shortLabelEs: 'Entrevistas Laborales',
    titleEn: 'Job & Tech Interviews Path',
    titleEs: 'Ruta de Entrevistas Técnicas y Laborales',
    taglineEn: 'Present experience, debug trade-offs, quantify impact with STAR, and negotiate offers.',
    taglineEs: 'Presenta tu experiencia, explica trade-offs, cuantifica logros STAR y negocia ofertas.',
    voiceScenarioId: 'job-interview',
  },
  {
    key: 'university-scholarship',
    primaryGoalLabel: 'University Scholarship',
    shortLabelEn: 'Scholarships & Study',
    shortLabelEs: 'Becas Universitarias',
    titleEn: 'University Scholarship & Academic Path',
    titleEs: 'Ruta de Becas Universitarias y Académica',
    taglineEn: 'Articulate motivation, research impact, seminar arguments, and admissions interviews.',
    taglineEs: 'Explica tu motivación, impacto investigador, debates de seminario y entrevistas.',
    voiceScenarioId: 'scholarship-interview',
  },
  {
    key: 'ielts-prep',
    primaryGoalLabel: 'IELTS Exam Prep',
    shortLabelEn: 'IELTS Readiness',
    shortLabelEs: 'Preparación IELTS',
    titleEn: 'IELTS Speaking & Academic Readiness Path',
    titleEs: 'Ruta de Preparación IELTS y Exámenes',
    taglineEn: 'Master Part 1 fluency, Part 2 structured turns, Part 3 speculation, and Band 7.5+ lexis.',
    taglineEs: 'Domina Part 1, narración estructurada en Part 2, análisis en Part 3 y léxico Band 7.5+.',
    voiceScenarioId: 'ielts-speaking',
  },
  {
    key: 'business-executive',
    primaryGoalLabel: 'Business & Executive English',
    shortLabelEn: 'Business & Executive',
    shortLabelEs: 'Inglés Ejecutivo',
    titleEn: 'Business & Executive Communication Path',
    titleEs: 'Ruta de Comunicación Ejecutiva y Negocios',
    taglineEn: 'Run global standups, handle escalations diplomatically, and align stakeholders cleanly.',
    taglineEs: 'Lidera reuniones globales, maneja escalaciones con tacto y alinea a directivos.',
    voiceScenarioId: 'job-interview',
  },
];

export function normalizeCefrBand(rawLevel?: string): CefrBand {
  const upper = (rawLevel || '').trim().toUpperCase();
  if (upper.startsWith('A1')) return 'A1';
  if (upper.startsWith('A2')) return 'A2';
  if (upper.startsWith('B2')) return 'B2';
  if (upper.startsWith('C1') || upper.includes('IELTS') || upper.startsWith('C2')) return 'C1';
  return 'B1';
}

export function cefrBandToLearnerLevel(band: CefrBand): LearnerLevel {
  if (band === 'A1' || band === 'A2') return 'beginner';
  if (band === 'C1') return 'advanced';
  return 'intermediate';
}

export function resolveGoalKey(primaryGoal?: string): StudyGoalKey {
  const g = (primaryGoal || '').toLowerCase().trim();
  if (g === 'daily-fluency' || g.includes('daily') || g.includes('conversational') || g.includes('cotidian')) {
    return 'daily-fluency';
  }
  if (g === 'job-interviews' || g.includes('interview') || g.includes('tech') || g.includes('career') || g.includes('entrevista')) {
    return 'job-interviews';
  }
  if (g === 'university-scholarship' || g.includes('scholarship') || g.includes('university') || g.includes('beca') || g.includes('academic')) {
    return 'university-scholarship';
  }
  if (g === 'ielts-prep' || g.includes('ielts') || g.includes('exam') || g.includes('examen')) {
    return 'ielts-prep';
  }
  if (g === 'business-executive' || g.includes('business') || g.includes('executive') || g.includes('negocio') || g.includes('ejecutivo')) {
    return 'business-executive';
  }
  return 'daily-fluency';
}

export function getGoalTrackMeta(goalKeyOrLabel?: string): GoalTrackMeta {
  const key = resolveGoalKey(goalKeyOrLabel);
  return GOAL_TRACKS.find((t) => t.key === key) || GOAL_TRACKS[0];
}

export interface LessonDialogueTurn {
  speaker: 'tutor' | 'learner';
  textEn: string;
}

export interface PathExercise {
  id: string;
  type: PathExerciseType;
  promptEn: string;
  promptEs: string;
  audioText?: string;
  options?: string[];
  correctAnswer?: string;
  optionsEs?: string[];
  correctAnswerEs?: string;
  wordBank?: string[];
  correctWords?: string[];
  pairs?: Array<{ left: string; right: string }>;
  speakingTargetPhrases?: string[];
  voiceScenarioPreset?: string;
  explanationEn: string;
  explanationEs: string;
}

export interface UnitGuidebook {
  keyPhrases: Array<{
    phrase: string;
    phonetic: string;
    meaningEs: string;
    meaningEn: string;
  }>;
  grammarTips: Array<{
    titleEn: string;
    titleEs: string;
    bodyEn: string;
    bodyEs: string;
    wrongExample?: string;
    naturalExample?: string;
  }>;
}

export interface PathLessonNode {
  id: string;
  goalKey: StudyGoalKey;
  sectionId: string;
  sectionNumber: number;
  weekNumber: number;
  unitId: string;
  unitNumber: number;
  dayOfWeek: WeekdayKey;
  dayLabelEn: string;
  dayLabelEs: string;
  lessonNumber: number;
  pedagogicalRole: NodePedagogicalRole;
  kind: 'lesson' | 'review';
  cefrBand: CefrBand;
  titleEn: string;
  titleEs: string;
  subtitleEn: string;
  subtitleEs: string;
  xpReward: number;
  durationMin: number;
  focusSkill: string;
  voiceScenarioPreset: string;
  targetVocabulary: string[];
  targetGrammar: string[];
  situationEn?: string;
  situationEs?: string;
  oralObjectiveEn?: string;
  oralObjectiveEs?: string;
  miniDialogue?: LessonDialogueTurn[];
  exercises: PathExercise[];
  source: 'path';
}

export interface PathUnit {
  id: string;
  sectionId: string;
  weekNumber: number;
  unitNumber: number;
  dayOfWeek: WeekdayKey;
  dayLabelEn: string;
  dayLabelEs: string;
  shortDayEn: string;
  shortDayEs: string;
  cefrCode: string;
  cefrBand: CefrBand;
  titleEn: string;
  titleEs: string;
  canDoEn: string;
  canDoEs: string;
  situationEn?: string;
  situationEs?: string;
  oralObjectiveEn?: string;
  oralObjectiveEs?: string;
  miniDialogue?: LessonDialogueTurn[];
  character: 'teacher-ivan' | 'emma';
  guidebook: UnitGuidebook;
  nodes: PathLessonNode[];
}

export interface PathSection {
  id: string;
  goalKey: StudyGoalKey;
  sectionNumber: number;
  weekNumber: number;
  cefrBand: CefrBand;
  titleEn: string;
  titleEs: string;
  descriptionEn: string;
  descriptionEs: string;
  milestoneEn: string;
  milestoneEs: string;
  units: PathUnit[];
}

export interface GoalUnitSpec {
  goalKey: StudyGoalKey;
  sectionNumber: 1 | 2 | 3 | 4 | 5;
  cefrBand: CefrBand;
  cefrCode: string;
  sectionTitleEn: string;
  sectionTitleEs: string;
  sectionDescEn: string;
  sectionDescEs: string;
  unitTitleEn: string;
  unitTitleEs: string;
  canDoEn: string;
  canDoEs: string;
  focusSkillEn: string;
  voiceScenarioPreset: string;
  character: 'teacher-ivan' | 'emma';
  targetVocabulary: string[];
  targetGrammar: string[];
  guidebook: UnitGuidebook;
  nodes: {
    foundation: {
      titleEn: string;
      titleEs: string;
      subtitleEn: string;
      subtitleEs: string;
      exercises: [
        Omit<PathExercise, 'id'>,
        Omit<PathExercise, 'id'>,
        Omit<PathExercise, 'id'>
      ];
    };
    collocations: {
      titleEn: string;
      titleEs: string;
      subtitleEn: string;
      subtitleEs: string;
      exercises: [
        Omit<PathExercise, 'id'>,
        Omit<PathExercise, 'id'>,
        Omit<PathExercise, 'id'>
      ];
    };
    production: {
      titleEn: string;
      titleEs: string;
      subtitleEn: string;
      subtitleEs: string;
      exercises: [
        Omit<PathExercise, 'id'>,
        Omit<PathExercise, 'id'>,
        Omit<PathExercise, 'id'>
      ];
    };
    simulation: {
      titleEn: string;
      titleEs: string;
      subtitleEn: string;
      subtitleEs: string;
      exercises: [
        Omit<PathExercise, 'id'>,
        Omit<PathExercise, 'id'>,
        Omit<PathExercise, 'id'>
      ];
    };
  };
}

export function compileGoalSections(specs: GoalUnitSpec[]): PathSection[] {
  return specs.map((spec) => {
    const sectionId = `sec-${spec.sectionNumber}`;
    const unitId = `${sectionId}-u-1`;

    const roleOrder: Array<{
      role: keyof GoalUnitSpec['nodes'];
      lessonNumber: number;
      kind: 'lesson' | 'review';
      xpReward: number;
      durationMin: number;
    }> = [
      { role: 'foundation', lessonNumber: 1, kind: 'lesson', xpReward: 25, durationMin: 5 },
      { role: 'collocations', lessonNumber: 2, kind: 'lesson', xpReward: 30, durationMin: 6 },
      { role: 'production', lessonNumber: 3, kind: 'lesson', xpReward: 35, durationMin: 6 },
      { role: 'simulation', lessonNumber: 4, kind: 'review', xpReward: 50, durationMin: 8 },
    ];

    const nodes: PathLessonNode[] = roleOrder.map((meta) => {
      const nodeSpec = spec.nodes[meta.role];
      const nodeId = `${spec.goalKey}-${unitId}-n-${meta.lessonNumber}-${meta.role}`;
      return {
        id: nodeId,
        goalKey: spec.goalKey,
        sectionId,
        sectionNumber: spec.sectionNumber,
        weekNumber: spec.sectionNumber,
        unitId,
        unitNumber: 1,
        dayOfWeek: 'Monday',
        dayLabelEn: 'Monday',
        dayLabelEs: 'Lunes',
        lessonNumber: meta.lessonNumber,
        pedagogicalRole: meta.role,
        kind: meta.kind,
        cefrBand: spec.cefrBand,
        titleEn: nodeSpec.titleEn,
        titleEs: nodeSpec.titleEs,
        subtitleEn: nodeSpec.subtitleEn,
        subtitleEs: nodeSpec.subtitleEs,
        xpReward: meta.xpReward,
        durationMin: meta.durationMin,
        focusSkill: spec.focusSkillEn,
        voiceScenarioPreset: spec.voiceScenarioPreset,
        targetVocabulary: spec.targetVocabulary,
        targetGrammar: spec.targetGrammar,
        source: 'path',
        exercises: nodeSpec.exercises.map((ex, idx) => ({
          ...ex,
          id: `${nodeId}-ex-${idx + 1}`,
          voiceScenarioPreset: ex.voiceScenarioPreset || spec.voiceScenarioPreset,
        })),
      };
    });

    const unit: PathUnit = {
      id: unitId,
      sectionId,
      weekNumber: spec.sectionNumber,
      unitNumber: 1,
      dayOfWeek: 'Monday',
      dayLabelEn: 'Monday',
      dayLabelEs: 'Lunes',
      shortDayEn: 'Mon',
      shortDayEs: 'Lun',
      cefrCode: spec.cefrCode,
      cefrBand: spec.cefrBand,
      titleEn: spec.unitTitleEn,
      titleEs: spec.unitTitleEs,
      canDoEn: spec.canDoEn,
      canDoEs: spec.canDoEs,
      character: spec.character,
      guidebook: spec.guidebook,
      nodes,
    };

    return {
      id: sectionId,
      goalKey: spec.goalKey,
      sectionNumber: spec.sectionNumber,
      weekNumber: spec.sectionNumber,
      cefrBand: spec.cefrBand,
      titleEn: spec.sectionTitleEn,
      titleEs: spec.sectionTitleEs,
      descriptionEn: spec.sectionDescEn,
      descriptionEs: spec.sectionDescEs,
      milestoneEn: spec.canDoEn,
      milestoneEs: spec.canDoEs,
      units: [unit],
    };
  });
}
