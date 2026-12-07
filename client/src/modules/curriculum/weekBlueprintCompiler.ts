import type { CefrBand } from './cefrTypes';
import {
  WEEKDAY_SCHEDULE,
  type PathExercise,
  type PathLessonNode,
  type PathSection,
  type PathUnit,
  type StudyGoalKey,
  type WeekdayKey,
} from './pathTypes';

export interface DailyPhraseSpec {
  phrase: string;
  phonetic: string;
  meaningEs: string;
  meaningEn: string;
}

export interface DailyContrastSpec {
  ruleTitleEn: string;
  ruleTitleEs: string;
  tipEn: string;
  tipEs: string;
  wrong: string;
  natural: string;
  distractors: [string, string];
}

export interface DailyUnitAuthorSpec {
  dayOfWeek: WeekdayKey;
  titleEn: string;
  titleEs: string;
  targetEn: string;
  targetEs: string;
  focusSkillEn: string;
  voiceScenarioPreset: string;
  character: 'teacher-ivan' | 'emma';
  phrases: [DailyPhraseSpec, DailyPhraseSpec, DailyPhraseSpec, DailyPhraseSpec];
  contrasts: [DailyContrastSpec, DailyContrastSpec];
  buildSentence: {
    words: string[];
    distractor: string;
    contextEn: string;
    contextEs: string;
  };
  speakingPrompt: {
    scenarioEn: string;
    scenarioEs: string;
    modelAnswer: string;
    targetPhrases: [string, string];
  };
}

export interface WeeklySectionAuthorSpec {
  weekNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  cefrBand: CefrBand;
  titleEn: string;
  titleEs: string;
  milestoneEn: string;
  milestoneEs: string;
  days: [
    DailyUnitAuthorSpec,
    DailyUnitAuthorSpec,
    DailyUnitAuthorSpec,
    DailyUnitAuthorSpec,
    DailyUnitAuthorSpec,
  ];
}

export interface CompactDaySeed {
  dayOfWeek: WeekdayKey;
  titleEn: string;
  titleEs: string;
  targetEn: string;
  targetEs: string;
  focusSkillEn: string;
  voiceScenarioPreset: string;
  character: 'teacher-ivan' | 'emma';
  phrases: [
    [string, string, string, string],
    [string, string, string, string],
    [string, string, string, string],
    [string, string, string, string],
  ];
  rule1: [string, string, string, string, string, string, string, string];
  rule2: [string, string, string, string, string, string, string, string];
  build: [string[], string, string, string];
  speak: [string, string, string, [string, string]];
}

export function makeDay(s: CompactDaySeed): DailyUnitAuthorSpec {
  const toPhrase = ([phrase, phonetic, meaningEs, meaningEn]: [string, string, string, string]) => ({
    phrase,
    phonetic,
    meaningEs,
    meaningEn,
  });
  return {
    dayOfWeek: s.dayOfWeek,
    titleEn: s.titleEn,
    titleEs: s.titleEs,
    targetEn: s.targetEn,
    targetEs: s.targetEs,
    focusSkillEn: s.focusSkillEn,
    voiceScenarioPreset: s.voiceScenarioPreset,
    character: s.character,
    phrases: [
      toPhrase(s.phrases[0]),
      toPhrase(s.phrases[1]),
      toPhrase(s.phrases[2]),
      toPhrase(s.phrases[3]),
    ],
    contrasts: [
      {
        ruleTitleEn: s.rule1[0],
        ruleTitleEs: s.rule1[1],
        tipEn: s.rule1[2],
        tipEs: s.rule1[3],
        wrong: s.rule1[4],
        natural: s.rule1[5],
        distractors: [s.rule1[6], s.rule1[7]],
      },
      {
        ruleTitleEn: s.rule2[0],
        ruleTitleEs: s.rule2[1],
        tipEn: s.rule2[2],
        tipEs: s.rule2[3],
        wrong: s.rule2[4],
        natural: s.rule2[5],
        distractors: [s.rule2[6], s.rule2[7]],
      },
    ],
    buildSentence: {
      words: s.build[0],
      distractor: s.build[1],
      contextEn: s.build[2],
      contextEs: s.build[3],
    },
    speakingPrompt: {
      scenarioEn: s.speak[0],
      scenarioEs: s.speak[1],
      modelAnswer: s.speak[2],
      targetPhrases: s.speak[3],
    },
  };
}

function deterministicSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const copy = [...items];
  let seed = deterministicSeed(seedStr);
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function sanitizeInnerQuotes(text: string): string {
  return (text || '').replace(/"/g, "'").trim();
}

function compileContrastOptions(contrast: DailyContrastSpec, seedKey: string): string[] {
  const unique = Array.from(
    new Set([contrast.natural, contrast.wrong, contrast.distractors[0], contrast.distractors[1]])
  );
  return deterministicShuffle(unique, seedKey);
}

/**
 * Compiles 8 authored weekly sections × 5 daily Monday–Friday units (= 40 structured units per objective)
 * with unique daily learning targets, progressive nodes, guidebook cards, zero duplicate prompts/answers,
 * neutral LATAM Spanish (tuteo), and exclusive Teacher Ivan / Emma voice support.
 */
export function compileEightWeekGoalTrack(
  goalKey: StudyGoalKey,
  weeks: WeeklySectionAuthorSpec[]
): PathSection[] {
  if (weeks.length !== 8) {
    throw new Error(`Goal ${goalKey} must define exactly 8 weekly sections (received ${weeks.length}).`);
  }

  return weeks.map((weekSpec) => {
    const sectionId = `week-${weekSpec.weekNumber}`;

    const units: PathUnit[] = WEEKDAY_SCHEDULE.map((weekdayMeta, dayIdx) => {
      const daySpec =
        weekSpec.days.find((d) => d.dayOfWeek === weekdayMeta.dayOfWeek) ||
        weekSpec.days[dayIdx];

      const unitId = `${sectionId}-${weekdayMeta.slug}`;
      const cefrCode = `${weekSpec.cefrBand}.${weekdayMeta.unitNumber}`;
      const [p0, p1, p2, p3] = daySpec.phrases;
      const [c0, c1] = daySpec.contrasts;

      const node1Id = `${goalKey}-${unitId}-n-1-foundation`;
      const node2Id = `${goalKey}-${unitId}-n-2-collocations`;
      const node3Id = `${goalKey}-${unitId}-n-3-simulation`;

      const wordBankItems = deterministicShuffle(
        [...daySpec.buildSentence.words, daySpec.buildSentence.distractor],
        `${node1Id}-wb`
      );
      const phraseOptionsA = deterministicShuffle(
        [p0.phrase, p1.phrase, p2.phrase, p3.phrase],
        `${node1Id}-p0`
      );
      const phraseOptionsB = deterministicShuffle(
        [p2.phrase, p0.phrase, p1.phrase, p3.phrase],
        `${node2Id}-p2`
      );
      const phraseOptionsC = deterministicShuffle(
        [p3.phrase, p0.phrase, p1.phrase, p2.phrase],
        `${node3Id}-p3`
      );

      const foundationExercises: PathExercise[] = [
        {
          id: `${node1Id}-ex-1`,
          type: 'multiple_choice',
          promptEn: `Which sentence sounds most natural for ${sanitizeInnerQuotes(daySpec.titleEn.toLowerCase())}? Focus: ${sanitizeInnerQuotes(c0.ruleTitleEn)}.`,
          promptEs: `¿Qué oración suena más natural en ${sanitizeInnerQuotes(daySpec.titleEs.toLowerCase())}? Enfoque: ${sanitizeInnerQuotes(c0.ruleTitleEs)}.`,
          audioText: c0.natural,
          options: compileContrastOptions(c0, `${node1Id}-c0`),
          correctAnswer: c0.natural,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `${sanitizeInnerQuotes(c0.tipEn)} Avoid "${sanitizeInnerQuotes(c0.wrong)}".`,
          explanationEs: `${sanitizeInnerQuotes(c0.tipEs)} Evita decir "${sanitizeInnerQuotes(c0.wrong)}".`,
        },
        {
          id: `${node1Id}-ex-2`,
          type: 'word_bank',
          promptEn: `Arrange the words for ${sanitizeInnerQuotes(daySpec.titleEn.toLowerCase())}: ${sanitizeInnerQuotes(daySpec.buildSentence.contextEn)}`,
          promptEs: `Ordena las palabras para ${sanitizeInnerQuotes(daySpec.titleEs.toLowerCase())}: ${sanitizeInnerQuotes(daySpec.buildSentence.contextEs)}`,
          audioText: daySpec.buildSentence.words.join(' '),
          wordBank: wordBankItems,
          correctWords: daySpec.buildSentence.words,
          correctAnswer: daySpec.buildSentence.words.join(' '),
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Natural word order here is "${sanitizeInnerQuotes(daySpec.buildSentence.words.join(' '))}".`,
          explanationEs: `El orden natural en inglés es "${sanitizeInnerQuotes(daySpec.buildSentence.words.join(' '))}".`,
        },
        {
          id: `${node1Id}-ex-3`,
          type: 'multiple_choice',
          promptEn: `Choose the natural phrase for "${sanitizeInnerQuotes(p0.meaningEn)}" in ${sanitizeInnerQuotes(daySpec.titleEn.toLowerCase())}:`,
          promptEs: `Elige la expresión natural para "${sanitizeInnerQuotes(p0.meaningEs)}" en ${sanitizeInnerQuotes(daySpec.titleEs.toLowerCase())}:`,
          audioText: p0.phrase,
          options: phraseOptionsA,
          correctAnswer: p0.phrase,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `"${sanitizeInnerQuotes(p0.phrase)}" means "${sanitizeInnerQuotes(p0.meaningEn)}" and sounds natural right away.`,
          explanationEs: `"${sanitizeInnerQuotes(p0.phrase)}" equivale a "${sanitizeInnerQuotes(p0.meaningEs)}" y suena natural al hablar.`,
        },
      ];

      const collocationExercises: PathExercise[] = [
        {
          id: `${node2Id}-ex-1`,
          type: 'matching_pairs',
          promptEn: `Match each key expression from ${sanitizeInnerQuotes(daySpec.titleEn.toLowerCase())} with its meaning:`,
          promptEs: `Conecta cada expresión clave de ${sanitizeInnerQuotes(daySpec.titleEs.toLowerCase())} con su significado:`,
          pairs: [
            { left: p0.phrase, right: p0.meaningEs },
            { left: p1.phrase, right: p1.meaningEs },
            { left: p2.phrase, right: p2.meaningEs },
            { left: p3.phrase, right: p3.meaningEs },
          ],
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: 'Linking high-value chunks helps you recall whole phrases instead of translating word by word.',
          explanationEs: 'Conectar bloques completos te permite hablar sin traducir palabra por palabra.',
        },
        {
          id: `${node2Id}-ex-2`,
          type: 'multiple_choice',
          promptEn: `How would you say "${sanitizeInnerQuotes(c1.wrong)}" more naturally in ${sanitizeInnerQuotes(daySpec.titleEn.toLowerCase())}?`,
          promptEs: `¿Cómo dirías "${sanitizeInnerQuotes(c1.wrong)}" de forma más natural en ${sanitizeInnerQuotes(daySpec.titleEs.toLowerCase())}?`,
          audioText: c1.natural,
          options: compileContrastOptions(c1, `${node2Id}-c1`),
          correctAnswer: c1.natural,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `${sanitizeInnerQuotes(c1.tipEn)}`,
          explanationEs: `${sanitizeInnerQuotes(c1.tipEs)}`,
        },
        {
          id: `${node2Id}-ex-3`,
          type: 'multiple_choice',
          promptEn: `Which expression best fits "${sanitizeInnerQuotes(p2.meaningEn)}" in ${sanitizeInnerQuotes(daySpec.titleEn.toLowerCase())}?`,
          promptEs: `¿Qué expresión encaja mejor para "${sanitizeInnerQuotes(p2.meaningEs)}" en ${sanitizeInnerQuotes(daySpec.titleEs.toLowerCase())}?`,
          audioText: p2.phrase,
          options: phraseOptionsB,
          correctAnswer: p2.phrase,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Use "${sanitizeInnerQuotes(p2.phrase)}" whenever you want to express "${sanitizeInnerQuotes(p2.meaningEn)}".`,
          explanationEs: `Usa "${sanitizeInnerQuotes(p2.phrase)}" para expresar "${sanitizeInnerQuotes(p2.meaningEs)}" con precisión.`,
        },
      ];

      const simulationExercises: PathExercise[] = [
        {
          id: `${node3Id}-ex-1`,
          type: 'multiple_choice',
          promptEn: `Pick the most natural phrase meaning "${sanitizeInnerQuotes(p3.meaningEn)}" for ${sanitizeInnerQuotes(daySpec.titleEn.toLowerCase())}:`,
          promptEs: `Elige la frase más natural que significa "${sanitizeInnerQuotes(p3.meaningEs)}" para ${sanitizeInnerQuotes(daySpec.titleEs.toLowerCase())}:`,
          audioText: p3.phrase,
          options: phraseOptionsC,
          correctAnswer: p3.phrase,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `"${sanitizeInnerQuotes(p3.phrase)}" fits naturally when your interlocutor expects "${sanitizeInnerQuotes(p3.meaningEn)}".`,
          explanationEs: `"${sanitizeInnerQuotes(p3.phrase)}" suena fluido y natural cuando buscas decir "${sanitizeInnerQuotes(p3.meaningEs)}".`,
        },
        {
          id: `${node3Id}-ex-2`,
          type: 'speaking_recast',
          promptEn: sanitizeInnerQuotes(daySpec.speakingPrompt.scenarioEn),
          promptEs: sanitizeInnerQuotes(daySpec.speakingPrompt.scenarioEs),
          audioText: daySpec.speakingPrompt.modelAnswer,
          speakingTargetPhrases: daySpec.speakingPrompt.targetPhrases,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn:
            'Speak directly with your live tutor, review your clarity and phrasing score, and refine your response.',
          explanationEs:
            'Practica en vivo con tu tutor, revisa tu evaluación oral y perfecciona tus frases al instante.',
        },
      ];

      const targetVocab = daySpec.phrases.map((p) => p.phrase);
      const targetGrammar = [c0.ruleTitleEn, c1.ruleTitleEn];

      const nodes: PathLessonNode[] = [
        {
          id: node1Id,
          goalKey,
          sectionId,
          sectionNumber: weekSpec.weekNumber,
          weekNumber: weekSpec.weekNumber,
          unitId,
          unitNumber: weekdayMeta.unitNumber,
          dayOfWeek: weekdayMeta.dayOfWeek,
          dayLabelEn: weekdayMeta.dayLabelEn,
          dayLabelEs: weekdayMeta.dayLabelEs,
          lessonNumber: 1,
          pedagogicalRole: 'foundation',
          kind: 'lesson',
          cefrBand: weekSpec.cefrBand,
          titleEn: `${daySpec.titleEn} — Patterns`,
          titleEs: `${daySpec.titleEs} — Base`,
          subtitleEn: `Anchor ${weekdayMeta.dayLabelEn} structures and build clear word order`,
          subtitleEs: `Fija las estructuras del ${weekdayMeta.dayLabelEs.toLowerCase()} y arma frases claras`,
          xpReward: 25,
          durationMin: 5,
          focusSkill: daySpec.focusSkillEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          targetVocabulary: targetVocab,
          targetGrammar,
          exercises: foundationExercises,
          source: 'path',
        },
        {
          id: node2Id,
          goalKey,
          sectionId,
          sectionNumber: weekSpec.weekNumber,
          weekNumber: weekSpec.weekNumber,
          unitId,
          unitNumber: weekdayMeta.unitNumber,
          dayOfWeek: weekdayMeta.dayOfWeek,
          dayLabelEn: weekdayMeta.dayLabelEn,
          dayLabelEs: weekdayMeta.dayLabelEs,
          lessonNumber: 2,
          pedagogicalRole: 'collocations',
          kind: 'lesson',
          cefrBand: weekSpec.cefrBand,
          titleEn: `${daySpec.titleEn} — Expressions`,
          titleEs: `${daySpec.titleEs} — Precisión`,
          subtitleEn: `Eliminate stiff translations and sharpen natural collocations`,
          subtitleEs: `Reemplaza calcos del español por expresiones naturales`,
          xpReward: 30,
          durationMin: 6,
          focusSkill: daySpec.focusSkillEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          targetVocabulary: targetVocab,
          targetGrammar,
          exercises: collocationExercises,
          source: 'path',
        },
        {
          id: node3Id,
          goalKey,
          sectionId,
          sectionNumber: weekSpec.weekNumber,
          weekNumber: weekSpec.weekNumber,
          unitId,
          unitNumber: weekdayMeta.unitNumber,
          dayOfWeek: weekdayMeta.dayOfWeek,
          dayLabelEn: weekdayMeta.dayLabelEn,
          dayLabelEs: weekdayMeta.dayLabelEs,
          lessonNumber: 3,
          pedagogicalRole: 'simulation',
          kind: 'review',
          cefrBand: weekSpec.cefrBand,
          titleEn: `${daySpec.titleEn} — Live Speak`,
          titleEs: `${daySpec.titleEs} — Práctica Oral`,
          subtitleEn: `Deliver today's ${weekdayMeta.dayLabelEn} speaking target with instant correction`,
          subtitleEs: `Cumple el objetivo oral del ${weekdayMeta.dayLabelEs.toLowerCase()} con corrección natural`,
          xpReward: 40,
          durationMin: 7,
          focusSkill: daySpec.focusSkillEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          targetVocabulary: targetVocab,
          targetGrammar,
          exercises: simulationExercises,
          source: 'path',
        },
      ];

      return {
        id: unitId,
        sectionId,
        weekNumber: weekSpec.weekNumber,
        unitNumber: weekdayMeta.unitNumber,
        dayOfWeek: weekdayMeta.dayOfWeek,
        dayLabelEn: weekdayMeta.dayLabelEn,
        dayLabelEs: weekdayMeta.dayLabelEs,
        shortDayEn: weekdayMeta.shortDayEn,
        shortDayEs: weekdayMeta.shortDayEs,
        cefrCode,
        cefrBand: weekSpec.cefrBand,
        titleEn: daySpec.titleEn,
        titleEs: daySpec.titleEs,
        canDoEn: daySpec.targetEn,
        canDoEs: daySpec.targetEs,
        character: daySpec.character,
        guidebook: {
          keyPhrases: daySpec.phrases,
          grammarTips: [
            {
              titleEn: c0.ruleTitleEn,
              titleEs: c0.ruleTitleEs,
              bodyEn: c0.tipEn,
              bodyEs: c0.tipEs,
              wrongExample: c0.wrong,
              naturalExample: c0.natural,
            },
            {
              titleEn: c1.ruleTitleEn,
              titleEs: c1.ruleTitleEs,
              bodyEn: c1.tipEn,
              bodyEs: c1.tipEs,
              wrongExample: c1.wrong,
              naturalExample: c1.natural,
            },
          ],
        },
        nodes,
      };
    });

    return {
      id: sectionId,
      goalKey,
      sectionNumber: weekSpec.weekNumber,
      weekNumber: weekSpec.weekNumber,
      cefrBand: weekSpec.cefrBand,
      titleEn: `Week ${weekSpec.weekNumber}: ${weekSpec.titleEn}`,
      titleEs: `Semana ${weekSpec.weekNumber}: ${weekSpec.titleEs}`,
      descriptionEn: weekSpec.milestoneEn,
      descriptionEs: weekSpec.milestoneEs,
      milestoneEn: weekSpec.milestoneEn,
      milestoneEs: weekSpec.milestoneEs,
      units,
    };
  });
}
