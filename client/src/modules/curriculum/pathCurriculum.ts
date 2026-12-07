import {
  GOAL_TRACKS,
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
};
export {
  GOAL_TRACKS,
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

  const cleanObjective = personalObjective?.trim();
  const cleanSkill = focusSkill?.trim();

  if (!cleanObjective && !cleanSkill) {
    return baseSections;
  }

  return baseSections.map((section) => ({
    ...section,
    units: section.units.map((unit) => ({
      ...unit,
      nodes: unit.nodes.map((node) => {
        const nextSkill = cleanSkill || node.focusSkill;
        if (node.pedagogicalRole !== 'simulation' || !cleanObjective) {
          return { ...node, focusSkill: nextSkill };
        }
        return {
          ...node,
          focusSkill: nextSkill,
          exercises: node.exercises.map((ex) =>
            ex.type === 'speaking_recast'
              ? {
                  ...ex,
                  promptEn: `${ex.promptEn} (Goal tie-in: "${cleanObjective}")`,
                  promptEs: `${ex.promptEs} (Conéctalo con tu meta: "${cleanObjective}")`,
                }
              : ex
          ),
        };
      }),
    })),
  }));
}

export function getDefaultSectionIdForBand(sections: PathSection[], targetLevel?: string): string {
  const band = normalizeCefrBand(targetLevel);
  const match = sections.find((s) => s.cefrBand === band);
  if (match) return match.id;
  return sections[2]?.id || sections[0]?.id || 'sec-3';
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

export function findLessonAcrossAllGoalPaths(lessonId: string): PathLessonNode | null {
  for (const builder of Object.values(GOAL_PATH_BUILDERS)) {
    const sections = builder();
    const found = findPathLessonById(sections, lessonId);
    if (found) return found;
  }
  return null;
}
