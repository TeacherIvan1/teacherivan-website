import { create } from 'zustand';
import type { StudentLearningStage } from '../auth/types';
import {
  buildPersonalizedPathSections,
  findPathLessonById,
  getDefaultSectionIdForBand,
  type PathLessonNode,
  type PathSection,
  type StudyGoalKey,
} from './pathCurriculum';
import { useSprintStore, selectSprintIdentity } from '../sprint/sprintStore';
import { useAuthStore } from '../auth/authStore';

import { pathKey, localDay, record, streak, type Ledger } from './practiceLedger';

const storageKey = () => pathKey(useAuthStore.getState().user?.id);
const legacyKey = 'ti_learning_path_state';
export function legacyAvailable() {
  try { const old = JSON.parse(localStorage.getItem(legacyKey) || 'null');
    return !localStorage.getItem(legacyKey+':claimed') && Array.isArray(old?.completedLessonIds) && !usePathStore.getState().legacyImported; }
  catch { return false; }
}

export interface LessonCompletionRecord {
  accuracy: number;
  xpEarned: number;
  oralScore?: number;
  completedAt: string;
}

export interface SimulatorClassContext {
  bookingId?: string;
  studentName?: string;
  isLiveClassMode?: boolean;
}

interface PersistedPathData {
  legacyImported: boolean;
  reviews: Ledger;
  studyDays: string[];
  activeGoalOverride: StudyGoalKey | null;
  selectedSectionId: string | null;
  selectedUnitId: string | null;
  completedLessonIds: string[];
  lessonResults: Record<string, LessonCompletionRecord>;
  streakDays: number;
  totalPathXp: number;
}

function loadPersistedPath(key = storageKey()): PersistedPathData {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          legacyImported: parsed.legacyImported === true,
          activeGoalOverride: parsed.activeGoalOverride || null,
          selectedSectionId: parsed.selectedSectionId || null,
          selectedUnitId: parsed.selectedUnitId || null,
          completedLessonIds: Array.isArray(parsed.completedLessonIds)
            ? parsed.completedLessonIds.filter((id: unknown) => typeof id === 'string')
            : [],
          lessonResults:
            parsed.lessonResults && typeof parsed.lessonResults === 'object'
              ? parsed.lessonResults
              : {},
          reviews: key !== legacyKey && parsed.reviews && typeof parsed.reviews === 'object' ? parsed.reviews : {},
          studyDays: key !== legacyKey && Array.isArray(parsed.studyDays) ? parsed.studyDays : [],
          streakDays: key !== legacyKey && Array.isArray(parsed.studyDays) ? streak(parsed.studyDays) : 0,
          totalPathXp: typeof parsed.totalPathXp === 'number' ? parsed.totalPathXp : 0,
        };
      }
    }
  } catch {}
  return {
    activeGoalOverride: null,
    selectedSectionId: null,
    selectedUnitId: null,
    completedLessonIds: [],
    lessonResults: {},
    legacyImported: false, reviews: {}, studyDays: [], streakDays: 0,
    totalPathXp: 0,
  };
}

function savePersistedPath(data: PersistedPathData): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(storageKey(), JSON.stringify(data));
      return true;
    }
  } catch {}
  return false;
}

/**
 * Pure helper computing the student's live Section / Unit / Lesson / Progress snapshot
 * for display across the Interactive Map, Header, Class Scheduler, and Admin Dev Mode.
 */
