import type { LearningGoals, StudentPlan } from './userStore.js';

export type CefrBand = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';

export interface CefrDescriptor {
  band: CefrBand;
  labelEn: string;
  labelEs: string;
  canDoSpeakingEn: string;
  canDoSpeakingEs: string;
  canDoListeningEn: string;
  canDoListeningEs: string;
  canDoWritingEn: string;
  canDoWritingEs: string;
  coreGrammarFunctions: string[];
  assessmentCriteriaEn: string;
  assessmentCriteriaEs: string;
}

export interface WeeklyRoadmapMilestone {
  week: 1 | 2 | 3 | 4;
  cefrStart: CefrBand;
  cefrEnd: CefrBand;
  cefrCode: string;
  titleEn: string;
  titleEs: string;
  canDoEn: string;
  canDoEs: string;
  focusAreasEn: string[];
  focusAreasEs: string[];
  estimatedPaceEn: string;
  estimatedPaceEs: string;
}

export const CEFR_STANDARDS_MATRIX: Record<CefrBand, CefrDescriptor> = {
  A1: {
    band: 'A1',
    labelEn: 'Breakthrough / Foundation',
    labelEs: 'Inicial / Base comunicativa',
    canDoSpeakingEn: 'Can introduce yourself, ask and answer simple personal questions, and handle basic daily routines slowly and clearly.',
    canDoSpeakingEs: 'Puede presentarse, hacer y responder preguntas personales sencillas y manejar rutinas cotidianas básicas con claridad.',
    canDoListeningEn: 'Can recognize familiar words and high-frequency phrases concerning immediate daily needs.',
    canDoListeningEs: 'Puede reconocer palabras familiares y expresiones de alta frecuencia sobre necesidades cotidianas.',
    canDoWritingEn: 'Can write short simple messages, form profiles, and concise routine updates.',
    canDoWritingEs: 'Puede redactar mensajes cortos y sencillos, formularios y descripciones breves de su rutina.',
    coreGrammarFunctions: [
      'Present simple & frequency adverbs',
      'Basic connectors (and, but, because)',
      'Modal requests (Can I / Could you)',
      'Past simple of high-frequency verbs',
    ],
    assessmentCriteriaEn: 'Speak in complete simple clauses using 3+ target phrases without reverting to Spanish.',
    assessmentCriteriaEs: 'Expresarse en oraciones simples completas usando 3+ frases objetivo sin cambiar al español.',
  },
  A2: {
    band: 'A2',
    labelEn: 'Waystage / Elementary Fluency',
    labelEs: 'Básico funcional / Fluidez cotidiana',
    canDoSpeakingEn: 'Can communicate in routine social and workplace tasks requiring a simple, direct exchange of familiar information.',
    canDoSpeakingEs: 'Puede comunicarse en tareas habituales y laborales simples con intercambio directo de información familiar.',
    canDoListeningEn: 'Can understand the main point in short, clear messages, announcements, and everyday questions.',
    canDoListeningEs: 'Puede comprender la idea principal en mensajes breves, preguntas cotidianas y avisos claros.',
    canDoWritingEn: 'Can write short connected paragraphs about past experiences, plans, and simple requests.',
    canDoWritingEs: 'Puede escribir párrafos cortos conectados sobre experiencias pasadas, planes y solicitudes sencillas.',
    coreGrammarFunctions: [
      'Past simple vs. going to / will',
      'Comparative & superlative framing',
      'Prepositions of time & movement (at, on, in, to)',
      'Countable/uncountable quantifiers (many, much, enough)',
    ],
    assessmentCriteriaEn: 'Maintain a 4-turn exchange narrating past or planned events with accurate tense control.',
    assessmentCriteriaEs: 'Sostener un intercambio de 4 turnos narrando hechos pasados o planes con control verbal claro.',
  },
  B1: {
    band: 'B1',
    labelEn: 'Threshold / Independent Speaker',
    labelEs: 'Intermedio independiente',
    canDoSpeakingEn: 'Can enter unprepared into conversation on familiar topics, explain decisions, and narrate experiences with connected reasons.',
    canDoSpeakingEs: 'Puede conversar espontáneamente sobre temas cotidianos y laborales, explicar decisiones y relatar experiencias con razones claras.',
    canDoListeningEn: 'Can understand the main points of clear standard speech on work, university, and travel.',
    canDoListeningEs: 'Puede comprender las ideas centrales de conversaciones claras sobre trabajo, estudios y viajes.',
    canDoWritingEn: 'Can produce structured 80–120 word emails, summaries, and personal motivations on familiar topics.',
    canDoWritingEs: 'Puede redactar correos estructurados de 80–120 palabras, resúmenes y motivaciones personales coherentes.',
    coreGrammarFunctions: [
      'Present perfect vs. past simple contrast',
      'First & second conditionals for decisions',
      'Narrative & causal discourse markers (subsequently, however, therefore)',
      'Reported speech & polite modal requests',
    ],
    assessmentCriteriaEn: 'Deliver a structured 60–90s response using 3+ collocations and clean past/present transitions.',
    assessmentCriteriaEs: 'Entregar una respuesta estructurada de 60–90s usando 3+ colocaciones y transiciones verbales limpias.',
  },
  B2: {
    band: 'B2',
    labelEn: 'Vantage / Professional Fluency',
    labelEs: 'Intermedio alto / Fluidez profesional',
    canDoSpeakingEn: 'Can interact with natural spontaneity, defend viewpoints in meetings/interviews, and articulate pros, cons, and trade-offs.',
    canDoSpeakingEs: 'Puede interactuar con espontaneidad natural, defender posturas en entrevistas o reuniones y explicar ventajas y compromisos.',
    canDoListeningEn: 'Can follow complex arguments, fast conversational speech, and technical explanations in their field.',
    canDoListeningEs: 'Puede seguir argumentaciones complejas, ritmo conversacional rápido y explicaciones técnicas de su área.',
    canDoWritingEn: 'Can write persuasive proposals, executive follow-up memos, and nuanced academic paragraphs.',
    canDoWritingEs: 'Puede redactar propuestas persuasivas, correos ejecutivos de seguimiento y párrafos académicos matizados.',
    coreGrammarFunctions: [
      'Mixed conditionals & counterfactual framing',
      'Diplomatic hedging & modal nuance (would arguably, tend to)',
      'Relative clauses & passive voice for precision',
      'High-utility collocation chunks under time pressure',
    ],
    assessmentCriteriaEn: 'Articulate trade-offs or counterarguments naturally without long hesitation (>105 WPM target cadence).',
    assessmentCriteriaEs: 'Articular argumentos y matices sin pausas prolongadas (meta >105 palabras por minuto en respuesta fluida).',
  },
  C1: {
    band: 'C1',
    labelEn: 'Effective Operational Proficiency',
    labelEs: 'Avanzado / Dominio ejecutivo y académico',
    canDoSpeakingEn: 'Can express nuanced ideas fluently and spontaneously, persuade stakeholders, and adapt register seamlessly in IELTS or executive contexts.',
    canDoSpeakingEs: 'Puede expresar ideas complejas con fluidez espontánea, persuadir audiencias directivas y adaptar el registro formal o académico sin esfuerzo.',
    canDoListeningEn: 'Can recognize implicit meaning, subtle tone shifts, and abstract argumentation at full native pace.',
    canDoListeningEs: 'Puede captar significados implícitos, giros de tono y argumentos abstractos a velocidad nativa real.',
    canDoWritingEn: 'Can compose authoritative executive briefings and cohesive academic essays with lexical sophistication.',
    canDoWritingEs: 'Puede redactar informes ejecutivos contundentes y ensayos académicos de alta cohesión y precisión léxica.',
    coreGrammarFunctions: [
      'Negative inversion & emphatic cleft structures',
      'Participle clauses & nominalization for conciseness',
      'Subtle epistemic modality & rhetorical concessions',
      'Domain-specific idiomatic & academic lexis',
    ],
    assessmentCriteriaEn: 'Sustain abstract debate or boardroom cross-examination using inversion/cleft syntax and zero literal translation.',
    assessmentCriteriaEs: 'Sostener debates abstractos o entrevistas directivas con sintaxis compleja y cero traducción literal.',
  },
};

