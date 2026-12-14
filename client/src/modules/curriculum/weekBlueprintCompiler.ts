import type { CefrBand } from './cefrTypes';
import {
  WEEKDAY_SCHEDULE,
  type LessonDialogueTurn,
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
  situationEn?: string;
  situationEs?: string;
  oralObjectiveEn?: string;
  oralObjectiveEs?: string;
  miniDialogue?: LessonDialogueTurn[];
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
  situation?: [string, string];
  oralObjective?: [string, string];
  dialogue?: Array<['tutor' | 'learner', string]>;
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
    ...(s.situation ? { situationEn: s.situation[0], situationEs: s.situation[1] } : {}),
    ...(s.oralObjective ? { oralObjectiveEn: s.oralObjective[0], oralObjectiveEs: s.oralObjective[1] } : {}),
    ...(s.dialogue
      ? { miniDialogue: s.dialogue.map(([speaker, textEn]) => ({ speaker, textEn })) }
      : {}),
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
  return humanizeText(text).replace(/"/g, "'").trim();
}

export function humanizeText(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/(\d)[\u2014\u2013](\d)/g, '$1-$2')
    .replace(/\s*[\u2014\u2013]\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function buildDistinctOptions(
  correct: string,
  preferred: string[],
  fallbacks: string[],
  seedKey: string
): string[] {
  const cleanCorrect = humanizeText(correct);
  const pool: string[] = [cleanCorrect];
  const seen = new Set([cleanCorrect.toLowerCase()]);

  for (const cand of [...preferred, ...fallbacks]) {
    const clean = humanizeText(cand);
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      pool.push(clean);
      if (pool.length === 4) break;
    }
  }
  return deterministicShuffle(pool, seedKey);
}

function splitModelAnswerIntoChunks(sentence: string): string[] {
  const clean = humanizeText(sentence);
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= 5) return words;

  const targetChunks = words.length >= 15 ? 5 : 4;
  const maxWordsPerChunk = Math.max(2, Math.ceil(words.length / targetChunks));
  const chunks: string[] = [];
  let bucket: string[] = [];

  for (let i = 0; i < words.length; i++) {
    bucket.push(words[i]);
    const endsClause = /[,;.!?]$/.test(words[i]);
    const isLast = i === words.length - 1;
    const remaining = words.length - 1 - i;

    if (
      !isLast &&
      chunks.length < targetChunks - 1 &&
      ((endsClause && bucket.length >= 2) || bucket.length >= maxWordsPerChunk) &&
      remaining >= 2
    ) {
      chunks.push(bucket.join(' '));
      bucket = [];
    }
  }
  if (bucket.length > 0) {
    chunks.push(bucket.join(' '));
  }
  return chunks;
}

function compileContrastOptions(contrast: DailyContrastSpec, seedKey: string): string[] {
  return buildDistinctOptions(
    contrast.natural,
    [contrast.wrong, contrast.distractors[0], contrast.distractors[1]],
    [],
    seedKey
  );
}

