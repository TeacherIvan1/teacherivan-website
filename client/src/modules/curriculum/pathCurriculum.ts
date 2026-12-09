import {
  GOAL_TRACKS,
  WEEKDAY_SCHEDULE,
  cefrBandToLearnerLevel,
  getGoalTrackMeta,
  normalizeCefrBand,
  resolveGoalKey,
  type GoalTrackMeta,
  type NodePedagogicalRole,
  type PathExercise,
  type PathExerciseType,
  type PathLessonNode,
  type PathSection,
  type PathUnit,
  type StudyGoalKey,
  type UnitGuidebook,
  type WeekdayKey,
} from './pathTypes';
import { buildDailyFluencyPath } from './paths/dailyFluencyPath';
import { buildJobInterviewsPath } from './paths/jobInterviewsPath';
import { buildScholarshipPath } from './paths/scholarshipPath';
import { buildIeltsPrepPath } from './paths/ieltsPrepPath';
import { buildBusinessExecutivePath } from './paths/businessExecutivePath';

export type {
  GoalTrackMeta,
  NodePedagogicalRole,
  PathExercise,
  PathExerciseType,
  PathLessonNode,
  PathSection,
  PathUnit,
  StudyGoalKey,
  UnitGuidebook,
  WeekdayKey,
};
export {
  GOAL_TRACKS,
  WEEKDAY_SCHEDULE,
  cefrBandToLearnerLevel,
  getGoalTrackMeta,
  normalizeCefrBand,
  resolveGoalKey,
};

const GOAL_PATH_BUILDERS: Record<StudyGoalKey, () => PathSection[]> = {
  'daily-fluency': buildDailyFluencyPath,
  'job-interviews': buildJobInterviewsPath,
  'university-scholarship': buildScholarshipPath,
  'ielts-prep': buildIeltsPrepPath,
  'business-executive': buildBusinessExecutivePath,
};

export function buildPersonalizedPathSections(params: {
  targetLevel?: string;
  primaryGoal?: string;
  focusSkill?: string;
  personalObjective?: string;
}): PathSection[] {
  const { primaryGoal, focusSkill, personalObjective } = params;
  const goalKey = resolveGoalKey(primaryGoal);
  const builder = GOAL_PATH_BUILDERS[goalKey] || GOAL_PATH_BUILDERS['daily-fluency'];
  const baseSections = builder();

  const cleanSkill = focusSkill?.trim();

  if (!cleanSkill) {
    return baseSections;
  }

  return baseSections.map((section) => ({
    ...section,
    units: section.units.map((unit) => ({
      ...unit,
      nodes: unit.nodes.map((node) => ({
        ...node,
        focusSkill: cleanSkill || node.focusSkill,
      })),
    })),
  }));
}

export function getDefaultSectionIdForBand(sections: PathSection[], targetLevel?: string): string {
  const weekOne = sections.find((s) => s.weekNumber === 1 || s.id === 'week-1');
  if (weekOne) return weekOne.id;
  const band = normalizeCefrBand(targetLevel);
  const match = sections.find((s) => s.cefrBand === band);
  if (match) return match.id;
  return sections[0]?.id || 'week-1';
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
  if (lessonId.endsWith('-n-3-simulation')) {
    const migratedId = lessonId.replace(/-n-3-simulation$/, '-n-5-simulation');
    for (const sec of sections) {
      for (const unit of sec.units) {
        const found = unit.nodes.find((n) => n.id === migratedId);
        if (found) return found;
      }
    }
  }
  return null;
}

export function findLessonAcrossAllGoalPaths(lessonId: string): PathLessonNode | null {
  for (const builder of Object.values(GOAL_PATH_BUILDERS)) {
    const sections = builder();
    const found = findPathLessonById(sections, lessonId);
    if (found) return found;
  }
  return null;
}