export function normalizeCefrBand(rawLevel?: string): CefrBand {
  const upper = (rawLevel || '').trim().toUpperCase();
  if (upper.startsWith('A1')) return 'A1';
  if (upper.startsWith('A2')) return 'A2';
  if (upper.startsWith('B2')) return 'B2';
  if (upper.startsWith('C1') || upper.includes('IELTS') || upper.startsWith('C2')) return 'C1';
  return 'B1';
}

const BAND_ORDER: CefrBand[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

export function stepDownBand(band: CefrBand): CefrBand {
  const idx = BAND_ORDER.indexOf(band);
  return idx > 0 ? BAND_ORDER[idx - 1] : 'A1';
}

export function translateGoalSummaryEs(primaryGoal: string, focusSkill: string): { goalEs: string; skillEs: string } {
  const goalMap: Record<string, string> = {
    'Tech & Job Interviews': 'Entrevistas técnicas y laborales',
    'University Scholarship': 'Becas universitarias internacionales',
    'IELTS Exam Prep': 'Preparación para el examen IELTS',
    'Business & Executive English': 'Inglés de negocios y ejecutivo',
    'Daily Conversational Fluency': 'Fluidez conversacional diaria',
  };
  const skillMap: Record<string, string> = {
    'Speaking Fluency & Pronunciation': 'Fluidez oral y pronunciación',
    'Grammar & Syntax Accuracy': 'Precisión gramatical y sintaxis',
    'Professional Vocabulary & Collocations': 'Vocabulario profesional y colocaciones',
    'Listening Comprehension': 'Comprensión auditiva',
  };
  return {
    goalEs: goalMap[primaryGoal] || primaryGoal,
    skillEs: skillMap[focusSkill] || focusSkill,
  };
}

export function getDayCefrStandard(
  goals: LearningGoals,
  dayIndex: number,
  planTier: StudentPlan = 'free'
): {
  cefrBand: CefrBand;
  cefrCode: string;
  canDo: string;
  canDoEs: string;
  targetGrammar: string;
  assessmentCheck: string;
  assessmentCheckEs: string;
  goalAlignment: string;
  goalAlignmentEs: string;
} {
  const band = normalizeCefrBand(goals.targetLevel);
  const descriptor = CEFR_STANDARDS_MATRIX[band];
  const subStep = dayIndex < 2 ? '1' : '2';
  const cefrCode = `${band}.${subStep}`;
  const { goalEs, skillEs } = translateGoalSummaryEs(goals.primaryGoal, goals.focusSkill);

  const planNoteEn =
    planTier === 'executive'
      ? 'Executive pace (5 live classes/wk + 24/7 lab)'
      : planTier === 'pro'
      ? 'Pro Bicronic pace (3 live classes/wk + 24/7 lab)'
      : 'Essential 24/7 autonomous pace';
  const planNoteEs =
    planTier === 'executive'
      ? 'Ritmo Executive (5 clases/sem + Lab 24/7)'
      : planTier === 'pro'
      ? 'Ritmo Bicrónico Pro (3 clases/sem + Lab 24/7)'
      : 'Ritmo autónomo 24/7';

  let canDo = descriptor.canDoSpeakingEn;
  let canDoEs = descriptor.canDoSpeakingEs;
  if (dayIndex === 0) {
    canDo = descriptor.canDoListeningEn;
    canDoEs = descriptor.canDoListeningEs;
  } else if (dayIndex === 3) {
    canDo = descriptor.canDoWritingEn;
    canDoEs = descriptor.canDoWritingEs;
  }

  const targetGrammar =
    descriptor.coreGrammarFunctions[dayIndex % descriptor.coreGrammarFunctions.length];

  return {
    cefrBand: band,
    cefrCode,
    canDo,
    canDoEs,
    targetGrammar,
    assessmentCheck: descriptor.assessmentCriteriaEn,
    assessmentCheckEs: descriptor.assessmentCriteriaEs,
    goalAlignment: `Aligned with your "${goals.primaryGoal}" goal, prioritizing ${goals.focusSkill} toward "${goals.personalObjective}" (${planNoteEn}).`,
    goalAlignmentEs: `Alineado con tu objetivo "${goalEs}", priorizando ${skillEs} para lograr "${goals.personalObjective}" (${planNoteEs}).`,
  };
}

export function buildMultiWeekLearningMap(
  goals: LearningGoals,
  planTier: StudentPlan = 'free'
): WeeklyRoadmapMilestone[] {
  const targetBand = normalizeCefrBand(goals.targetLevel);
  const startBand = stepDownBand(targetBand);
  const targetDescriptor = CEFR_STANDARDS_MATRIX[targetBand];
  const startDescriptor = CEFR_STANDARDS_MATRIX[startBand];
  const { goalEs, skillEs } = translateGoalSummaryEs(goals.primaryGoal, goals.focusSkill);

  const paceEn =
    planTier === 'executive'
      ? '5x live 1-on-1/wk + 15m/day Voice Lab'
      : planTier === 'pro'
      ? '3x live 1-on-1/wk + 15m/day Voice Lab'
      : '15m/day autonomous Voice Lab + worksheets';
  const paceEs =
    planTier === 'executive'
      ? '5 clases 1-a-1/sem + 15m/día Lab de Voz'
      : planTier === 'pro'
      ? '3 clases 1-a-1/sem + 15m/día Lab de Voz'
      : '15m/día Lab de Voz autónomo + fichas';

  return [
    {
      week: 1,
      cefrStart: startBand,
      cefrEnd: startBand === targetBand ? targetBand : targetBand,
      cefrCode: `${startBand}.2 → ${targetBand}.1`,
      titleEn: `Foundation & Reflex Reset: ${goals.primaryGoal}`,
      titleEs: `Base y Desbloqueo Oral: ${goalEs}`,
      canDoEn: startDescriptor.canDoSpeakingEn,
      canDoEs: startDescriptor.canDoSpeakingEs,
      focusAreasEn: [goals.focusSkill, 'High-frequency response stems', 'Zero mental translation'],
      focusAreasEs: [skillEs, 'Estructuras base de respuesta rápida', 'Cero traducción mental'],
      estimatedPaceEn: paceEn,
      estimatedPaceEs: paceEs,
    },
    {
      week: 2,
      cefrStart: targetBand,
      cefrEnd: targetBand,
      cefrCode: `${targetBand}.1`,
      titleEn: `Core Grammar & Collocation Assembly`,
      titleEs: `Sintaxis Estructural y Colocaciones Clave`,
      canDoEn: targetDescriptor.canDoListeningEn,
      canDoEs: targetDescriptor.canDoListeningEs,
      focusAreasEn: [
        targetDescriptor.coreGrammarFunctions[0],
        targetDescriptor.coreGrammarFunctions[1],
        'Timed Voice Lab roleplays',
      ],
      focusAreasEs: [
        targetDescriptor.coreGrammarFunctions[0],
        targetDescriptor.coreGrammarFunctions[1],
        'Simulaciones guiadas en Lab de Voz',
      ],
      estimatedPaceEn: paceEn,
      estimatedPaceEs: paceEs,
    },
    {
      week: 3,
      cefrStart: targetBand,
      cefrEnd: targetBand,
      cefrCode: `${targetBand}.2`,
      titleEn: `Applied Scenario & Objective Mastery`,
      titleEs: `Dominio del Escenario y Objetivo Personal`,
      canDoEn: `Deliver structured, persuasive spoken and written arguments for: "${goals.personalObjective}".`,
      canDoEs: `Exponer y redactar argumentos claros y persuasivos para tu meta: "${goals.personalObjective}".`,
      focusAreasEn: [
        targetDescriptor.coreGrammarFunctions[2],
        targetDescriptor.coreGrammarFunctions[3],
        goals.primaryGoal,
      ],
      focusAreasEs: [
        targetDescriptor.coreGrammarFunctions[2],
        targetDescriptor.coreGrammarFunctions[3],
        goalEs,
      ],
      estimatedPaceEn: paceEn,
      estimatedPaceEs: paceEs,
    },
    {
      week: 4,
      cefrStart: targetBand,
      cefrEnd: targetBand,
      cefrCode: `${targetBand} Certified`,
      titleEn: `Live Simulation & ${targetBand} Milestone Verification`,
      titleEs: `Simulacro Final y Validación de Nivel ${targetBand}`,
      canDoEn: targetDescriptor.canDoSpeakingEn,
      canDoEs: targetDescriptor.canDoSpeakingEs,
      focusAreasEn: [
        targetDescriptor.assessmentCriteriaEn,
        'Spontaneous Q&A under pressure',
        'Teacher Ivan CEFR calibration',
      ],
      focusAreasEs: [
        targetDescriptor.assessmentCriteriaEs,
        'Preguntas y respuestas espontáneas',
        'Calibración MCER con Teacher Ivan',
      ],
      estimatedPaceEn: paceEn,
      estimatedPaceEs: paceEs,
    },
  ];
}