export function computeStudentStageSnapshot(params: {
  sections: PathSection[];
  selectedSectionId?: string | null;
  selectedUnitId?: string | null;
  targetLevel?: string;
  completedLessonIds: string[];
  lessonResults?: Record<string, LessonCompletionRecord>;
  completedSprintStages?: number[];
  focusSkill?: string;
  weakCompetency?: string;
  isEs?: boolean;
}): StudentLearningStage {
  const {
    sections,
    selectedSectionId,
    selectedUnitId,
    targetLevel,
    completedLessonIds,
    completedSprintStages = [],
    focusSkill,
    weakCompetency,
    isEs = true,
  } = params;

  const fallbackSecId = getDefaultSectionIdForBand(sections, targetLevel);
  const activeSection =
    sections.find((s) => s.id === selectedSectionId) ||
    sections.find((s) => s.id === fallbackSecId) ||
    sections[0];

  const completedSet = new Set(completedLessonIds);

  const activeUnit =
    activeSection?.units.find((u) => u.id === selectedUnitId) ||
    activeSection?.units.find((u) => u.nodes.some((n) => !completedSet.has(n.id))) ||
    activeSection?.units[0];

  const allNodes = sections.flatMap((s) => s.units.flatMap((u) => u.nodes));
  const allUnits = sections.flatMap((s) => s.units);

  const unitNodes = activeUnit?.nodes || [];
  const nextNode =
    unitNodes.find((n) => !completedSet.has(n.id)) ||
    unitNodes[unitNodes.length - 1] ||
    allNodes[0];

  const completedInPathCount = allNodes.filter((n) => completedSet.has(n.id)).length;
  const completedUnitsCount = allUnits.filter(
    (u) => u.nodes.length > 0 && u.nodes.every((n) => completedSet.has(n.id))
  ).length;

  const weekNodes = activeSection?.units.flatMap((u) => u.nodes) || [];
  const completedInActiveWeek = weekNodes.filter((n) => completedSet.has(n.id)).length;

  const weekPct =
    weekNodes.length > 0
      ? Math.round((completedInActiveWeek / weekNodes.length) * 100)
      : 0;
  const sprintPct = Math.round((completedSprintStages.length / 5) * 100);
  const weeklyCompletionPct = Math.max(weekPct, sprintPct);

  return {
    sectionNumber: activeSection?.sectionNumber || 1,
    sectionTitle: isEs
      ? activeSection?.titleEs || 'Semana 1'
      : activeSection?.titleEn || 'Week 1',
    unitNumber: activeUnit?.unitNumber || 1,
    unitTitle: isEs
      ? activeUnit?.titleEs || 'Lunes'
      : activeUnit?.titleEn || 'Monday',
    dayOfWeek: activeUnit?.dayOfWeek || 'Monday',
    dayLabelEn: activeUnit?.dayLabelEn || 'Monday',
    dayLabelEs: activeUnit?.dayLabelEs || 'Lunes',
    lessonNumber: nextNode?.lessonNumber || 1,
    currentLessonId: nextNode?.id,
    currentLessonTitle: nextNode
      ? isEs
        ? nextNode.titleEs
        : nextNode.titleEn
      : undefined,
    completedLessonsCount: completedInPathCount,
    totalLessonsCount: allNodes.length,
    completedUnitsCount,
    totalUnitsCount: allUnits.length,
    weeklyCompletionPct: Math.min(100, Math.max(0, weeklyCompletionPct)),
    currentFocus: focusSkill || nextNode?.focusSkill,
    weakSpot: weakCompetency,
    updatedAt: new Date().toISOString(),
  };
}

interface PathStoreState extends PersistedPathData {
  importLegacy: () => void;
  practiceDone: (id: string, independent: boolean) => number;
  activeSimulatorLesson: PathLessonNode | null;
  simulatorClassContext: SimulatorClassContext | null;

  setActiveGoalOverride: (goalKey: StudyGoalKey | null) => void;
  selectSection: (sectionId: string, unitId?: string) => void;
  openLessonSimulator: (lesson: PathLessonNode, classContext?: SimulatorClassContext) => void;
  openLessonById: (
    lessonId: string,
    sections: PathSection[],
    classContext?: SimulatorClassContext
  ) => boolean;
  closeLessonSimulator: () => void;
  completeLesson: (
    lesson: PathLessonNode,
    accuracy: number,
    xpEarned: number,
    oralScore?: number
  ) => void;
}

function activity(state: PersistedPathData, id: string, independent: boolean, reward: number) {
  const day = localDay();
  const before = state.reviews[id];
  const review = record(before, day, independent, reward);
  const studyDays = Array.from(new Set([...state.studyDays, day])).sort().slice(-3660);
  return {
    reviews: { ...state.reviews, [id]: review },
    studyDays,
    streakDays: streak(studyDays, day),
    totalPathXp: state.totalPathXp + (review === before ? 0 : review.points),
  };
}

selectSprintIdentity(useAuthStore.getState().user?.id);
const initialData = loadPersistedPath();

