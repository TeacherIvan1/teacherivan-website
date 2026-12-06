import type { CefrBand } from './cefrTypes';
import { translateFocusSkill, translatePrimaryGoal } from '../i18n/goalLabels';
import { normalizeCefrBand } from './learningMapBuilder';

export type PathExerciseType =
  | 'multiple_choice'
  | 'word_bank'
  | 'matching_pairs'
  | 'speaking_recast';

export interface PathExercise {
  id: string;
  type: PathExerciseType;
  promptEn: string;
  promptEs: string;
  audioText?: string;
  options?: string[];
  correctAnswer?: string;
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
  sectionId: string;
  sectionNumber: number;
  unitId: string;
  unitNumber: number;
  lessonNumber: number;
  kind: 'lesson' | 'chest' | 'review' | 'custom';
  cefrBand: CefrBand;
  titleEn: string;
  titleEs: string;
  subtitleEn: string;
  subtitleEs: string;
  xpReward: number;
  durationMin: number;
  focusSkill: string;
  voiceScenarioPreset?: string;
  sprintDayIndex?: number;
  exercises: PathExercise[];
  source?: 'path' | 'custom';
}

export interface PathUnit {
  id: string;
  sectionId: string;
  unitNumber: number;
  cefrCode: string;
  titleEn: string;
  titleEs: string;
  canDoEn: string;
  canDoEs: string;
  character: 'teacher-ivan' | 'emma';
  guidebook: UnitGuidebook;
  nodes: PathLessonNode[];
}

export interface PathSection {
  id: string;
  sectionNumber: number;
  cefrBand: CefrBand;
  titleEn: string;
  titleEs: string;
  descriptionEn: string;
  descriptionEs: string;
  units: PathUnit[];
}

function getScenarioForGoal(primaryGoal: string): string {
  const g = primaryGoal.toLowerCase();
  if (g.includes('interview')) return 'job-interview';
  if (g.includes('scholarship')) return 'scholarship-interview';
  if (g.includes('ielts')) return 'ielts-speaking';
  return 'casual-coffee';
}

interface UnitBlueprint {
  unitNumber: number;
  cefrCode: string;
  titleEn: string;
  titleEs: string;
  canDoEn: string;
  canDoEs: string;
  character: 'teacher-ivan' | 'emma';
  phrases: Array<{ phrase: string; phonetic: string; meaningEs: string; meaningEn: string }>;
  wrongExample: string;
  naturalExample: string;
  grammarTipTitleEn: string;
  grammarTipTitleEs: string;
  grammarTipBodyEn: string;
  grammarTipBodyEs: string;
  wordBankSentence: string[];
  distractorWords: string[];
  mcQuestionEn: string;
  mcQuestionEs: string;
  mcOptions: string[];
  mcAnswer: string;
  mcExplainEn: string;
  mcExplainEs: string;
  speakingPromptEn: string;
  speakingPromptEs: string;
}

function buildExercisesForNode(
  nodeId: string,
  band: CefrBand,
  bp: UnitBlueprint,
  scenarioId: string,
  personalObjective: string,
  nodeKind: PathLessonNode['kind']
): PathExercise[] {
  const bankJoined = bp.wordBankSentence.join(' ');
  const shuffledBank = [...bp.wordBankSentence, ...bp.distractorWords].sort((a, b) =>
    a.localeCompare(b)
  );

  const pairs = bp.phrases.map((p) => ({
    left: p.phrase,
    right: p.meaningEs,
  }));

  const mcExercise: PathExercise = {
    id: `${nodeId}-ex-mc`,
    type: 'multiple_choice',
    promptEn: bp.mcQuestionEn,
    promptEs: bp.mcQuestionEs,
    audioText: bp.mcAnswer,
    options: bp.mcOptions,
    correctAnswer: bp.mcAnswer,
    explanationEn: bp.mcExplainEn,
    explanationEs: bp.mcExplainEs,
  };

  const wordBankExercise: PathExercise = {
    id: `${nodeId}-ex-wb`,
    type: 'word_bank',
    promptEn: `Order the words to build a natural CEFR ${band} sentence:`,
    promptEs: `Ordena las palabras para construir una oración natural nivel ${band}:`,
    audioText: bankJoined,
    wordBank: shuffledBank,
    correctWords: bp.wordBankSentence,
    correctAnswer: bankJoined,
    explanationEn: `Natural word order: "${bankJoined}".`,
    explanationEs: `Orden natural en inglés: "${bankJoined}".`,
  };

  const matchExercise: PathExercise = {
    id: `${nodeId}-ex-match`,
    type: 'matching_pairs',
    promptEn: 'Match each English expression with its meaning:',
    promptEs: 'Conecta cada expresión en inglés con su significado:',
    pairs,
    explanationEn: 'Mastering high-frequency chunks helps you speak without pausing to translate.',
    explanationEs: 'Dominar expresiones completas te permite hablar sin pausar a traducir.',
  };

  const recastChoiceExercise: PathExercise = {
    id: `${nodeId}-ex-recast`,
    type: 'multiple_choice',
    promptEn: `Fix the literal translation: "${bp.wrongExample}"`,
    promptEs: `Elige la corrección natural al instante para: "${bp.wrongExample}"`,
    audioText: bp.naturalExample,
    options: [
      bp.naturalExample,
      bp.wrongExample,
      `${bp.wrongExample} very much`,
      `I am ${bp.wrongExample.toLowerCase()}`,
    ],
    correctAnswer: bp.naturalExample,
    explanationEn: `${bp.grammarTipBodyEn}`,
    explanationEs: `${bp.grammarTipBodyEs}`,
  };

  const speakingExercise: PathExercise = {
    id: `${nodeId}-ex-speak`,
    type: 'speaking_recast',
    promptEn: `${bp.speakingPromptEn} (Connect it to: "${personalObjective}")`,
    promptEs: `${bp.speakingPromptEs} (Conéctalo con tu meta: "${personalObjective}")`,
    audioText: bp.naturalExample,
    speakingTargetPhrases: bp.phrases.map((p) => p.phrase),
    voiceScenarioPreset: scenarioId,
    explanationEn: 'Say your sentence out loud clearly, or open the 24/7 Voice Lab for live feedback.',
    explanationEs: 'Di tu respuesta en voz alta con calma o abre el Laboratorio de Voz 24/7 para practicar en vivo.',
  };

  if (nodeKind === 'chest') {
    return [matchExercise, wordBankExercise, mcExercise];
  }
  if (nodeKind === 'review') {
    return [mcExercise, recastChoiceExercise, wordBankExercise, matchExercise, speakingExercise];
  }
  return [mcExercise, wordBankExercise, matchExercise, speakingExercise];
}

