import { create } from 'zustand';
import { TeachingState, LearnerLevel, CorrectionMode, TutorPersona, LessonScenario, TutorSettings } from './types';
import { buildSystemInstruction } from './instructionBuilder';

export const DIAGNOSTIC_SCENARIO: LessonScenario = {
  id: 'diagnostic-placement',
  title: 'Diagnostic Placement Test',
  category: 'Spoken Assessment',
  description: 'A 90–120 second diagnostic evaluation with 3 progressive questions to accurately measure CEFR spoken fluency.',
  targetGrammar: ['Everyday introduction', 'Past/future narrative', 'Professional opinion & hypotheticals'],
  targetVocabulary: ['Background', 'Experience', 'Perspective', 'Milestone', 'Collaboration'],
};

export const HOTEL_CHECKIN_SCENARIO: LessonScenario = {
  id: 'hotel-checkin',
  title: 'Hotel Check-In & Room Request',
  category: 'Travel & Hospitality (A2-B1)',
  description: 'Check into a hotel at the front desk, confirm your reservation details, and make one simple room request such as asking for an extra towel.',
  targetGrammar: [
    'Polite requests (Could I have...?, Would it be possible to...?)',
    'Reservation details (I have a reservation under... for two nights)',
  ],
  targetVocabulary: ['Reservation', 'Under the name', 'Two nights', 'Extra towel', 'Front desk'],
};

export const INITIAL_SCENARIOS: LessonScenario[] = [
  DIAGNOSTIC_SCENARIO,
  HOTEL_CHECKIN_SCENARIO,
  {
    id: 'travel-airport',
    title: 'Airport Check-In & Customs',
    category: 'Travel & Navigation',
    description: 'Practice checking luggage, navigating security, and answering customs inquiries naturally.',
    targetGrammar: ['Modal verbs (could, would, might)', 'Past simple vs. Present perfect'],
    targetVocabulary: ['Boarding pass', 'Carry-on', 'Declaration', 'Layover', 'Gate change'],
  },
  {
    id: 'job-interview',
    title: 'Software Developer Job Interview',
    category: 'Career & Professional',
    description: 'Articulate your strengths, past projects, problem-solving methods, and ask insightful questions.',
    targetGrammar: ['STAR method sentence connectors', 'Conditional structures for hypothetical scenarios'],
    targetVocabulary: ['Scalability', 'Trade-offs', 'Cross-functional', 'Milestone', 'Refactoring'],
  },
  {
    id: 'casual-coffee',
    title: 'Weekend Plans & Casual Small Talk',
    category: 'Everyday Conversation',
    description: 'Learn idiomatic expressions, conversational fillers, and keep dialogues flowing effortlessly.',
    targetGrammar: ['Tag questions (isn\'t it?, don\'t you?)', 'Future intentions (going to vs. will)'],
    targetVocabulary: ['Catch up', 'Grab a bite', 'Low-key', 'Up to much', 'Down to earth'],
  },
  {
    id: 'daily-routine',
    title: 'Daily Routine',
    category: 'Everyday Habits & Schedule',
    description: 'Practice describing your morning habits, work/study schedule, and weekend hobbies using natural time expressions.',
    targetVocabulary: ['WAKE UP', 'COMMUTE', 'SCHEDULE', 'USUALLY', 'WIND DOWN'],
    targetGrammar: ['Present Simple & Adverbs of Frequency (always, usually, sometimes)', 'Prepositions of time (at, in, on)'],
  },
  {
    id: 'scholarship-interview',
    title: 'University Scholarship Interview',
    category: 'Academic & Admissions',
    description: 'Convince an international admissions committee why you deserve an academic scholarship by highlighting your achievements, leadership, and study goals.',
    targetVocabulary: ['ACADEMIC MERIT', 'FINANCIAL AID', 'EXTRACURRICULAR', 'LONG-TERM GOAL', 'CONTRIBUTION'],
    targetGrammar: ['Present Perfect for achievements (I have led...)', 'Future intentions & conditionals'],
  },
  {
    id: 'ielts-speaking',
    title: 'IELTS Speaking',
    category: 'Exam Preparation & Academics',
    description: 'Simulate the 3 parts of the IELTS Speaking exam with natural follow-up questions and real-time fluency feedback.',
    targetVocabulary: ['COHERENCE', 'LEXICAL RESOURCE', 'FLUENCY', 'COMPLEX STRUCTURES', 'IDIOMATIC'],
    targetGrammar: ['Complex sentences (Although, Whereas)', 'Hypothetical conditionals (If I were to...)', 'Passive voice for formal context'],
  },
];

const PERSONA_STORAGE_KEY = 'ti_selected_persona';

function loadPersistedPersona(): TutorPersona {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(PERSONA_STORAGE_KEY);
      if (saved === 'emma' || saved === 'teacher-ivan') {
        return saved;
      }
    }
  } catch {}
  return 'teacher-ivan';
}