export const usePathStore = create<PathStoreState>((set, get) => ({
  ...initialData,
  importLegacy: () => {
    if (!legacyAvailable()) return;
    const prior = loadPersistedPath(legacyKey);
    const current = get();
    const imported: PersistedPathData = {
      legacyImported: true,
      activeGoalOverride: current.activeGoalOverride ?? prior.activeGoalOverride,
      selectedSectionId: current.selectedSectionId ?? prior.selectedSectionId,
      selectedUnitId: current.selectedUnitId ?? prior.selectedUnitId,
      lessonResults: {...prior.lessonResults,...current.lessonResults},
      completedLessonIds: Array.from(new Set([...prior.completedLessonIds,...current.completedLessonIds])),
      totalPathXp: current.totalPathXp + prior.totalPathXp,
      reviews: current.reviews, studyDays: current.studyDays, streakDays: current.streakDays,
    };
    if (!savePersistedPath(imported)) return;
    try { localStorage.setItem(legacyKey+':claimed','1'); } catch { return; }
    set(imported);
  },
  practiceDone: (id, independent) => {
    const s = get();
    const next = activity(s, id, independent, 10);
    const { activeGoalOverride, selectedSectionId, selectedUnitId, completedLessonIds, lessonResults } = s;
    savePersistedPath({ legacyImported:s.legacyImported, activeGoalOverride, selectedSectionId, selectedUnitId, completedLessonIds, lessonResults, ...next });
    set(next);
    return next.totalPathXp - s.totalPathXp;
  },
  activeSimulatorLesson: null,
  simulatorClassContext: null,

  setActiveGoalOverride: (goalKey) => {
    set((state) => {
      const next: PersistedPathData = {
        legacyImported: state.legacyImported,
        activeGoalOverride: goalKey,
        selectedSectionId: null,
        selectedUnitId: null,
        completedLessonIds: state.completedLessonIds,
        lessonResults: state.lessonResults,
        reviews: state.reviews, studyDays: state.studyDays, streakDays: state.streakDays,
        totalPathXp: state.totalPathXp,
      };
      savePersistedPath(next);
      return next;
    });
  },

  selectSection: (sectionId, unitId) => {
    set((state) => {
      const next: PersistedPathData = {
        legacyImported: state.legacyImported,
        activeGoalOverride: state.activeGoalOverride,
        selectedSectionId: sectionId,
        selectedUnitId: unitId || null,
        completedLessonIds: state.completedLessonIds,
        lessonResults: state.lessonResults,
        reviews: state.reviews, studyDays: state.studyDays, streakDays: state.streakDays,
        totalPathXp: state.totalPathXp,
      };
      savePersistedPath(next);
      return next;
    });
  },

  openLessonSimulator: (lesson, classContext) => {
    set({
      activeSimulatorLesson: lesson,
      simulatorClassContext: classContext || null,
    });
  },

  openLessonById: (lessonId, sections, classContext) => {
    const inSections = findPathLessonById(sections, lessonId);
    if (!inSections) return false;
    set({
      activeSimulatorLesson: inSections,
      simulatorClassContext: classContext || null,
    });
    return true;
  },

  closeLessonSimulator: () => {
    set({
      activeSimulatorLesson: null,
      simulatorClassContext: null,
    });
  },

  completeLesson: (lesson, accuracy, xpEarned, oralScore) => {
    const state = get();
    const alreadyDone = state.completedLessonIds.includes(lesson.id);
    const nextCompletedIds = alreadyDone
      ? state.completedLessonIds
      : [...state.completedLessonIds, lesson.id];

    const prevRecord = state.lessonResults[lesson.id];
    const bestOralScore =
      oralScore !== undefined || prevRecord?.oralScore !== undefined
        ? Math.max(prevRecord?.oralScore || 0, oralScore || 0)
        : undefined;
    const nextResults: Record<string, LessonCompletionRecord> = {
      ...state.lessonResults,
      [lesson.id]: {
        accuracy: Math.max(prevRecord?.accuracy || 0, accuracy),
        xpEarned: Math.max(prevRecord?.xpEarned || 0, xpEarned),
        ...(bestOralScore !== undefined ? { oralScore: bestOralScore } : {}),
        completedAt: new Date().toISOString(),
      },
    };

    const nextPersisted: PersistedPathData = {
      legacyImported: state.legacyImported,
      activeGoalOverride: state.activeGoalOverride,
      selectedSectionId: lesson.sectionId || state.selectedSectionId,
      selectedUnitId: lesson.unitId || state.selectedUnitId,
      completedLessonIds: nextCompletedIds,
      lessonResults: nextResults,
      ...activity(state, lesson.id, accuracy >= 80, alreadyDone ? 0 : xpEarned),
    };
    savePersistedPath(nextPersisted);
    set(nextPersisted);

    try {
      const sprint = useSprintStore.getState();
      sprint.recordActivityToday();

      const auth = useAuthStore.getState();
      if (auth.user) {
        const sections = buildPersonalizedPathSections({
          targetLevel: auth.user.learningGoals?.targetLevel || sprint.profile.cefrLevel,
          primaryGoal: nextPersisted.activeGoalOverride || auth.user.learningGoals?.primaryGoal,
          focusSkill: auth.user.learningGoals?.focusSkill,
          personalObjective: auth.user.learningGoals?.personalObjective,
        });
        const stage = computeStudentStageSnapshot({
          sections,
          selectedSectionId: nextPersisted.selectedSectionId,
          selectedUnitId: nextPersisted.selectedUnitId,
          targetLevel: auth.user.learningGoals?.targetLevel || sprint.profile.cefrLevel,
          completedLessonIds: nextCompletedIds,
          lessonResults: nextResults,
          completedSprintStages: useSprintStore.getState().completedStages,
          focusSkill: auth.user.learningGoals?.focusSkill,
          weakCompetency: sprint.profile.weakCompetency,
          isEs: typeof document !== 'undefined' ? document.documentElement.lang === 'es' : true,
        });
        auth.syncLearningStage(stage).catch(() => {});
      }
    } catch {}
  },
}));

useAuthStore.subscribe((current, previous) => {
  if (current.user?.id !== previous.user?.id) {
    selectSprintIdentity(current.user?.id);
    usePathStore.setState({ ...loadPersistedPath(), activeSimulatorLesson: null, simulatorClassContext: null });
  }
});
if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === storageKey()) usePathStore.setState(loadPersistedPath());
  });
  window.addEventListener('focus', () => {
    usePathStore.setState(s => ({ streakDays: streak(s.studyDays) }));
  });
}
