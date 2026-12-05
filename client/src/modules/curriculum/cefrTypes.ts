export type CefrBand = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';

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

export interface CefrSprintDayMeta {
  cefrBand?: CefrBand;
  cefrCode?: string;
  canDo?: string;
  canDoEs?: string;
  targetGrammar?: string;
  assessmentCheck?: string;
  assessmentCheckEs?: string;
  goalAlignment?: string;
  goalAlignmentEs?: string;
}

export interface LessonVocabItem {
  term: string;
  phonetic?: string;
  partOfSpeech: string;
  definitionEn: string;
  definitionEs: string;
  example: string;
}

export interface LessonExerciseItem {
  id: string;
  type: 'fill_blank' | 'error_correction' | 'multiple_choice' | 'sentence_upgrade';
  promptEn: string;
  promptEs: string;
  options?: string[];
  answer: string;
  explanationEn: string;
  explanationEs: string;
}

export interface CustomCefrLesson {
  id: string;
  topic: string;
  cefrBand: CefrBand;
  cefrCode: string;
  focusSkill: string;
  learningGoal: string;
  canDoEn: string;
  canDoEs: string;
  titleEn: string;
  titleEs: string;
  warmUpContextEn: string;
  warmUpContextEs: string;
  targetVocabulary: LessonVocabItem[];
  grammarSpotlight: {
    titleEn: string;
    titleEs: string;
    explanationEn: string;
    explanationEs: string;
    examples: string[];
  };
  guidedExercises: LessonExerciseItem[];
  productionPrompts: {
    speakingPromptEn: string;
    speakingPromptEs: string;
    writingPromptEn: string;
    writingPromptEs: string;
    voiceScenarioPreset: string;
  };
  teacherTipEn: string;
  teacherTipEs: string;
  generatedBy: 'gemini' | 'deterministic-fallback';
  createdAt: string;
}

export interface WritingCorrectionItem {
  original: string;
  improved: string;
  explanation: string;
}

export interface WritingEvaluationResult {
  overallScore: number;
  cefrAssessment: CefrBand;
  wordCount: number;
  summary: string;
  strengths: string[];
  corrections: WritingCorrectionItem[];
  targetVocabUsed: string[];
  targetVocabMissed: string[];
  improvementSuggestions: string[];
  generatedBy: 'gemini' | 'deterministic-fallback';
  modelUsed?: string;
}