export function buildPersonalizedPathSections(params: {
  targetLevel?: string;
  primaryGoal?: string;
  focusSkill?: string;
  personalObjective?: string;
  customLessons?: PathLessonNode[];
}): PathSection[] {
  const {
    targetLevel = 'B1',
    primaryGoal = 'Daily Conversational Fluency',
    focusSkill = 'Speaking Fluency & Pronunciation',
    personalObjective = 'Speak English clearly without translating in my head',
    customLessons = [],
  } = params;

  const targetBand = normalizeCefrBand(targetLevel);
  const scenarioId = getScenarioForGoal(primaryGoal);
  const goalEn = translatePrimaryGoal(primaryGoal, 'en');
  const goalEs = translatePrimaryGoal(primaryGoal, 'es');
  const skillEn = translateFocusSkill(focusSkill, 'en');
  const skillEs = translateFocusSkill(focusSkill, 'es');

  const sectionSpecs: Array<{
    sectionNumber: number;
    cefrBand: CefrBand;
    titleEn: string;
    titleEs: string;
    descriptionEn: string;
    descriptionEs: string;
    units: UnitBlueprint[];
  }> = [
    {
      sectionNumber: 1,
      cefrBand: 'A2',
      titleEn: 'Section 1 • Foundation & Spoken Confidence',
      titleEs: 'Sección 1 • Base Sólida y Confianza al Hablar',
      descriptionEn: `Eliminate Spanish-to-English literal habits and unlock core everyday phrasing for ${goalEn}.`,
      descriptionEs: `Elimina traducciones literales del español y desbloquea frases esenciales para ${goalEs}.`,
      units: [
        {
          unitNumber: 1,
          cefrCode: 'A2.1',
          titleEn: 'Natural Openings & Everyday Rhythm',
          titleEs: 'Inicios Naturales y Ritmo Cotidiano',
          canDoEn: 'Introduce your background and weekly goals smoothly without freezing.',
          canDoEs: 'Presenta tu perfil y tus metas semanales con fluidez y sin bloqueos.',
          character: 'teacher-ivan',
          phrases: [
            { phrase: 'on a daily basis', phonetic: '/ɒn ə ˈdeɪli ˈbeɪsɪs/', meaningEs: 'todos los días / diariamente', meaningEn: 'Every day regularly' },
            { phrase: 'catch up on', phonetic: '/kætʃ ʌp ɒn/', meaningEs: 'ponerse al día con', meaningEn: 'Update yourself on recent tasks' },
            { phrase: 'keep in touch', phonetic: '/kiːp ɪn tʌtʃ/', meaningEs: 'mantenerse en contacto', meaningEn: 'Stay connected with someone' },
          ],
          wrongExample: 'I have 25 years and I live in Bolivia.',
          naturalExample: 'I am 25 years old and I live in Bolivia.',
          grammarTipTitleEn: 'Verb "To Be" for Age & Status',
          grammarTipTitleEs: 'Verbo "To Be" para Edad y Estados',
          grammarTipBodyEn: 'In English, age always uses "am / is / are" ("I am 25 years old"), never "have".',
          grammarTipBodyEs: 'En inglés, la edad siempre usa "am / is / are" ("I am 25 years old"), nunca "have".',
          wordBankSentence: ['I', 'practice', 'spoken', 'English', 'on', 'a', 'daily', 'basis'],
          distractorWords: ['having', 'do', 'for'],
          mcQuestionEn: 'Choose the most natural way to ask a colleague to stay connected:',
          mcQuestionEs: 'Elige la forma más natural de pedir seguir en contacto:',
          mcOptions: [
            'Let us keep in touch this week.',
            'We make touch every week.',
            'I am agree to contact you.',
            'Let us do a decision together.',
          ],
          mcAnswer: 'Let us keep in touch this week.',
          mcExplainEn: '"Keep in touch" is the natural collocation for staying connected.',
          mcExplainEs: '"Keep in touch" es la expresión natural para mantenerse en contacto.',
          speakingPromptEn: 'Introduce yourself in 3 sentences using "on a daily basis" and "keep in touch".',
          speakingPromptEs: 'Preséntate en 3 oraciones usando "on a daily basis" y "keep in touch".',
        },
        {
          unitNumber: 2,
          cefrCode: 'A2.2',
          titleEn: 'Prepositions & Real-Life Storytelling',
          titleEs: 'Preposiciones y Anécdotas Reales',
          canDoEn: 'Narrate past events and habits using high-frequency prepositions accurately.',
          canDoEs: 'Narra eventos pasados y hábitos usando preposiciones clave con precisión.',
          character: 'emma',
          phrases: [
            { phrase: 'depend on', phonetic: '/dɪˈpend ɒn/', meaningEs: 'depender de', meaningEn: 'Rely on or be determined by' },
            { phrase: 'figure out', phonetic: '/ˈfɪɡjər aʊt/', meaningEs: 'resolver / descifrar', meaningEn: 'Understand or solve something' },
            { phrase: 'look forward to', phonetic: '/lʊk ˈfɔːrwərd tuː/', meaningEs: 'esperar con entusiasmo', meaningEn: 'Feel excited about what is coming' },
          ],
          wrongExample: 'Our progress depends of how much we speak.',
          naturalExample: 'Our progress depends on how much we speak.',
          grammarTipTitleEn: 'Fixed Preposition: Depend ON',
          grammarTipTitleEs: 'Preposición Fija: Depend ON',
          grammarTipBodyEn: '"Depend" always pairs with "on" (never "of"). Similarly, use "explain to me".',
          grammarTipBodyEs: 'En inglés, "depend" siempre va con "on" (nunca "of"). Igualmente usa "explain to me".',
          wordBankSentence: ['My', 'confidence', 'depends', 'on', 'daily', 'speaking', 'practice'],
          distractorWords: ['of', 'are', 'to'],
          mcQuestionEn: 'Complete the sentence naturally: "I really ______ practicing together tomorrow."',
          mcQuestionEs: 'Completa la oración de forma natural: "I really ______ practicing together tomorrow."',
          mcOptions: [
            'look forward to',
            'wait with happiness',
            'depend of',
            'am agree with',
          ],
          mcAnswer: 'look forward to',
          mcExplainEn: '"Look forward to + -ing" expresses warm anticipation.',
          mcExplainEs: '"Look forward to + verbo-ing" expresa entusiasmo por un evento futuro.',
          speakingPromptEn: 'Share one challenge you figured out recently using "figure out" and "depend on".',
          speakingPromptEs: 'Cuenta un reto que resolviste hace poco usando "figure out" y "depend on".',
        },
        {
          unitNumber: 3,
          cefrCode: 'A2+',
          titleEn: 'Clear Questions & Active Listening',
          titleEs: 'Preguntas Claras y Escucha Activa',
          canDoEn: 'Keep conversations alive with echo questions and natural follow-ups.',
          canDoEs: 'Mantén conversaciones fluidas con preguntas de seguimiento naturales.',
          character: 'teacher-ivan',
          phrases: [
            { phrase: 'as a result', phonetic: '/æz ə rɪˈzʌlt/', meaningEs: 'como resultado', meaningEn: 'Because of what happened' },
            { phrase: 'step by step', phonetic: '/step baɪ step/', meaningEs: 'paso a paso', meaningEn: 'Gradually in clear stages' },
            { phrase: 'keep in mind', phonetic: '/kiːp ɪn maɪnd/', meaningEs: 'tener en cuenta', meaningEn: 'Remember an important detail' },
          ],
          wrongExample: 'Teacher Ivan, please explain me this grammar rule.',
          naturalExample: 'Teacher Ivan, please explain this grammar rule to me.',
          grammarTipTitleEn: 'Indirect Object Order After "Explain"',
          grammarTipTitleEs: 'Orden de Objeto Después de "Explain"',
          grammarTipBodyEn: 'Never put the person immediately after "explain". Always say "explain [something] to [someone]".',
          grammarTipBodyEs: 'Nunca pongas la persona justo después de "explain". Di siempre "explain [algo] to [alguien]".',
          wordBankSentence: ['Please', 'keep', 'in', 'mind', 'this', 'clear', 'example'],
          distractorWords: ['for', 'making', 'do'],
          mcQuestionEn: 'Select the natural response when asking for clarification:',
          mcQuestionEs: 'Elige la respuesta natural para pedir una aclaración:',
          mcOptions: [
            'Could you explain that concept to me step by step?',
            'Can you explain me that concept fast?',
            'Tell to me how is the rule.',
            'People is needing more examples.',
          ],
          mcAnswer: 'Could you explain that concept to me step by step?',
          mcExplainEn: '"Explain X to me" + "step by step" sounds polite and fluent.',
          mcExplainEs: '"Explain X to me" junto con "step by step" suena cortés y natural.',
          speakingPromptEn: 'Ask 2 polite follow-up questions using "keep in mind" and "step by step".',
          speakingPromptEs: 'Formula 2 preguntas corteses usando "keep in mind" y "step by step".',
        },
      ],
    },
    {
      sectionNumber: 2,
      cefrBand: 'B1',
      titleEn: 'Section 2 • Core Fluency & Connected Discourse',
      titleEs: 'Sección 2 • Fluidez Central y Discurso Conectado',
      descriptionEn: `Bridge simple sentences into confident multi-clause answers aligned with ${goalEn}.`,
      descriptionEs: `Conecta ideas sueltas en respuestas sólidas alineadas con ${goalEs}.`,
      units: [
        {
          unitNumber: 1,
          cefrCode: 'B1.1',
          titleEn: 'Collocations for Decisions & Plans',
          titleEs: 'Colocaciones para Decisiones y Planes',
          canDoEn: 'Explain plans, priorities, and team commitments using natural verb pairings.',
          canDoEs: 'Explica planes, prioridades y compromisos usando combinaciones verbales naturales.',
          character: 'emma',
          phrases: [
            { phrase: 'make a decision', phonetic: '/meɪk ə dɪˈsɪʒən/', meaningEs: 'tomar una decisión', meaningEn: 'Choose an option firmly' },
            { phrase: 'point out', phonetic: '/pɔɪnt aʊt/', meaningEs: 'señalar / destacar', meaningEn: 'Highlight a key fact' },
            { phrase: 'narrow down', phonetic: '/ˈnæroʊ daʊn/', meaningEs: 'acotar / reducir opciones', meaningEn: 'Reduce choices to the best few' },
          ],
          wrongExample: 'We need to do a decision before Friday.',
          naturalExample: 'We need to make a decision before Friday.',
          grammarTipTitleEn: 'Make vs. Do Collocations',
          grammarTipTitleEs: 'Diferencia Clave: Make vs. Do',
          grammarTipBodyEn: 'Use "make" for outcomes and choices ("make a decision", "make progress"), never "do a decision".',
          grammarTipBodyEs: 'Usa "make" para decisiones y progreso ("make a decision", "make progress"), nunca "do a decision".',
          wordBankSentence: ['Let', 'us', 'narrow', 'down', 'our', 'top', 'priorities'],
          distractorWords: ['do', 'of', 'making'],
          mcQuestionEn: 'Which phrase sounds natural when highlighting two key benefits?',
          mcQuestionEs: '¿Qué frase suena más natural al destacar dos beneficios clave?',
          mcOptions: [
            'I would like to point out two key benefits.',
            'I want to make focus on two good things.',
            'I am agree to say two benefits.',
            'Let me do a point about benefits.',
          ],
          mcAnswer: 'I would like to point out two key benefits.',
          mcExplainEn: '"Point out" naturally introduces a specific insight or advantage.',
          mcExplainEs: '"Point out" introduce con naturalidad un punto o ventaja específica.',
          speakingPromptEn: 'Describe an important choice you made recently using "narrow down" and "make a decision".',
          speakingPromptEs: 'Describe una decisión reciente usando "narrow down" y "make a decision".',
        },
        {
          unitNumber: 2,
          cefrCode: 'B1.2',
          titleEn: 'Structured Arguments & Cause–Effect',
          titleEs: 'Argumentos Estructurados y Causa–Efecto',
          canDoEn: 'Link past actions to measurable present outcomes with clear transitions.',
          canDoEs: 'Conecta acciones pasadas con resultados presentes mediante transiciones claras.',
          character: 'teacher-ivan',
          phrases: [
            { phrase: 'straightforward approach', phonetic: '/ˌstreɪtˈfɔːrwərd əˈproʊtʃ/', meaningEs: 'enfoque directo y claro', meaningEn: 'Simple, effective method' },
            { phrase: 'build consensus', phonetic: '/bɪld kənˈsensəs/', meaningEs: 'lograr consenso', meaningEn: 'Align a group on an agreement' },
            { phrase: 'in the long run', phonetic: '/ɪn ðə lɔːŋ rʌn/', meaningEs: 'a largo plazo', meaningEn: 'Over an extended period' },
          ],
          wrongExample: 'I am agree that people is learning faster today.',
          naturalExample: 'I agree that people are learning faster today.',
          grammarTipTitleEn: '"People" Is Always Plural + No "Am Agree"',
          grammarTipTitleEs: '"People" Siempre en Plural y Sin "Am Agree"',
          grammarTipBodyEn: '"Agree" is a full verb ("I agree"), and "people" takes plural verbs ("people are").',
          grammarTipBodyEs: '"Agree" es verbo directo ("I agree"), y "people" siempre exige verbo en plural ("people are").',
          wordBankSentence: ['A', 'straightforward', 'approach', 'helps', 'build', 'team', 'consensus'],
          distractorWords: ['making', 'is', 'of'],
          mcQuestionEn: 'Pick the sentence with zero Spanish-interference errors:',
          mcQuestionEs: 'Elige la oración libre de errores de traducción literal:',
          mcOptions: [
            'I agree that consistency pays off in the long run.',
            'I am agree that consistency give results in long run.',
            'People is agreeing that it depends of practice.',
            'We have many informations about this plan.',
          ],
          mcAnswer: 'I agree that consistency pays off in the long run.',
          mcExplainEn: '"I agree" + "in the long run" is clean, idiomatic B1 English.',
          mcExplainEs: '"I agree" junto con "in the long run" es inglés B1 limpio y natural.',
          speakingPromptEn: 'Explain why a straightforward approach saves time in the long run.',
          speakingPromptEs: 'Explica por qué un enfoque directo ahorra tiempo a largo plazo ("in the long run").',
        },
        {
          unitNumber: 3,
          cefrCode: 'B1+',
          titleEn: 'Scenario Mastery & Diplomatic Requests',
          titleEs: 'Escenarios Reales y Peticiones Diplomáticas',
          canDoEn: 'Handle real conversations with polite hedges and concise summaries.',
          canDoEs: 'Maneja conversaciones reales con cortesía y resúmenes concisos.',
          character: 'emma',
          phrases: [
            { phrase: 'take into account', phonetic: '/teɪk ˈɪntuː əˈkaʊnt/', meaningEs: 'tomar en consideración', meaningEn: 'Consider something when deciding' },
            { phrase: 'hit the ground running', phonetic: '/hɪt ðə ɡraʊnd ˈrʌnɪŋ/', meaningEs: 'empezar con todo impulso', meaningEn: 'Start smoothly and productively' },
            { phrase: 'from my perspective', phonetic: '/frʌm maɪ pərˈspektɪv/', meaningEs: 'desde mi punto de vista', meaningEn: 'To introduce your viewpoint politely' },
          ],
          wrongExample: 'We received many informations before the meeting.',
          naturalExample: 'We received useful information before the meeting.',
          grammarTipTitleEn: 'Uncountable Nouns: Information & Advice',
          grammarTipTitleEs: 'Sustantivos Incontables: Information y Advice',
          grammarTipBodyEn: '"Information" and "advice" never take plural "-s" in English.',
          grammarTipBodyEs: '"Information" y "advice" son incontables en inglés y nunca llevan "-s" final.',
          wordBankSentence: ['From', 'my', 'perspective', 'we', 'should', 'take', 'this', 'into', 'account'],
          distractorWords: ['informations', 'for', 'am'],
          mcQuestionEn: 'Which opener introduces your opinion diplomatically?',
          mcQuestionEs: '¿Qué frase introduce tu opinión con tono diplomático?',
          mcOptions: [
            'From my perspective, we should take timing into account.',
            'For me, I think you must do it now.',
            'I am thinking it is depending of you.',
            'Look, the informations are saying yes.',
          ],
          mcAnswer: 'From my perspective, we should take timing into account.',
          mcExplainEn: '"From my perspective" + "take into account" projects maturity and clarity.',
          mcExplainEs: '"From my perspective" junto con "take into account" proyecta claridad profesional.',
          speakingPromptEn: 'Respond to a teammate politely using "from my perspective" and "take into account".',
          speakingPromptEs: 'Responde con diplomacia usando "from my perspective" y "take into account".',
        },
      ],
    },
    {
      sectionNumber: 3,
      cefrBand: 'B2',
      titleEn: 'Section 3 • Professional Precision & Persuasion',
      titleEs: 'Sección 3 • Precisión Profesional y Persuasión',
      descriptionEn: `Master trade-offs, diplomatic pushback, and impactful framing tailored to ${goalEn}.`,
      descriptionEs: `Domina análisis de trade-offs, objeciones corteses e impacto en ${goalEs}.`,
      units: [
        {
          unitNumber: 1,
          cefrCode: 'B2.1',
          titleEn: 'Weighing Trade-Offs & Root Causes',
          titleEs: 'Evaluación de Trade-Offs y Causa Raíz',
          canDoEn: 'Evaluate complex pros, cons, and root causes crisply under time pressure.',
          canDoEs: 'Evalúa ventajas, compromisos y causas raíz con precisión bajo presión.',
          character: 'teacher-ivan',
          phrases: [
            { phrase: 'weigh the trade-offs', phonetic: '/weɪ ðə ˈtreɪd ɔːfs/', meaningEs: 'evaluar pros y compromisos', meaningEn: 'Compare benefits against costs' },
            { phrase: 'address the root cause', phonetic: '/əˈdres ðə ruːt kɔːz/', meaningEs: 'atacar la causa raíz', meaningEn: 'Solve the core source of an issue' },
            { phrase: 'gain traction', phonetic: '/ɡeɪn ˈtrækʃən/', meaningEs: 'ganar impulso / tracción', meaningEn: 'Start succeeding visibly' },
          ],
          wrongExample: 'It is important resolve the problem principal fast.',
          naturalExample: 'It is essential to address the root cause early.',
          grammarTipTitleEn: '"It Is + Adjective + To-Infinitive"',
          grammarTipTitleEs: 'Estructura "It Is + Adjetivo + To + Verbo"',
          grammarTipBodyEn: 'Always include "to" after "It is important / essential": "It is essential to address...".',
          grammarTipBodyEs: 'Incluye siempre "to" después de "It is important / essential": "It is essential to address...".',
          wordBankSentence: ['We', 'must', 'weigh', 'the', 'trade-offs', 'and', 'address', 'the', 'root', 'cause'],
          distractorWords: ['of', 'to', 'making'],
          mcQuestionEn: 'Select the strongest B2 upgrade for "fix the real problem":',
          mcQuestionEs: 'Elige la mejora nivel B2 para "resolver el problema real":',
          mcOptions: [
            'address the root cause',
            'make repair of bad thing',
            'do solution of problem',
            'depend of fast fix',
          ],
          mcAnswer: 'address the root cause',
          mcExplainEn: '"Address the root cause" is standard executive and engineering English.',
          mcExplainEs: '"Address the root cause" es inglés ejecutivo y técnico de alto nivel.',
          speakingPromptEn: 'Articulate a problem you solved in 45 seconds using "weigh the trade-offs" and "address the root cause".',
          speakingPromptEs: 'Explica un problema que resolviste en 45 segundos usando "weigh the trade-offs" y "address the root cause".',
        },
        {
          unitNumber: 2,
          cefrCode: 'B2.2',
          titleEn: 'Concise Impact & Quantified Results',
          titleEs: 'Impacto Conciso y Resultados Cuantificables',
          canDoEn: 'Summarize achievements concisely using strong action verbs and STAR transitions.',
          canDoEs: 'Resume logros con verbos de alto impacto y transiciones tipo STAR.',
          character: 'emma',
          phrases: [
            { phrase: 'articulate concisely', phonetic: '/ɑːrˈtɪkjʊleɪt kənˈsaɪsli/', meaningEs: 'expresar con brevedad y precisión', meaningEn: 'State complex ideas clearly in few words' },
            { phrase: 'subsequently reduced', phonetic: '/ˈsʌbsɪkwəntli rɪˈduːst/', meaningEs: 'redujo posteriormente', meaningEn: 'Lowered as a direct follow-up result' },
            { phrase: 'drive alignment', phonetic: '/draɪv əˈlaɪnmənt/', meaningEs: 'generar alineación', meaningEn: 'Get teams moving in the same direction' },
          ],
          wrongExample: 'For summarize, we did less latency in system.',
          naturalExample: 'To articulate it concisely, we subsequently reduced latency by 35%.',
          grammarTipTitleEn: 'Purpose Infinitive: "To Summarize / To Clarify"',
          grammarTipTitleEs: 'Infinitivo de Propósito: "To Summarize"',
          grammarTipBodyEn: 'Never translate "Para resumir" as "For summarize". Always use "To summarize" or "In short".',
          grammarTipBodyEs: 'Nunca traduzcas "Para resumir" como "For summarize". Usa siempre "To summarize" o "To articulate it concisely".',
          wordBankSentence: ['Clear', 'metrics', 'help', 'drive', 'alignment', 'across', 'teams'],
          distractorWords: ['for', 'doing', 'informations'],
          mcQuestionEn: 'Choose the best B2 connector for measurable project impact:',
          mcQuestionEs: 'Elige el mejor conector B2 para mostrar impacto cuantificable:',
          mcOptions: [
            'We streamlined onboarding and subsequently reduced errors by 30%.',
            'We make better onboarding for reduce errors.',
            'Onboarding was do good and people is happy.',
            'For summarize, we have less problems now.',
          ],
          mcAnswer: 'We streamlined onboarding and subsequently reduced errors by 30%.',
          mcExplainEn: '"Streamlined" + "subsequently reduced" showcases clear syntactic control.',
          mcExplainEs: '"Streamlined" junto con "subsequently reduced" demuestra control sintáctico B2.',
          speakingPromptEn: 'Present one achievement concisely with a percentage or timeframe.',
          speakingPromptEs: 'Presenta un logro concreto mencionando un porcentaje o plazo de forma concisa.',
        },
        {
          unitNumber: 3,
          cefrCode: 'B2+',
          titleEn: 'Diplomatic Pushback & Stakeholder Trust',
          titleEs: 'Objeción Diplomática y Confianza',
          canDoEn: 'Disagree tactfully and propose constructive compromises in live meetings.',
          canDoEs: 'Expresa desacuerdos con tacto y propón acuerdos constructivos en vivo.',
          character: 'teacher-ivan',
          phrases: [
            { phrase: 'see merit in', phonetic: '/siː ˈmerɪt ɪn/', meaningEs: 'ver valor / mérito en', meaningEn: 'Acknowledge the value of another view' },
            { phrase: 'primary concern', phonetic: '/ˈpraɪmeri kənˈsɜːrn/', meaningEs: 'preocupación principal', meaningEn: 'Most important risk or worry' },
            { phrase: 'viable alternative', phonetic: '/ˈvaɪəbəl ɔːlˈtɜːrnətɪv/', meaningEs: 'alternativa viable', meaningEn: 'A practical second option' },
          ],
          wrongExample: 'Your idea is wrong, better we try my option.',
          naturalExample: 'I see merit in your proposal; however, our primary concern is timeline risk.',
          grammarTipTitleEn: 'Softening Disagreements with "I See Merit In..."',
          grammarTipTitleEs: 'Suavizar Desacuerdos con "I See Merit In..."',
          grammarTipBodyEn: 'Validate the other speaker’s point first ("I see merit in..."), then pivot cleanly with "however".',
          grammarTipBodyEs: 'Valida primero la idea del interlocutor ("I see merit in...") y luego introduce tu matiz con "however".',
          wordBankSentence: ['I', 'see', 'merit', 'in', 'your', 'idea', 'however', 'let', 'us', 'stay', 'realistic'],
          distractorWords: ['am', 'for', 'wrongly'],
          mcQuestionEn: 'Which response pushes back diplomatically without sounding abrupt?',
          mcQuestionEs: '¿Qué respuesta expresa desacuerdo con diplomacia sin sonar brusca?',
          mcOptions: [
            'I see merit in that plan, though we should explore a viable alternative.',
            'No, that plan cannot work at all.',
            'I am not agree because it depends of budget.',
            'Explain me why you did that decision.',
          ],
          mcAnswer: 'I see merit in that plan, though we should explore a viable alternative.',
          mcExplainEn: '"I see merit in..., though..." maintains rapport while redirecting.',
          mcExplainEs: '"I see merit in..., though..." cuida la relación mientras redirige la propuesta.',
          speakingPromptEn: 'Politely challenge an unrealistic deadline using "see merit in" and "primary concern".',
          speakingPromptEs: 'Cuestiona con diplomacia un plazo poco realista usando "see merit in" y "primary concern".',
        },
      ],
    },
    {
      sectionNumber: 4,
      cefrBand: 'C1',
      titleEn: 'Section 4 • Executive & IELTS Mastery',
      titleEs: 'Sección 4 • Maestría Ejecutiva y IELTS C1',
      descriptionEn: `Command nuanced inversion, risk framing, and persuasive authority for ${goalEn}.`,
      descriptionEs: `Domina inversión gramatical, mitigación de riesgos y autoridad discursiva para ${goalEs}.`,
      units: [
        {
          unitNumber: 1,
          cefrCode: 'C1.1',
          titleEn: 'Nuanced Argumentation & Risk Mitigation',
          titleEs: 'Argumentación Matizada y Mitigación de Riesgos',
          canDoEn: 'Substantiate claims with precision and articulate far-reaching implications.',
          canDoEs: 'Respalda argumentos con evidencia y articula implicaciones estratégicas.',
          character: 'emma',
          phrases: [
            { phrase: 'far-reaching implications', phonetic: '/ˌfɑːrˈriːtʃɪŋ ˌɪmplɪˈkeɪʃənz/', meaningEs: 'implicaciones de gran alcance', meaningEn: 'Deep long-term effects' },
            { phrase: 'mitigate operational risk', phonetic: '/ˈmɪtɪɡeɪt ˌɑːpəˈreɪʃənəl rɪsk/', meaningEs: 'mitigar riesgos operativos', meaningEn: 'Lower execution vulnerability' },
            { phrase: 'substantiate a claim', phonetic: '/səbˈstænʃieɪt ə kleɪm/', meaningEs: 'respaldar una afirmación', meaningEn: 'Support a point with concrete proof' },
          ],
          wrongExample: 'Not only it reduces risk, also saves budget.',
          naturalExample: 'Not only does it mitigate operational risk, it also protects margins.',
          grammarTipTitleEn: 'C1 Inversion After "Not Only"',
          grammarTipTitleEs: 'Inversión Nivel C1 con "Not Only"',
          grammarTipBodyEn: 'When starting with "Not only", invert the auxiliary verb: "Not only does it mitigate...".',
          grammarTipBodyEs: 'Al iniciar con "Not only", invierte el auxiliar antes del sujeto: "Not only does it mitigate...".',
          wordBankSentence: ['Not', 'only', 'does', 'it', 'mitigate', 'risk', 'it', 'builds', 'trust'],
          distractorWords: ['it', 'is', 'making'],
          mcQuestionEn: 'Identify the grammatically accurate C1 inversion:',
          mcQuestionEs: 'Identifica la inversión gramatical correcta de nivel C1:',
          mcOptions: [
            'Not only does clear preparation build poise, it also sharpens clarity.',
            'Not only clear preparation builds poise, also it sharpens.',
            'Seldom we are seeing such straightforward results.',
            'It stands to reason of that practice works.',
          ],
          mcAnswer: 'Not only does clear preparation build poise, it also sharpens clarity.',
          mcExplainEn: '"Not only + auxiliary (does) + subject + base verb" is hallmark C1 control.',
          mcExplainEs: '"Not only + auxiliar (does) + sujeto + verbo base" demuestra dominio C1.',
          speakingPromptEn: 'Use a "Not only does..." sentence to substantiate why deliberate practice works.',
          speakingPromptEs: 'Usa una estructura "Not only does..." para argumentar el valor de la práctica deliberada.',
        },
        {
          unitNumber: 2,
          cefrCode: 'C1.2',
          titleEn: 'Boardroom & Committee Defense',
          titleEs: 'Defensa ante Comité o Directorio',
          canDoEn: 'Handle challenging cross-examination smoothly with authoritative cadence.',
          canDoEs: 'Responde preguntas difíciles de comités o clientes con ritmo firme y seguro.',
          character: 'teacher-ivan',
          phrases: [
            { phrase: 'pivotal turning point', phonetic: '/ˈpɪvətəl ˈtɜːrnɪŋ pɔɪnt/', meaningEs: 'punto de inflexión decisivo', meaningEn: 'Moment that transforms outcomes' },
            { phrase: 'it stands to reason that', phonetic: '/ɪt stændz tə ˈriːzən ðæt/', meaningEs: 'es lógico concluir que', meaningEn: 'Logically follows from the facts' },
            { phrase: 'strategic imperative', phonetic: '/strəˈtiːdʒɪk ɪmˈperətɪv/', meaningEs: 'prioridad estratégica clave', meaningEn: 'Essential long-term priority' },
          ],
          wrongExample: 'Had I knew that earlier, I would acted differently.',
          naturalExample: 'Had I known that earlier, I would have acted differently.',
          grammarTipTitleEn: 'Inverted Third Conditional ("Had I Known...")',
          grammarTipTitleEs: 'Tercer Condicional Invertido ("Had I Known...")',
          grammarTipBodyEn: 'Omit "If" for formal C1 polish: "Had I known..., I would have + past participle".',
          grammarTipBodyEs: 'Omite "If" en contextos formales C1: "Had I known..., I would have + participio".',
          wordBankSentence: ['It', 'stands', 'to', 'reason', 'that', 'consistency', 'drives', 'mastery'],
          distractorWords: ['of', 'doing', 'am'],
          mcQuestionEn: 'Select the C1 opening for defending a strategic choice:',
          mcQuestionEs: 'Elige la apertura nivel C1 para defender una decisión estratégica:',
          mcOptions: [
            'That initiative marked a pivotal turning point for sustainable growth.',
            'That initiative was very big good moment for growing.',
            'It stands in reason that we make more growth.',
            'Had I know it, I would change it.',
          ],
          mcAnswer: 'That initiative marked a pivotal turning point for sustainable growth.',
          mcExplainEn: '"Marked a pivotal turning point" delivers vivid executive precision.',
          mcExplainEs: '"Marked a pivotal turning point" aporta precisión narrativa y ejecutiva.',
          speakingPromptEn: 'Describe a pivotal turning point in your career or studies in 60 seconds.',
          speakingPromptEs: 'Describe un punto de inflexión decisivo ("pivotal turning point") en tu trayectoria.',
        },
        {
          unitNumber: 3,
          cefrCode: 'C1+',
          titleEn: 'Spontaneous Mastery Capstone',
          titleEs: 'Capstone de Fluidez Espontánea C1',
          canDoEn: 'Synthesize complex ideas spontaneously across all 4 CEFR spoken competencies.',
          canDoEs: 'Sintetiza ideas complejas con espontaneidad en las 4 dimensiones del MCER.',
          character: 'emma',
          phrases: [
            { phrase: 'at the heart of the matter', phonetic: '/æt ðə hɑːrt ʌv ðə ˈmætər/', meaningEs: 'en el centro del asunto', meaningEn: 'The fundamental issue at stake' },
            { phrase: 'strike a balance between', phonetic: '/straɪk ə ˈbælənz bɪˈtwiːn/', meaningEs: 'lograr un equilibrio entre', meaningEn: 'Find a fair middle ground' },
            { phrase: 'sustainable momentum', phonetic: '/səˈsteɪnəbəl moʊˈmentəm/', meaningEs: 'impulso sostenible', meaningEn: 'Steady, lasting progress' },
          ],
          wrongExample: 'We must find balance among speed with quality.',
          naturalExample: 'We must strike a balance between speed and quality.',
          grammarTipTitleEn: 'Collocation: "Strike a Balance Between X and Y"',
          grammarTipTitleEs: 'Colocación: "Strike a Balance Between X and Y"',
          grammarTipBodyEn: '"Between" always pairs with "and" ("between speed and quality"), never "with".',
          grammarTipBodyEs: '"Between" siempre se conecta con "and" ("between speed and quality"), nunca "with".',
          wordBankSentence: ['We', 'must', 'strike', 'a', 'balance', 'between', 'speed', 'and', 'precision'],
          distractorWords: ['with', 'of', 'do'],
          mcQuestionEn: 'Which closing sentence best anchors an executive or IELTS Part 3 answer?',
          mcQuestionEs: '¿Qué oración de cierre consolida mejor una respuesta ejecutiva o IELTS Part 3?',
          mcOptions: [
            'At the heart of the matter, sustainable momentum depends on deliberate speaking.',
            'In final, we need make balance with speed and clarity.',
            'People is needing momentum every day.',
            'To summarize, it depends of luck.',
          ],
          mcAnswer: 'At the heart of the matter, sustainable momentum depends on deliberate speaking.',
          mcExplainEn: 'Combines C1 discourse framing with exact preposition accuracy ("depends on").',
          mcExplainEs: 'Combina marco discursivo C1 con precisión exacta de preposición ("depends on").',
          speakingPromptEn: 'Deliver your 60-second capstone summary connecting your personal goal with your weekly progress.',
          speakingPromptEs: 'Presenta tu resumen final de 60 segundos conectando tu objetivo personal con tu progreso.',
        },
      ],
    },
  ];

  // Re-order so the student's target band section still appears cleanly at sectionNumber 1..4
  const sections: PathSection[] = sectionSpecs.map((sec) => {
    const sectionId = `sec-${sec.sectionNumber}`;

    const units: PathUnit[] = sec.units.map((bp) => {
      const unitId = `${sectionId}-u-${bp.unitNumber}`;
      const guidebook: UnitGuidebook = {
        keyPhrases: bp.phrases,
        grammarTips: [
          {
            titleEn: bp.grammarTipTitleEn,
            titleEs: bp.grammarTipTitleEs,
            bodyEn: bp.grammarTipBodyEn,
            bodyEs: bp.grammarTipBodyEs,
            wrongExample: bp.wrongExample,
            naturalExample: bp.naturalExample,
          },
          {
            titleEn: `Focus Skill Anchor: ${skillEn}`,
            titleEs: `Ancla de Habilidad: ${skillEs}`,
            bodyEn: `Apply this unit’s expressions directly inside "${goalEn}" and check rhythm out loud.`,
            bodyEs: `Aplica estas expresiones directamente en "${goalEs}" y practica tu ritmo en voz alta.`,
          },
        ],
      };

      const nodeSpecs: Array<{
        lessonNumber: number;
        kind: PathLessonNode['kind'];
        titleEn: string;
        titleEs: string;
        subtitleEn: string;
        subtitleEs: string;
        xp: number;
        sprintDayIndex?: number;
      }> = [
        {
          lessonNumber: 1,
          kind: 'lesson',
          titleEn: `${bp.titleEn.split('&')[0].trim()} — Core Phrases`,
          titleEs: `${bp.titleEs.split('y')[0].trim()} — Frases Clave`,
          subtitleEn: `Warm-up collocations & sentence builder (${bp.cefrCode})`,
          subtitleEs: `Colocaciones clave y constructor de oraciones (${bp.cefrCode})`,
          xp: 25,
          sprintDayIndex: 0,
        },
        {
          lessonNumber: 2,
          kind: 'lesson',
          titleEn: `${bp.grammarTipTitleEn}`,
          titleEs: `${bp.grammarTipTitleEs}`,
          subtitleEn: 'Natural phrasing & interference repair',
          subtitleEs: 'Naturalidad y corrección de traducción literal',
          xp: 30,
          sprintDayIndex: 1,
        },
        {
          lessonNumber: 3,
          kind: 'chest',
          titleEn: `Unit ${bp.unitNumber} Milestone Chest`,
          titleEs: `Cofre de Hito — Unidad ${bp.unitNumber}`,
          subtitleEn: 'Quick matching & fluency bonus (+45 XP)',
          subtitleEs: 'Reto rápido de pares y bono de fluidez (+45 XP)',
          xp: 45,
          sprintDayIndex: 2,
        },
        {
          lessonNumber: 4,
          kind: 'lesson',
          titleEn: `${goalEn} Spoken Practice`,
          titleEs: `Práctica Oral: ${goalEs}`,
          subtitleEn: 'Guided oral production & 24/7 Voice Lab tie-in',
          subtitleEs: 'Producción oral guiada y práctica en Voz 24/7',
          xp: 35,
          sprintDayIndex: 3,
        },
        {
          lessonNumber: 5,
          kind: 'review',
          titleEn: `Unit ${bp.unitNumber} Mastery Review`,
          titleEs: `Repaso Final — Unidad ${bp.unitNumber}`,
          subtitleEn: `Complete ${bp.cefrCode} checkpoint`,
          subtitleEs: `Completa el hito ${bp.cefrCode}`,
          xp: 50,
          sprintDayIndex: 4,
        },
      ];

      const baseNodes: PathLessonNode[] = nodeSpecs.map((spec) => {
        const nodeId = `${unitId}-l-${spec.lessonNumber}`;
        return {
          id: nodeId,
          sectionId,
          sectionNumber: sec.sectionNumber,
          unitId,
          unitNumber: bp.unitNumber,
          lessonNumber: spec.lessonNumber,
          kind: spec.kind,
          cefrBand: sec.cefrBand,
          titleEn: spec.titleEn,
          titleEs: spec.titleEs,
          subtitleEn: spec.subtitleEn,
          subtitleEs: spec.subtitleEs,
          xpReward: spec.xp,
          durationMin: spec.kind === 'chest' ? 4 : 6,
          focusSkill: skillEn,
          voiceScenarioPreset: scenarioId,
          sprintDayIndex: spec.sprintDayIndex,
          source: 'path',
          exercises: buildExercisesForNode(
            nodeId,
            sec.cefrBand,
            bp,
            scenarioId,
            personalObjective,
            spec.kind
          ),
        };
      });

      // Attach any custom lessons targeted at this section & unit 1
      const matchingCustom = customLessons
        .filter((cl) => cl.sectionId === sectionId && cl.unitId === unitId)
        .map((cl, idx) => ({
          ...cl,
          lessonNumber: baseNodes.length + idx + 1,
        }));

      // Fallback: if custom lesson matches section band and no unit specified, place on unit 1
      const fallbackBandCustom =
        bp.unitNumber === 1
          ? customLessons
              .filter(
                (cl) =>
                  cl.cefrBand === sec.cefrBand &&
                  !customLessons.some(
                    (other) => other.id === cl.id && other.sectionId === sectionId && other.unitId === unitId
                  ) &&
                  !sectionSpecs.some((s) => `sec-${s.sectionNumber}` === cl.sectionId && cl.unitId)
              )
              .map((cl, idx) => ({
                ...cl,
                sectionId,
                sectionNumber: sec.sectionNumber,
                unitId,
                unitNumber: 1,
                lessonNumber: baseNodes.length + matchingCustom.length + idx + 1,
              }))
          : [];

      return {
        id: unitId,
        sectionId,
        unitNumber: bp.unitNumber,
        cefrCode: bp.cefrCode,
        titleEn: bp.titleEn,
        titleEs: bp.titleEs,
        canDoEn: bp.canDoEn,
        canDoEs: bp.canDoEs,
        character: bp.character,
        guidebook,
        nodes: [...baseNodes, ...matchingCustom, ...fallbackBandCustom],
      };
    });

    return {
      id: sectionId,
      sectionNumber: sec.sectionNumber,
      cefrBand: sec.cefrBand,
      titleEn: sec.titleEn,
      titleEs: sec.titleEs,
      descriptionEn: sec.descriptionEn,
      descriptionEs: sec.descriptionEs,
      units,
    };
  });

  // Annotate preferred starting section for UI convenience via first unit/section selection
  void targetBand;
  return sections;
}

export function getDefaultSectionIdForBand(sections: PathSection[], targetLevel?: string): string {
  const band = normalizeCefrBand(targetLevel);
  if (band === 'A1' || band === 'A2') return sections[0]?.id || 'sec-1';
  if (band === 'B1') return sections[1]?.id || 'sec-2';
  if (band === 'B2') return sections[2]?.id || 'sec-3';
  return sections[3]?.id || 'sec-4';
}

export function findPathLessonById(
  sections: PathSection[],
  lessonId: string
): PathLessonNode | null {
  for (const sec of sections) {
    for (const unit of sec.units) {
      const found = unit.nodes.find((n) => n.id === lessonId);
      if (found) return found;
    }
  }
  return null;
}
