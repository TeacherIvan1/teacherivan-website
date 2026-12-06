import type { CustomCefrLesson } from './cefrTypes';
import type { PathExercise, PathLessonNode } from './pathCurriculum';
import { normalizeCefrBand } from './learningMapBuilder';

function mapBandToSectionMeta(cefrBand: string): {
  sectionId: string;
  sectionNumber: number;
  unitId: string;
  unitNumber: number;
} {
  const band = normalizeCefrBand(cefrBand);
  if (band === 'A1' || band === 'A2') {
    return { sectionId: 'sec-1', sectionNumber: 1, unitId: 'sec-1-u-1', unitNumber: 1 };
  }
  if (band === 'B1') {
    return { sectionId: 'sec-2', sectionNumber: 2, unitId: 'sec-2-u-1', unitNumber: 1 };
  }
  if (band === 'B2') {
    return { sectionId: 'sec-3', sectionNumber: 3, unitId: 'sec-3-u-1', unitNumber: 1 };
  }
  return { sectionId: 'sec-4', sectionNumber: 4, unitId: 'sec-4-u-1', unitNumber: 1 };
}

export function convertCustomLessonToPathNode(
  lesson: CustomCefrLesson,
  overrideMeta?: {
    sectionId: string;
    sectionNumber: number;
    unitId: string;
    unitNumber: number;
  }
): PathLessonNode {
  const meta = overrideMeta || mapBandToSectionMeta(lesson.cefrBand);
  const nodeId = lesson.id.startsWith('custom_') ? lesson.id : `custom_${lesson.id}`;
  const exercises: PathExercise[] = [];

  // 1. Matching Pairs from Target Vocabulary (first 4 items)
  if (lesson.targetVocabulary && lesson.targetVocabulary.length >= 2) {
    const vocabSlice = lesson.targetVocabulary.slice(0, 4);
    exercises.push({
      id: `${nodeId}-match`,
      type: 'matching_pairs',
      promptEn: `Match key expressions from "${lesson.topic}" with their meaning:`,
      promptEs: `Conecta las expresiones clave de "${lesson.topic}" con su significado:`,
      pairs: vocabSlice.map((v) => ({
        left: v.term,
        right: v.definitionEs || v.definitionEn,
      })),
      explanationEn: 'Connect each English expression to lock in natural collocation recall.',
      explanationEs: 'Relaciona cada expresión en inglés para consolidar el vocabulario clave.',
    });
  }

  // 2. Multiple Choice drills from Guided Exercises
  for (const ex of lesson.guidedExercises.slice(0, 3)) {
    if (ex.options && ex.options.length > 0) {
      exercises.push({
        id: `${nodeId}-${ex.id}`,
        type: 'multiple_choice',
        promptEn: ex.promptEn,
        promptEs: ex.promptEs,
        audioText: ex.answer,
        options: ex.options,
        correctAnswer: ex.answer,
        explanationEn: ex.explanationEn,
        explanationEs: ex.explanationEs,
      });
    }
  }

  // 3. Word Bank Sentence Builder from Grammar Spotlight or Vocab Example
  const rawSentence =
    lesson.grammarSpotlight?.examples?.[0] ||
    lesson.targetVocabulary?.[0]?.example ||
    `We apply clear phrasing when discussing ${lesson.topic}.`;
  const cleanTokens = rawSentence
    .replace(/[."“”!?]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 10);

  if (cleanTokens.length >= 4) {
    const distractors = ['doing', 'of', 'for'].filter(
      (d) => !cleanTokens.some((t) => t.toLowerCase() === d)
    );
    const wordBank = [...cleanTokens, ...distractors.slice(0, 2)].sort((a, b) =>
      a.localeCompare(b)
    );
    const joined = cleanTokens.join(' ');
    exercises.push({
      id: `${nodeId}-wordbank`,
      type: 'word_bank',
      promptEn: 'Arrange the words into a natural English sentence from this lesson:',
      promptEs: 'Ordena las palabras para formar una oración natural de esta lección:',
      audioText: joined,
      wordBank,
      correctWords: cleanTokens,
      correctAnswer: joined,
      explanationEn: `Target structure: "${joined}".`,
      explanationEs: `Estructura objetivo: "${joined}".`,
    });
  }

  // 4. Guided Speaking Prompt connected to Voice Lab
  exercises.push({
    id: `${nodeId}-speaking`,
    type: 'speaking_recast',
    promptEn: lesson.productionPrompts.speakingPromptEn,
    promptEs: lesson.productionPrompts.speakingPromptEs,
    audioText: lesson.targetVocabulary?.[0]?.example || rawSentence,
    speakingTargetPhrases: lesson.targetVocabulary.slice(0, 4).map((v) => v.term),
    voiceScenarioPreset: lesson.productionPrompts.voiceScenarioPreset || 'casual-coffee',
    explanationEn: lesson.teacherTipEn,
    explanationEs: lesson.teacherTipEs,
  });

  return {
    id: nodeId,
    sectionId: meta.sectionId,
    sectionNumber: meta.sectionNumber,
    unitId: meta.unitId,
    unitNumber: meta.unitNumber,
    lessonNumber: 6,
    kind: 'custom',
    cefrBand: lesson.cefrBand,
    titleEn: lesson.titleEn,
    titleEs: lesson.titleEs,
    subtitleEn: `Custom Worksheet Lesson • ${lesson.cefrCode}`,
    subtitleEs: `Lección Personalizada • ${lesson.cefrCode}`,
    xpReward: 40,
    durationMin: 7,
    focusSkill: lesson.focusSkill,
    voiceScenarioPreset: lesson.productionPrompts.voiceScenarioPreset,
    source: 'custom',
    exercises,
  };
}
