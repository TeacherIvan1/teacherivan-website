import { create } from 'zustand';

export type AppView =
  | 'path'
  | 'simulator'
  | 'lesson-generator'
  | 'resources'
  | 'games'
  | 'schedule'
  | 'overview'
  | 'methodology';

export interface LessonGeneratorPrefill {
  cefrLevel?: string;
  topic?: string;
  focusSkill?: string;
  learningGoal?: string;
}

interface NavigationState {
  activeView: AppView;
  lessonGeneratorPrefill: LessonGeneratorPrefill | null;
  setActiveView: (view: AppView) => void;
  openLessonGeneratorWith: (prefill: LessonGeneratorPrefill) => void;
  clearLessonGeneratorPrefill: () => void;
}

export const useNavigationStore = create<NavigationState>((set) => ({
  activeView: 'path',
  lessonGeneratorPrefill: null,
  setActiveView: (view: AppView) => {
    const normalized: AppView =
      view === 'resources' || view === 'games' ? 'lesson-generator' : view;
    set({ activeView: normalized });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  },
  openLessonGeneratorWith: (prefill) => {
    set({
      activeView: 'lesson-generator',
      lessonGeneratorPrefill: prefill,
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  },
  clearLessonGeneratorPrefill: () => set({ lessonGeneratorPrefill: null }),
}));