function savePersistedPersona(persona: TutorPersona): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PERSONA_STORAGE_KEY, persona);
    }
  } catch {}
}

export const useTeachingStore = create<TeachingState>((set, get) => ({
  level: 'intermediate',
  correctionMode: 'conversation',
  persona: loadPersistedPersona(),
  selectedScenarioId: 'casual-coffee',
  availableScenarios: INITIAL_SCENARIOS,
  activeInstruction: null,
  isLocked: false,
  customTargetVocabulary: [],
  customGrammarFocus: [],

  setLevel: (level: LearnerLevel) => {
    if (get().isLocked) return;
    set({ level });
  },

  setCorrectionMode: (mode: CorrectionMode) => {
    if (get().isLocked) return;
    set({ correctionMode: mode });
  },

  setPersona: (persona: TutorPersona) => {
    if (get().isLocked) return;
    savePersistedPersona(persona);
    set({ persona });
  },

  selectScenario: (scenarioId: string) => {
    if (get().isLocked) return;
    set({
      selectedScenarioId: scenarioId,
      customTargetVocabulary: [],
      customGrammarFocus: [],
    });
  },

  applyLessonVoiceContext: ({
    scenarioId,
    title,
    description,
    level,
    targetVocabulary,
    grammarFocus,
  }) => {
    if (get().isLocked) return;
    const state = get();
    const resolvedId = scenarioId && state.availableScenarios.some((s) => s.id === scenarioId)
      ? scenarioId
      : state.selectedScenarioId;

    const vocab = Array.isArray(targetVocabulary) ? targetVocabulary.filter(Boolean) : [];
    const grammar = Array.isArray(grammarFocus) ? grammarFocus.filter(Boolean) : [];

    if (title) {
      const base = state.availableScenarios.find((s) => s.id === resolvedId) || state.availableScenarios[0];
      const mapScenarioId = `map-lesson-${Date.now()}`;
      const mapScenario: LessonScenario = {
        id: mapScenarioId,
        title,
        category: base?.category || 'Interactive Map Practice',
        description: description || base?.description || `Live speaking practice focused on ${title}.`,
        targetGrammar: grammar.length > 0 ? grammar : base?.targetGrammar || [],
        targetVocabulary: vocab.length > 0 ? vocab : base?.targetVocabulary || [],
      };
      set({
        ...(level ? { level } : {}),
        availableScenarios: [
          mapScenario,
          ...state.availableScenarios.filter((s) => !s.id.startsWith('map-lesson-')),
        ],
        selectedScenarioId: mapScenarioId,
        customTargetVocabulary: vocab,
        customGrammarFocus: grammar,
      });
      return;
    }

    set({
      ...(level ? { level } : {}),
      selectedScenarioId: resolvedId,
      customTargetVocabulary: vocab,
      customGrammarFocus: grammar,
    });
  },
  setCustomExerciseScenario: (exerciseText: string) => {
    if (get().isLocked) return;
    const customId = `exercise-${Date.now()}`;
    const baseScenario = get().getSettings().scenario;
    const cleanTitle = exerciseText.length > 35 ? `${exerciseText.slice(0, 32)}...` : exerciseText;
    const exerciseScenario: LessonScenario = {
      id: customId,
      title: `Practice: ${cleanTitle}`,
      category: 'Targeted Follow-up',
      description: `Follow-up exercise from previous session: ${exerciseText}`,
      targetGrammar: baseScenario?.targetGrammar || [],
      targetVocabulary: baseScenario?.targetVocabulary || [],
    };
    set((state) => ({
      availableScenarios: [
        exerciseScenario,
        ...state.availableScenarios.filter((s) => !s.id.startsWith('exercise-')),
      ],
      selectedScenarioId: customId,
      customTargetVocabulary: [],
      customGrammarFocus: [],
    }));
  },

  lockSettings: (instruction: string) => {
    set({
      isLocked: true,
      activeInstruction: instruction,
    });
  },

  unlockSettings: () => {
    set({
      isLocked: false,
    });
  },

  getSettings: (): TutorSettings => {
    const {
      level,
      correctionMode,
      persona,
      selectedScenarioId,
      availableScenarios,
      customTargetVocabulary,
      customGrammarFocus,
    } = get();
    const scenario =
      availableScenarios.find((s) => s.id === selectedScenarioId) || availableScenarios[0];

    return {
      level,
      correctionMode,
      persona,
      scenario,
      ...(customTargetVocabulary.length > 0 ? { targetVocabulary: customTargetVocabulary } : {}),
      ...(customGrammarFocus.length > 0 ? { grammarFocus: customGrammarFocus } : {}),
    };
  },
}));

// Re-export pure builder and types for external consumers
export { buildSystemInstruction };
export * from './types';
