import { create } from 'zustand';
import type { StudentLearningStage } from '../auth/types';
import type { CustomCefrLesson } from './cefrTypes';
import {
  buildPersonalizedPathSections,
  findPathLessonById,
  getDefaultSectionIdForBand,
  type PathLessonNode,
  type PathSection,
} from './pathCurriculum';
import { convertCustomLessonToPathNode } from './customLessonToPathNode';
import { useSprintStore } from '../sprint/sprintStore';
import { useAuthStore } from '../auth/authStore';

const PATH_STORAGE_KEY = 'ti_learning_path_state';

export interface LessonCompletionRecord {
  accuracy: number;
  xpEarned: number;
  completedAt: string;
}

export interface SimulatorClassContext {
  bookingId?: string;
  studentName?: string;
  isLiveClassMode?: boolean;
}

interface PersistedPathData {
  selectedSectionId: string | null;
  selectedUnitId: string | null;
  completedLessonIds: string[];
  lessonResults: Record<string, LessonCompletionRecord>;
  customPathLessons: PathLessonNode[];
  streakDays: number;
  totalPathXp: number;
}

function loadPersistedPath(): PersistedPathData {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PATH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          selectedSectionId: parsed.selectedSectionId || null,
          selectedUnitId: parsed.selectedUnitId || null,
          completedLessonIds: Array.isArray(parsed.completedLessonIds) ? parsed.completedLessonIds : [],
          lessonResults: parsed.lessonResults && typeof parsed.lessonResults === 'object' ? parsed.lessonResults : {},
          customPathLessons: Array.isArray(parsed.customPathLessons) ? parsed.customPathLessons : [],
          streakDays: typeof parsed.streakDays === 'number' ? parsed.streakDays : 1,
          totalPathXp: typeof parsed.totalPathXp === 'number' ? parsed.totalPathXp : 0,
        };
      }
    }
  } catch {}
  return {
    selectedSectionId: null,
    selectedUnitId: null,
    completedLessonIds: [],
    lessonResults: {},
    customPathLessons: [],
    streakDays: 1,
    totalPathXp: 0,
  };
}

function savePersistedPath(data: PersistedPathData): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PATH_STORAGE_KEY, JSON.stringify(data));
    }
  } catch {}
}