/**
 * Compiles 8 authored weekly sections x 5 daily Monday to Friday units (= 40 units per goal),
 * with 5 progressive lessons per day (200 lessons per goal) and 5 distinct exercises per lesson.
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
      const rawDaySpec =
        weekSpec.days.find((d) => d.dayOfWeek === weekdayMeta.dayOfWeek) ||
        weekSpec.days[dayIdx];
      const siblingDay = weekSpec.days[(dayIdx + 1) % weekSpec.days.length];
      const siblingDay2 = weekSpec.days[(dayIdx + 2) % weekSpec.days.length];

      const daySpec: DailyUnitAuthorSpec = {
        ...rawDaySpec,
        titleEn: humanizeText(rawDaySpec.titleEn),
        titleEs: humanizeText(rawDaySpec.titleEs),
        targetEn: humanizeText(rawDaySpec.targetEn),
        targetEs: humanizeText(rawDaySpec.targetEs),
        phrases: [
          {
            ...rawDaySpec.phrases[0],
            phrase: humanizeText(rawDaySpec.phrases[0].phrase),
            meaningEs: humanizeText(rawDaySpec.phrases[0].meaningEs),
            meaningEn: humanizeText(rawDaySpec.phrases[0].meaningEn),
          },
          {
            ...rawDaySpec.phrases[1],
            phrase: humanizeText(rawDaySpec.phrases[1].phrase),
            meaningEs: humanizeText(rawDaySpec.phrases[1].meaningEs),
            meaningEn: humanizeText(rawDaySpec.phrases[1].meaningEn),
          },
          {
            ...rawDaySpec.phrases[2],
            phrase: humanizeText(rawDaySpec.phrases[2].phrase),
            meaningEs: humanizeText(rawDaySpec.phrases[2].meaningEs),
            meaningEn: humanizeText(rawDaySpec.phrases[2].meaningEn),
          },
          {
            ...rawDaySpec.phrases[3],
            phrase: humanizeText(rawDaySpec.phrases[3].phrase),
            meaningEs: humanizeText(rawDaySpec.phrases[3].meaningEs),
            meaningEn: humanizeText(rawDaySpec.phrases[3].meaningEn),
          },
        ],
        contrasts: [
          {
            ruleTitleEn: humanizeText(rawDaySpec.contrasts[0].ruleTitleEn),
            ruleTitleEs: humanizeText(rawDaySpec.contrasts[0].ruleTitleEs),
            tipEn: humanizeText(rawDaySpec.contrasts[0].tipEn),
            tipEs: humanizeText(rawDaySpec.contrasts[0].tipEs),
            wrong: humanizeText(rawDaySpec.contrasts[0].wrong),
            natural: humanizeText(rawDaySpec.contrasts[0].natural),
            distractors: [
              humanizeText(rawDaySpec.contrasts[0].distractors[0]),
              humanizeText(rawDaySpec.contrasts[0].distractors[1]),
            ],
          },
          {
            ruleTitleEn: humanizeText(rawDaySpec.contrasts[1].ruleTitleEn),
            ruleTitleEs: humanizeText(rawDaySpec.contrasts[1].ruleTitleEs),
            tipEn: humanizeText(rawDaySpec.contrasts[1].tipEn),
            tipEs: humanizeText(rawDaySpec.contrasts[1].tipEs),
            wrong: humanizeText(rawDaySpec.contrasts[1].wrong),
            natural: humanizeText(rawDaySpec.contrasts[1].natural),
            distractors: [
              humanizeText(rawDaySpec.contrasts[1].distractors[0]),
              humanizeText(rawDaySpec.contrasts[1].distractors[1]),
            ],
          },
        ],
        buildSentence: {
          words: rawDaySpec.buildSentence.words.map((w) => humanizeText(w)),
          distractor: humanizeText(rawDaySpec.buildSentence.distractor),
          contextEn: humanizeText(rawDaySpec.buildSentence.contextEn),
          contextEs: humanizeText(rawDaySpec.buildSentence.contextEs),
        },
        speakingPrompt: {
          scenarioEn: humanizeText(rawDaySpec.speakingPrompt.scenarioEn),
          scenarioEs: humanizeText(rawDaySpec.speakingPrompt.scenarioEs),
          modelAnswer: humanizeText(rawDaySpec.speakingPrompt.modelAnswer),
          targetPhrases: [
            humanizeText(rawDaySpec.speakingPrompt.targetPhrases[0]),
            humanizeText(rawDaySpec.speakingPrompt.targetPhrases[1]),
          ],
        },
        ...(rawDaySpec.situationEn ? { situationEn: humanizeText(rawDaySpec.situationEn) } : {}),
        ...(rawDaySpec.situationEs ? { situationEs: humanizeText(rawDaySpec.situationEs) } : {}),
        ...(rawDaySpec.oralObjectiveEn ? { oralObjectiveEn: humanizeText(rawDaySpec.oralObjectiveEn) } : {}),
        ...(rawDaySpec.oralObjectiveEs ? { oralObjectiveEs: humanizeText(rawDaySpec.oralObjectiveEs) } : {}),
        ...(rawDaySpec.miniDialogue && rawDaySpec.miniDialogue.length > 0
          ? {
              miniDialogue: rawDaySpec.miniDialogue.map((turn) => ({
                speaker: turn.speaker,
                textEn: humanizeText(turn.textEn),
              })),
            }
          : {}),
      };

      const unitId = `${sectionId}-${weekdayMeta.slug}`;
      const cefrCode = `${weekSpec.cefrBand}.${weekdayMeta.unitNumber}`;
      const [p0, p1, p2, p3] = daySpec.phrases;
      const [c0, c1] = daySpec.contrasts;
      const buildSentenceText = daySpec.buildSentence.words.join(' ');
      const modelAnswerChunks = splitModelAnswerIntoChunks(daySpec.speakingPrompt.modelAnswer);
      const modelAnswerJoined = modelAnswerChunks.join(' ');

      const sibPhrases = siblingDay.phrases.map((p) => p.phrase);
      const sibMeaningsEn = siblingDay.phrases.map((p) => p.meaningEn);
      const sibMeaningsEs = siblingDay.phrases.map((p) => p.meaningEs);
      const sibTipsEn = [
        siblingDay.contrasts[0].tipEn,
        siblingDay.contrasts[1].tipEn,
        siblingDay2.contrasts[0].tipEn,
        siblingDay2.contrasts[1].tipEn,
      ];
      const sibTipsEs = [
        siblingDay.contrasts[0].tipEs,
        siblingDay.contrasts[1].tipEs,
        siblingDay2.contrasts[0].tipEs,
        siblingDay2.contrasts[1].tipEs,
      ];
      const sibRuleTitlesEn = [
        siblingDay.contrasts[0].ruleTitleEn,
        siblingDay.contrasts[1].ruleTitleEn,
        siblingDay2.contrasts[0].ruleTitleEn,
        siblingDay2.contrasts[1].ruleTitleEn,
      ];
      const sibRuleTitlesEs = [
        siblingDay.contrasts[0].ruleTitleEs,
        siblingDay.contrasts[1].ruleTitleEs,
        siblingDay2.contrasts[0].ruleTitleEs,
        siblingDay2.contrasts[1].ruleTitleEs,
      ];

      const node1Id = `${goalKey}-${unitId}-n-1-foundation`;
      const node2Id = `${goalKey}-${unitId}-n-2-collocations`;
      const node3Id = `${goalKey}-${unitId}-n-3-applied`;
      const node4Id = `${goalKey}-${unitId}-n-4-production`;
      const node5Id = `${goalKey}-${unitId}-n-5-simulation`;

      const titleLowerEn = sanitizeInnerQuotes(daySpec.titleEn.toLowerCase());
      const titleLowerEs = sanitizeInnerQuotes(daySpec.titleEs.toLowerCase());

      const wordBankItems = deterministicShuffle(
        [...daySpec.buildSentence.words, daySpec.buildSentence.distractor],
        `${node1Id}-wb`
      );
      const distractorChunk =
        [
          humanizeText(siblingDay.phrases[0].phrase),
          humanizeText(siblingDay.phrases[1].phrase),
          'in every case',
          'just in case',
        ].find((cand) => !modelAnswerChunks.some((ch) => ch.toLowerCase() === cand.toLowerCase())) ||
        'in any way';
      const flowWordBankItems = deterministicShuffle(
        [...modelAnswerChunks, distractorChunk],
        `${node4Id}-wb`
      );

      // Lesson 1: 5 exercises (MC contrast, word bank, MC phrase p0, MC phrase p1, MC trap c0)
      const lesson1Exercises: PathExercise[] = [
        {
          id: `${node1Id}-ex-1`,
          type: 'multiple_choice',
          promptEn: `Which sentence fits ${titleLowerEn} best? Hint: ${sanitizeInnerQuotes(c0.ruleTitleEn)}.`,
          promptEs: `¿Cuál de estas oraciones suena más natural en ${titleLowerEs}? Pista: ${sanitizeInnerQuotes(c0.ruleTitleEs)}.`,
          audioText: c0.natural,
          options: compileContrastOptions(c0, `${node1Id}-c0`),
          correctAnswer: c0.natural,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `${sanitizeInnerQuotes(c0.tipEn)} Skip '${sanitizeInnerQuotes(c0.wrong)}'.`,
          explanationEs: `${sanitizeInnerQuotes(c0.tipEs)} Mejor evita decir '${sanitizeInnerQuotes(c0.wrong)}'.`,
        },
        {
          id: `${node1Id}-ex-2`,
          type: 'word_bank',
          promptEn: `Put these words in natural order: ${sanitizeInnerQuotes(daySpec.buildSentence.contextEn)}.`,
          promptEs: `Ordena estas palabras para decirlo en inglés: ${sanitizeInnerQuotes(daySpec.buildSentence.contextEs)}.`,
          audioText: buildSentenceText,
          wordBank: wordBankItems,
          correctWords: daySpec.buildSentence.words,
          correctAnswer: buildSentenceText,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Read it aloud once: '${sanitizeInnerQuotes(buildSentenceText)}'.`,
          explanationEs: `Léelo en voz alta una vez: '${sanitizeInnerQuotes(buildSentenceText)}'.`,
        },
        {
          id: `${node1Id}-ex-3`,
          type: 'multiple_choice',
          promptEn: `In ${titleLowerEn}, which phrase means "${sanitizeInnerQuotes(p0.meaningEn)}"?`,
          promptEs: `En ${titleLowerEs}, ¿qué expresión significa "${sanitizeInnerQuotes(p0.meaningEs)}"?`,
          audioText: p0.phrase,
          options: buildDistinctOptions(p0.phrase, [p1.phrase, p2.phrase, p3.phrase], sibPhrases, `${node1Id}-p0`),
          correctAnswer: p0.phrase,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `'${sanitizeInnerQuotes(p0.phrase)}' means '${sanitizeInnerQuotes(p0.meaningEn)}' in everyday English.`,
          explanationEs: `Usa '${sanitizeInnerQuotes(p0.phrase)}' cuando quieras decir '${sanitizeInnerQuotes(p0.meaningEs)}' al conversar.`,
        },
        {
          id: `${node1Id}-ex-4`,
          type: 'multiple_choice',
          promptEn: `Pick the English expression for "${sanitizeInnerQuotes(p1.meaningEn)}" during ${titleLowerEn}.`,
          promptEs: `Elige la frase en inglés para "${sanitizeInnerQuotes(p1.meaningEs)}" en ${titleLowerEs}.`,
          audioText: p1.phrase,
          options: buildDistinctOptions(p1.phrase, [p0.phrase, p2.phrase, p3.phrase], sibPhrases, `${node1Id}-p1`),
          correctAnswer: p1.phrase,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `'${sanitizeInnerQuotes(p1.phrase)}' carries the meaning '${sanitizeInnerQuotes(p1.meaningEn)}' clearly.`,
          explanationEs: `Dilo como '${sanitizeInnerQuotes(p1.phrase)}' para expresar '${sanitizeInnerQuotes(p1.meaningEs)}' de forma directa.`,
        },
        {
          id: `${node1Id}-ex-5`,
          type: 'multiple_choice',
          promptEn: `Spot the literal Spanish slip in ${titleLowerEn}. Which line sounds awkward?`,
          promptEs: `Detecta el calco del español en ${titleLowerEs}. ¿Qué oración suena forzada?`,
          audioText: c0.natural,
          options: buildDistinctOptions(
            c0.wrong,
            [c0.natural, c1.natural, buildSentenceText],
            [siblingDay.contrasts[0].natural, siblingDay.contrasts[1].natural],
            `${node1Id}-trap0`
          ),
          correctAnswer: c0.wrong,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Say '${sanitizeInnerQuotes(c0.natural)}' instead of '${sanitizeInnerQuotes(c0.wrong)}'. ${sanitizeInnerQuotes(c0.tipEn)}`,
          explanationEs: `Cambia '${sanitizeInnerQuotes(c0.wrong)}' por '${sanitizeInnerQuotes(c0.natural)}'. ${sanitizeInnerQuotes(c0.tipEs)}`,
        },
      ];

      // Lesson 2: 5 exercises (matching p->meaningEs, MC c1, MC p2, MC p3, MC p0->meaningEn)
      const lesson2Exercises: PathExercise[] = [
        {
          id: `${node2Id}-ex-1`,
          type: 'matching_pairs',
          promptEn: `Match each phrase from ${titleLowerEn} with its Spanish meaning.`,
          promptEs: `Conecta cada frase de ${titleLowerEs} con su sentido en español.`,
          pairs: [
            { left: p0.phrase, right: p0.meaningEs },
            { left: p1.phrase, right: p1.meaningEs },
            { left: p2.phrase, right: p2.meaningEs },
            { left: p3.phrase, right: p3.meaningEs },
          ],
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: 'Storing whole chunks makes your replies faster because you do not build them word by word.',
          explanationEs: 'Guardar bloques completos te ayuda a responder más rápido sin traducir palabra por palabra.',
        },
        {
          id: `${node2Id}-ex-2`,
          type: 'multiple_choice',
          promptEn: `How can you say "${sanitizeInnerQuotes(c1.wrong)}" so it sounds natural?`,
          promptEs: `¿Cómo corregirías "${sanitizeInnerQuotes(c1.wrong)}" para sonar natural al hablar?`,
          audioText: c1.natural,
          options: compileContrastOptions(c1, `${node2Id}-c1`),
          correctAnswer: c1.natural,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: sanitizeInnerQuotes(c1.tipEn),
          explanationEs: sanitizeInnerQuotes(c1.tipEs),
        },
        {
          id: `${node2Id}-ex-3`,
          type: 'multiple_choice',
          promptEn: `Which phrase would a native speaker use for "${sanitizeInnerQuotes(p2.meaningEn)}"?`,
          promptEs: `¿Qué frase usarías para decir "${sanitizeInnerQuotes(p2.meaningEs)}" en una charla real?`,
          audioText: p2.phrase,
          options: buildDistinctOptions(p2.phrase, [p0.phrase, p1.phrase, p3.phrase], sibPhrases, `${node2Id}-p2`),
          correctAnswer: p2.phrase,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `'${sanitizeInnerQuotes(p2.phrase)}' lets you express '${sanitizeInnerQuotes(p2.meaningEn)}' smoothly.`,
          explanationEs: `Con '${sanitizeInnerQuotes(p2.phrase)}' dices '${sanitizeInnerQuotes(p2.meaningEs)}' de forma directa.`,
        },
        {
          id: `${node2Id}-ex-4`,
          type: 'multiple_choice',
          promptEn: `Select the expression that matches "${sanitizeInnerQuotes(p3.meaningEn)}" in ${titleLowerEn}.`,
          promptEs: `Elige la expresión que corresponde a "${sanitizeInnerQuotes(p3.meaningEs)}" en ${titleLowerEs}.`,
          audioText: p3.phrase,
          options: buildDistinctOptions(p3.phrase, [p0.phrase, p1.phrase, p2.phrase], sibPhrases, `${node2Id}-p3`),
          correctAnswer: p3.phrase,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Keep '${sanitizeInnerQuotes(p3.phrase)}' handy whenever you mean '${sanitizeInnerQuotes(p3.meaningEn)}'.`,
          explanationEs: `Ten a mano '${sanitizeInnerQuotes(p3.phrase)}' para expresar '${sanitizeInnerQuotes(p3.meaningEs)}'.`,
        },
        {
          id: `${node2Id}-ex-5`,
          type: 'multiple_choice',
          promptEn: `Listen to "${sanitizeInnerQuotes(p0.phrase)}". What does it mean in context?`,
          promptEs: `Escucha "${sanitizeInnerQuotes(p0.phrase)}". ¿Qué significa en este contexto?`,
          audioText: p0.phrase,
          options: buildDistinctOptions(
            p0.meaningEn,
            [p1.meaningEn, p2.meaningEn, p3.meaningEn],
            sibMeaningsEn,
            `${node2Id}-m0`
          ),
          correctAnswer: p0.meaningEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `'${sanitizeInnerQuotes(p0.phrase)}' means '${sanitizeInnerQuotes(p0.meaningEn)}'.`,
          explanationEs: `'${sanitizeInnerQuotes(p0.phrase)}' equivale a '${sanitizeInnerQuotes(p0.meaningEs)}'.`,
        },
      ];

      // Lesson 3: 5 exercises (matching p->meaningEn, MC trap c1, MC p1->meaningEn, MC tip c0, MC tip c1)
      const lesson3Exercises: PathExercise[] = [
        {
          id: `${node3Id}-ex-1`,
          type: 'matching_pairs',
          promptEn: `Pair each expression from ${titleLowerEn} with its English definition.`,
          promptEs: `Une cada expresión de ${titleLowerEs} con su definición en inglés.`,
          pairs: [
            { left: p0.phrase, right: p0.meaningEn },
            { left: p1.phrase, right: p1.meaningEn },
            { left: p2.phrase, right: p2.meaningEn },
            { left: p3.phrase, right: p3.meaningEn },
          ],
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: 'Connecting phrases directly in English helps you think in English faster.',
          explanationEs: 'Asociar expresiones directamente en inglés acelera tu fluidez al conversar.',
        },
        {
          id: `${node3Id}-ex-2`,
          type: 'multiple_choice',
          promptEn: `Catch the grammar slip in ${titleLowerEn}. Which sentence needs fixing?`,
          promptEs: `Encuentra el error en ${titleLowerEs}. ¿Qué oración conviene corregir?`,
          audioText: c1.natural,
          options: buildDistinctOptions(
            c1.wrong,
            [c1.natural, c0.natural, buildSentenceText],
            [siblingDay.contrasts[0].natural, siblingDay.contrasts[1].natural],
            `${node3Id}-trap1`
          ),
          correctAnswer: c1.wrong,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Better phrasing: '${sanitizeInnerQuotes(c1.natural)}'. ${sanitizeInnerQuotes(c1.tipEn)}`,
          explanationEs: `Versión natural: '${sanitizeInnerQuotes(c1.natural)}'. ${sanitizeInnerQuotes(c1.tipEs)}`,
        },
        {
          id: `${node3Id}-ex-3`,
          type: 'multiple_choice',
          promptEn: `When someone says "${sanitizeInnerQuotes(p1.phrase)}" in ${titleLowerEn}, what are they expressing?`,
          promptEs: `Si alguien dice "${sanitizeInnerQuotes(p1.phrase)}" en ${titleLowerEs}, ¿qué está comunicando?`,
          audioText: p1.phrase,
          options: buildDistinctOptions(
            p1.meaningEn,
            [p0.meaningEn, p2.meaningEn, p3.meaningEn],
            sibMeaningsEn,
            `${node3Id}-m1`
          ),
          correctAnswer: p1.meaningEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `'${sanitizeInnerQuotes(p1.phrase)}' means '${sanitizeInnerQuotes(p1.meaningEn)}'.`,
          explanationEs: `'${sanitizeInnerQuotes(p1.phrase)}' significa '${sanitizeInnerQuotes(p1.meaningEs)}'.`,
        },
        {
          id: `${node3Id}-ex-4`,
          type: 'multiple_choice',
          promptEn: `Why does "${sanitizeInnerQuotes(c0.natural)}" work better than saying '${sanitizeInnerQuotes(c0.wrong)}'?`,
          promptEs: `¿Por qué "${sanitizeInnerQuotes(c0.natural)}" funciona mejor que '${sanitizeInnerQuotes(c0.wrong)}'?`,
          audioText: c0.natural,
          options: buildDistinctOptions(c0.tipEn, [c1.tipEn, ...sibTipsEn], [], `${node3Id}-tip0`),
          correctAnswer: c0.tipEn,
          optionsEs: buildDistinctOptions(c0.tipEs, [c1.tipEs, ...sibTipsEs], [], `${node3Id}-tip0-es`),
          correctAnswerEs: humanizeText(c0.tipEs),
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: sanitizeInnerQuotes(c0.tipEn),
          explanationEs: sanitizeInnerQuotes(c0.tipEs),
        },
        {
          id: `${node3Id}-ex-5`,
          type: 'multiple_choice',
          promptEn: `What rule turns '${sanitizeInnerQuotes(c1.wrong)}' into "${sanitizeInnerQuotes(c1.natural)}"?`,
          promptEs: `¿Qué regla convierte '${sanitizeInnerQuotes(c1.wrong)}' en "${sanitizeInnerQuotes(c1.natural)}"?`,
          audioText: c1.natural,
          options: buildDistinctOptions(c1.tipEn, [c0.tipEn, ...sibTipsEn], [], `${node3Id}-tip1`),
          correctAnswer: c1.tipEn,
          optionsEs: buildDistinctOptions(c1.tipEs, [c0.tipEs, ...sibTipsEs], [], `${node3Id}-tip1-es`),
          correctAnswerEs: humanizeText(c1.tipEs),
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: sanitizeInnerQuotes(c1.tipEn),
          explanationEs: sanitizeInnerQuotes(c1.tipEs),
        },
      ];

      // Lesson 4: 5 exercises (matching cues->models, MC p2->meaningEn, MC p3->meaningEn, MC ruleTitle c0, word_bank modelAnswer)
      const ctxCue =
        humanizeText(daySpec.buildSentence.contextEn).toLowerCase() === c0.ruleTitleEn.toLowerCase() ||
        humanizeText(daySpec.buildSentence.contextEn).toLowerCase() === c1.ruleTitleEn.toLowerCase()
          ? `${daySpec.buildSentence.contextEn} (flow)`
          : daySpec.buildSentence.contextEn;
      const lesson4Exercises: PathExercise[] = [
        {
          id: `${node4Id}-ex-1`,
          type: 'matching_pairs',
          promptEn: `Match each speaking habit in ${titleLowerEn} with its clean English example.`,
          promptEs: `Conecta cada criterio práctico de ${titleLowerEs} con su ejemplo natural en inglés.`,
          pairs: [
            { left: c0.ruleTitleEn, right: c0.natural },
            { left: c1.ruleTitleEn, right: c1.natural },
            { left: ctxCue, right: buildSentenceText },
          ],
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: 'Pairing the rule directly with an example helps you spot mistakes before speaking.',
          explanationEs: 'Asociar la regla con una oración real te ayuda a corregirte antes de hablar.',
        },
        {
          id: `${node4Id}-ex-2`,
          type: 'multiple_choice',
          promptEn: `Hear "${sanitizeInnerQuotes(p2.phrase)}" and choose what it conveys in ${titleLowerEn}.`,
          promptEs: `Escucha "${sanitizeInnerQuotes(p2.phrase)}" y elige qué comunica en ${titleLowerEs}.`,
          audioText: p2.phrase,
          options: buildDistinctOptions(
            p2.meaningEn,
            [p0.meaningEn, p1.meaningEn, p3.meaningEn],
            sibMeaningsEn,
            `${node4Id}-m2`
          ),
          correctAnswer: p2.meaningEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `'${sanitizeInnerQuotes(p2.phrase)}' communicates '${sanitizeInnerQuotes(p2.meaningEn)}'.`,
          explanationEs: `'${sanitizeInnerQuotes(p2.phrase)}' expresa '${sanitizeInnerQuotes(p2.meaningEs)}'.`,
        },
        {
          id: `${node4Id}-ex-3`,
          type: 'multiple_choice',
          promptEn: `What idea does "${sanitizeInnerQuotes(p3.phrase)}" add in ${titleLowerEn}?`,
          promptEs: `¿Qué sentido aporta "${sanitizeInnerQuotes(p3.phrase)}" dentro de ${titleLowerEs}?`,
          audioText: p3.phrase,
          options: buildDistinctOptions(
            p3.meaningEn,
            [p0.meaningEn, p1.meaningEn, p2.meaningEn],
            sibMeaningsEn,
            `${node4Id}-m3`
          ),
          correctAnswer: p3.meaningEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Use '${sanitizeInnerQuotes(p3.phrase)}' when you mean '${sanitizeInnerQuotes(p3.meaningEn)}'.`,
          explanationEs: `Usa '${sanitizeInnerQuotes(p3.phrase)}' cuando quieras decir '${sanitizeInnerQuotes(p3.meaningEs)}'.`,
        },
        {
          id: `${node4Id}-ex-4`,
          type: 'multiple_choice',
          promptEn: `Which takeaway corrects "${sanitizeInnerQuotes(c0.wrong)}" for good?`,
          promptEs: `¿Qué hábito corrige de raíz la frase "${sanitizeInnerQuotes(c0.wrong)}"?`,
          audioText: c0.natural,
          options: buildDistinctOptions(
            c0.ruleTitleEn,
            [c1.ruleTitleEn, ...sibRuleTitlesEn],
            [],
            `${node4Id}-rt0`
          ),
          correctAnswer: c0.ruleTitleEn,
          optionsEs: buildDistinctOptions(
            c0.ruleTitleEs,
            [c1.ruleTitleEs, ...sibRuleTitlesEs],
            [],
            `${node4Id}-rt0-es`
          ),
          correctAnswerEs: humanizeText(c0.ruleTitleEs),
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `${sanitizeInnerQuotes(c0.ruleTitleEn)}: '${sanitizeInnerQuotes(c0.natural)}'.`,
          explanationEs: `${sanitizeInnerQuotes(c0.ruleTitleEs)}: '${sanitizeInnerQuotes(c0.natural)}'.`,
        },
        {
          id: `${node4Id}-ex-5`,
          type: 'word_bank',
          promptEn: `Build the sample answer for ${titleLowerEn}, leaving out the extra phrase.`,
          promptEs: `Arma la respuesta modelo de ${titleLowerEs} y deja fuera la frase sobrante.`,
          audioText: modelAnswerJoined,
          wordBank: flowWordBankItems,
          correctWords: modelAnswerChunks,
          correctAnswer: modelAnswerJoined,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Smooth flow: '${sanitizeInnerQuotes(modelAnswerJoined)}'.`,
          explanationEs: `Así fluye completa: '${sanitizeInnerQuotes(modelAnswerJoined)}'.`,
        },
      ];

      // Build dialogue response pairs when concrete mini-dialogue exists; otherwise phrase sound guide
      const dialogueResponsePairs: Array<{ left: string; right: string }> = [];
      if (daySpec.miniDialogue && daySpec.miniDialogue.length >= 2) {
        for (let i = 0; i < daySpec.miniDialogue.length - 1; i++) {
          if (daySpec.miniDialogue[i].speaker === 'tutor' && daySpec.miniDialogue[i + 1].speaker === 'learner') {
            dialogueResponsePairs.push({
              left: daySpec.miniDialogue[i].textEn,
              right: daySpec.miniDialogue[i + 1].textEn,
            });
          }
        }
        if (dialogueResponsePairs.length > 0 && dialogueResponsePairs.length < 3) {
          dialogueResponsePairs.push({
            left: daySpec.buildSentence.contextEn,
            right: buildSentenceText,
          });
        }
      }
      const hasDialoguePairs = dialogueResponsePairs.length >= 2;

      // Lesson 5: 5 exercises (MC ruleTitle c1, MC p0->meaningEs, MC p3->meaningEs, matching dialogue/IPA, speaking_recast)
      const lesson5Exercises: PathExercise[] = [
        {
          id: `${node5Id}-ex-1`,
          type: 'multiple_choice',
          promptEn: `Before speaking live in ${titleLowerEn}, which rule fixes "${sanitizeInnerQuotes(c1.wrong)}"?`,
          promptEs: `Antes de pasar al audio en ${titleLowerEs}, ¿qué regla corrige "${sanitizeInnerQuotes(c1.wrong)}"?`,
          audioText: c1.natural,
          options: buildDistinctOptions(
            c1.ruleTitleEn,
            [c0.ruleTitleEn, ...sibRuleTitlesEn],
            [],
            `${node5Id}-rt1`
          ),
          correctAnswer: c1.ruleTitleEn,
          optionsEs: buildDistinctOptions(
            c1.ruleTitleEs,
            [c0.ruleTitleEs, ...sibRuleTitlesEs],
            [],
            `${node5Id}-rt1-es`
          ),
          correctAnswerEs: humanizeText(c1.ruleTitleEs),
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `${sanitizeInnerQuotes(c1.ruleTitleEn)}: say '${sanitizeInnerQuotes(c1.natural)}'.`,
          explanationEs: `${sanitizeInnerQuotes(c1.ruleTitleEs)}: di '${sanitizeInnerQuotes(c1.natural)}'.`,
        },
        {
          id: `${node5Id}-ex-2`,
          type: 'multiple_choice',
          promptEn: `Quick check: what is the Spanish equivalent of "${sanitizeInnerQuotes(p0.phrase)}"?`,
          promptEs: `Repaso rápido: ¿cómo se dice "${sanitizeInnerQuotes(p0.phrase)}" en español?`,
          audioText: p0.phrase,
          options: buildDistinctOptions(
            p0.meaningEs,
            [p1.meaningEs, p2.meaningEs, p3.meaningEs],
            sibMeaningsEs,
            `${node5Id}-es0`
          ),
          correctAnswer: p0.meaningEs,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `'${sanitizeInnerQuotes(p0.phrase)}' matches '${sanitizeInnerQuotes(p0.meaningEs)}'.`,
          explanationEs: `'${sanitizeInnerQuotes(p0.phrase)}' significa '${sanitizeInnerQuotes(p0.meaningEs)}'.`,
        },
        {
          id: `${node5Id}-ex-3`,
          type: 'multiple_choice',
          promptEn: `Quick recall: what does "${sanitizeInnerQuotes(p3.phrase)}" mean in Spanish?`,
          promptEs: `Repaso exprés: ¿qué quiere decir "${sanitizeInnerQuotes(p3.phrase)}" en español?`,
          audioText: p3.phrase,
          options: buildDistinctOptions(
            p3.meaningEs,
            [p0.meaningEs, p1.meaningEs, p2.meaningEs],
            sibMeaningsEs,
            `${node5Id}-es3`
          ),
          correctAnswer: p3.meaningEs,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: `Remember '${sanitizeInnerQuotes(p3.phrase)}' for '${sanitizeInnerQuotes(p3.meaningEs)}'.`,
          explanationEs: `Recuerda usar '${sanitizeInnerQuotes(p3.phrase)}' para decir '${sanitizeInnerQuotes(p3.meaningEs)}'.`,
        },
        {
          id: `${node5Id}-ex-4`,
          type: 'matching_pairs',
          promptEn: hasDialoguePairs
            ? `Dialogue reuse: match each cue in ${titleLowerEn} with the best English reply.`
            : `Pronunciation warm-up: match each phrase from ${titleLowerEn} to its sound guide.`,
          promptEs: hasDialoguePairs
            ? `Reutiliza el diálogo: conecta cada turno en ${titleLowerEs} con la respuesta adecuada en inglés.`
            : `Calentamiento de pronunciación: une cada frase de ${titleLowerEs} con su guía sonora.`,
          pairs: hasDialoguePairs
            ? dialogueResponsePairs
            : [
                { left: p0.phrase, right: p0.phonetic },
                { left: p1.phrase, right: p1.phonetic },
                { left: p2.phrase, right: p2.phonetic },
                { left: p3.phrase, right: p3.phonetic },
              ],
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: hasDialoguePairs
            ? 'Reusing full conversational turns before recording builds instant speaking confidence.'
            : 'Listening closely to stress patterns makes your spoken English easier to follow.',
          explanationEs: hasDialoguePairs
            ? 'Practicar el intercambio completo antes de hablar te ayuda a responder con más soltura.'
            : 'Cuidar el acento de cada bloque hace que tu inglés suene claro al instante.',
        },
        {
          id: `${node5Id}-ex-5`,
          type: 'speaking_recast',
          promptEn: sanitizeInnerQuotes(daySpec.speakingPrompt.scenarioEn),
          promptEs: sanitizeInnerQuotes(daySpec.speakingPrompt.scenarioEs),
          audioText: daySpec.speakingPrompt.modelAnswer,
          speakingTargetPhrases: daySpec.speakingPrompt.targetPhrases,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          explanationEn: 'Say your answer out loud with your coach, check your clarity score, and try one cleaner take.',
          explanationEs: 'Graba tu respuesta con tu coach, revisa tu evaluación oral y repite si quieres afinarla.',
        },
      ];

      const targetVocab = daySpec.phrases.map((p) => p.phrase);
      const targetGrammar = [c0.ruleTitleEn, c1.ruleTitleEn];

      const sharedUnitContext = {
        ...(daySpec.situationEn ? { situationEn: daySpec.situationEn } : {}),
        ...(daySpec.situationEs ? { situationEs: daySpec.situationEs } : {}),
        ...(daySpec.oralObjectiveEn ? { oralObjectiveEn: daySpec.oralObjectiveEn } : {}),
        ...(daySpec.oralObjectiveEs ? { oralObjectiveEs: daySpec.oralObjectiveEs } : {}),
        ...(daySpec.miniDialogue ? { miniDialogue: daySpec.miniDialogue } : {}),
      };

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
          titleEn: `${daySpec.titleEn}: Core Patterns`,
          titleEs: `${daySpec.titleEs}: Base práctica`,
          subtitleEn: `Anchor ${weekdayMeta.dayLabelEn} structures and build clear word order`,
          subtitleEs: `Fija las estructuras del ${weekdayMeta.dayLabelEs.toLowerCase()} y arma frases claras`,
          xpReward: 25,
          durationMin: 5,
          focusSkill: daySpec.focusSkillEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          targetVocabulary: targetVocab,
          targetGrammar,
          ...sharedUnitContext,
          exercises: lesson1Exercises,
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
          titleEn: `${daySpec.titleEn}: Expressions`,
          titleEs: `${daySpec.titleEs}: Expresiones`,
          subtitleEn: 'Replace stiff translations with natural everyday phrases',
          subtitleEs: 'Cambia traducciones literales por frases naturales en inglés',
          xpReward: 30,
          durationMin: 6,
          focusSkill: daySpec.focusSkillEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          targetVocabulary: targetVocab,
          targetGrammar,
          ...sharedUnitContext,
          exercises: lesson2Exercises,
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
          pedagogicalRole: 'applied',
          kind: 'lesson',
          cefrBand: weekSpec.cefrBand,
          titleEn: `${daySpec.titleEn}: Error Lab`,
          titleEs: `${daySpec.titleEs}: Ajustes finos`,
          subtitleEn: 'Spot common Spanish interference habits and fix why they happen',
          subtitleEs: 'Detecta errores frecuentes del español y entiende cómo evitarlos',
          xpReward: 35,
          durationMin: 6,
          focusSkill: daySpec.focusSkillEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          targetVocabulary: targetVocab,
          targetGrammar,
          ...sharedUnitContext,
          exercises: lesson3Exercises,
          source: 'path',
        },
        {
          id: node4Id,
          goalKey,
          sectionId,
          sectionNumber: weekSpec.weekNumber,
          weekNumber: weekSpec.weekNumber,
          unitId,
          unitNumber: weekdayMeta.unitNumber,
          dayOfWeek: weekdayMeta.dayOfWeek,
          dayLabelEn: weekdayMeta.dayLabelEn,
          dayLabelEs: weekdayMeta.dayLabelEs,
          lessonNumber: 4,
          pedagogicalRole: 'production',
          kind: 'lesson',
          cefrBand: weekSpec.cefrBand,
          titleEn: `${daySpec.titleEn}: Sentence Flow`,
          titleEs: `${daySpec.titleEs}: Armado fluido`,
          subtitleEn: 'Connect today expressions into complete responses at your own pace',
          subtitleEs: 'Une las expresiones del día en respuestas completas y naturales',
          xpReward: 35,
          durationMin: 6,
          focusSkill: daySpec.focusSkillEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          targetVocabulary: targetVocab,
          targetGrammar,
          ...sharedUnitContext,
          exercises: lesson4Exercises,
          source: 'path',
        },
        {
          id: node5Id,
          goalKey,
          sectionId,
          sectionNumber: weekSpec.weekNumber,
          weekNumber: weekSpec.weekNumber,
          unitId,
          unitNumber: weekdayMeta.unitNumber,
          dayOfWeek: weekdayMeta.dayOfWeek,
          dayLabelEn: weekdayMeta.dayLabelEn,
          dayLabelEs: weekdayMeta.dayLabelEs,
          lessonNumber: 5,
          pedagogicalRole: 'simulation',
          kind: 'review',
          cefrBand: weekSpec.cefrBand,
          titleEn: `${daySpec.titleEn}: Live Speaking`,
          titleEs: `${daySpec.titleEs}: Práctica oral`,
          subtitleEn: `Put your ${weekdayMeta.dayLabelEn} target into spoken practice with coach feedback`,
          subtitleEs: `Lleva tu objetivo del ${weekdayMeta.dayLabelEs.toLowerCase()} a práctica oral con evaluación`,
          xpReward: 45,
          durationMin: 7,
          focusSkill: daySpec.focusSkillEn,
          voiceScenarioPreset: daySpec.voiceScenarioPreset,
          targetVocabulary: targetVocab,
          targetGrammar,
          ...sharedUnitContext,
          exercises: lesson5Exercises,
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
        ...sharedUnitContext,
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

    const cleanTitleEn = humanizeText(weekSpec.titleEn);
    const cleanTitleEs = humanizeText(weekSpec.titleEs);
    const cleanMilestoneEn = humanizeText(weekSpec.milestoneEn);
    const cleanMilestoneEs = humanizeText(weekSpec.milestoneEs);

    return {
      id: sectionId,
      goalKey,
      sectionNumber: weekSpec.weekNumber,
      weekNumber: weekSpec.weekNumber,
      cefrBand: weekSpec.cefrBand,
      titleEn: `Week ${weekSpec.weekNumber}: ${cleanTitleEn}`,
      titleEs: `Semana ${weekSpec.weekNumber}: ${cleanTitleEs}`,
      descriptionEn: cleanMilestoneEn,
      descriptionEs: cleanMilestoneEs,
      milestoneEn: cleanMilestoneEn,
      milestoneEs: cleanMilestoneEs,
      units,
    };
  });
}