/**
 * Pure helper computing the student's live Section / Unit / Lesson / Weekly % snapshot
 * for display across Mi Ruta, Profile/Header, Class Scheduler, and Admin Dev Mode.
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

  const activeUnit =
    activeSection?.units.find((u) => u.id === selectedUnitId) ||
    activeSection?.units.find((u) => u.nodes.some((n) => !completedLessonIds.includes(n.id))) ||
    activeSection?.units[0];

  const allNodes = sections.flatMap((s) => s.units.flatMap((u) => u.nodes));
  const completedSet = new Set(completedLessonIds);

  const unitNodes = activeUnit?.nodes || [];
  const nextNode =
    unitNodes.find((n) => !completedSet.has(n.id)) ||
    unitNodes[unitNodes.length - 1] ||
    allNodes[0];

  const completedInPathCount = allNodes.filter((n) => completedSet.has(n.id)).length;
  const completedInActiveUnit = unitNodes.filter((n) => completedSet.has(n.id)).length;

  const unitPct = unitNodes.length > 0 ? Math.round((completedInActiveUnit / unitNodes.length) * 100) : 0;
  const sprintPct = Math.round((completedSprintStages.length / 5) * 100);
  const weeklyCompletionPct = Math.max(unitPct, sprintPct);

  return {
    sectionNumber: activeSection?.sectionNumber || 1,
    sectionTitle: isEs
      ? activeSection?.titleEs || 'Sección 1'
      : activeSection?.titleEn || 'Section 1',
    unitNumber: activeUnit?.unitNumber || 1,
    unitTitle: isEs
      ? activeUnit?.titleEs || 'Unidad 1'
      : activeUnit?.titleEn || 'Unit 1',
    lessonNumber: nextNode?.lessonNumber || 1,
    currentLessonId: nextNode?.id,
    currentLessonTitle: nextNode
      ? isEs
        ? nextNode.titleEs
        : nextNode.titleEn
      : undefined,
    completedLessonsCount: completedInPathCount,
    totalLessonsCount: allNodes.length,
    weeklyCompletionPct: Math.min(100, Math.max(0, weeklyCompletionPct)),
    currentFocus: focusSkill || nextNode?.focusSkill,
    weakSpot: weakCompetency,
    updatedAt: new Date().toISOString(),
  };
}

interface PathStoreState extends PersistedPathData {
  activeSimulatorLesson: PathLessonNode | null;
  simulatorClassContext: SimulatorClassContext | null;

  selectSection: (sectionId: string, unitId?: string) => void;
  openLessonSimulator: (lesson: PathLessonNode, classContext?: SimulatorClassContext) => void;
  openLessonById: (
    lessonId: string,
    sections: PathSection[],
    classContext?: SimulatorClassContext
  ) => boolean;
  closeLessonSimulator: () => void;
  completeLesson: (lesson: PathLessonNode, accuracy: number, xpEarned: number) => void;
  addCustomLessonToPath: (lesson: CustomCefrLesson, targetUnitId?: string) => PathLessonNode;
  removeCustomLessonFromPath: (lessonId: string) => void;
}

const initialData = loadPersistedPath();

export const usePathStore = create<PathStoreState>((set, get) => ({
  ...initialData,
  activeSimulatorLesson: null,
  simulatorClassContext: null,

  selectSection: (sectionId, unitId) => {
    set((state) => {
      const next: PersistedPathData = {
        selectedSectionId: sectionId,
        selectedUnitId: unitId || null,
        completedLessonIds: state.completedLessonIds,
        lessonResults: state.lessonResults,
        customPathLessons: state.customPathLessons,
        streakDays: state.streakDays,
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
    const inCustom =
      inSections ||
      get().customPathLessons.find((c) => c.id === lessonId || c.id === `custom_${lessonId}`);
    if (!inCustom) return false;
    set({
      activeSimulatorLesson: inCustom,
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

  completeLesson: (lesson, accuracy, xpEarned) => {
    const state = get();
    const alreadyDone = state.completedLessonIds.includes(lesson.id);
    const nextCompletedIds = alreadyDone
      ? state.completedLessonIds
      : [...state.completedLessonIds, lesson.id];

    const prevRecord = state.lessonResults[lesson.id];
    const nextResults: Record<string, LessonCompletionRecord> = {
      ...state.lessonResults,
      [lesson.id]: {
        accuracy: Math.max(prevRecord?.accuracy || 0, accuracy),
        xpEarned: Math.max(prevRecord?.xpEarned || 0, xpEarned),
        completedAt: new Date().toISOString(),
      },
    };

    const nextXp = state.totalPathXp + xpEarned;
    const nextStreak = alreadyDone ? state.streakDays : Math.max(1, state.streakDays + (nextCompletedIds.length % 2 === 0 ? 1 : 0));

    const nextPersisted: PersistedPathData = {
      selectedSectionId: lesson.sectionId || state.selectedSectionId,
      selectedUnitId: lesson.unitId || state.selectedUnitId,
      completedLessonIds: nextCompletedIds,
      lessonResults: nextResults,
      customPathLessons: state.customPathLessons,
      streakDays: nextStreak,
      totalPathXp: nextXp,
    };
    savePersistedPath(nextPersisted);
    set(nextPersisted);

    // Synchronize habit tracker in SprintStore
    try {
      const sprint = useSprintStore.getState();
      sprint.recordActivityToday();
      if (typeof lesson.sprintDayIndex === 'number') {
        sprint.completeStage(lesson.sprintDayIndex);
      }

      // Compute & sync live StudentLearningStage snapshot to AuthStore + backend
      const auth = useAuthStore.getState();
      if (auth.user) {
        const sections = buildPersonalizedPathSections({
          targetLevel: auth.user.learningGoals?.targetLevel || sprint.profile.cefrLevel,
          primaryGoal: auth.user.learningGoals?.primaryGoal,
          focusSkill: auth.user.learningGoals?.focusSkill,
          personalObjective: auth.user.learningGoals?.personalObjective,
          customLessons: nextPersisted.customPathLessons,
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

  addCustomLessonToPath: (lesson, targetUnitId) => {
    const state = get();
    let overrideMeta:
      | { sectionId: string; sectionNumber: number; unitId: string; unitNumber: number }
      | undefined;

    if (targetUnitId) {
      const m = targetUnitId.match(/^sec-(\d+)-u-(\d+)$/);
      if (m) {
        const secNum = parseInt(m[1], 10);
        const unitNum = parseInt(m[2], 10);
        overrideMeta = {
          sectionId: `sec-${secNum}`,
          sectionNumber: secNum,
          unitId: targetUnitId,
          unitNumber: unitNum,
        };
      }
    } else if (state.selectedSectionId && state.selectedUnitId) {
      const m = state.selectedUnitId.match(/^sec-(\d+)-u-(\d+)$/);
      if (m) {
        overrideMeta = {
          sectionId: state.selectedSectionId,
          sectionNumber: parseInt(m[1], 10),
          unitId: state.selectedUnitId,
          unitNumber: parseInt(m[2], 10),
        };
      }
    }

    const node = convertCustomLessonToPathNode(lesson, overrideMeta);
    const filtered = state.customPathLessons.filter((c) => c.id !== node.id);
    const nextCustom = [node, ...filtered].slice(0, 20);

    const nextPersisted: PersistedPathData = {
      selectedSectionId: node.sectionId,
      selectedUnitId: node.unitId,
      completedLessonIds: state.completedLessonIds,
      lessonResults: state.lessonResults,
      customPathLessons: nextCustom,
      streakDays: state.streakDays,
      totalPathXp: state.totalPathXp,
    };
    savePersistedPath(nextPersisted);
    set(nextPersisted);
    return node;
  },

  removeCustomLessonFromPath: (lessonId) => {
    set((state) => {
      const nextCustom = state.customPathLessons.filter((c) => c.id !== lessonId);
      const nextPersisted: PersistedPathData = {
        selectedSectionId: state.selectedSectionId,
        selectedUnitId: state.selectedUnitId,
        completedLessonIds: state.completedLessonIds,
        lessonResults: state.lessonResults,
        customPathLessons: nextCustom,
        streakDays: state.streakDays,
        totalPathXp: state.totalPathXp,
      };
      savePersistedPath(nextPersisted);
      return nextPersisted;
    });
  },
}));
