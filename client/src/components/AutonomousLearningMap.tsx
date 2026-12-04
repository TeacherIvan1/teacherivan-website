import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Clock,
  Lock,
  Sparkles,
  ArrowRight,
  Headphones,
  BookOpen,
  Calendar,
  Target,
  Award,
} from 'lucide-react';
import { useSprintStore } from '../modules/sprint/sprintStore';
import { useAuthStore } from '../modules/auth/authStore';
import { useNavigationStore } from '../modules/navigation/navigationStore';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import { useTranslation } from '../modules/i18n/languageStore';
import { buildClientLearningMap, type LearningMapActivity } from '../modules/curriculum/learningMapBuilder';

export interface AutonomousLearningMapProps {
  onSelectSprintDay?: (dayIndex: number) => void;
  onCloseMobileSheet?: () => void;
}

export const AutonomousLearningMap: React.FC<AutonomousLearningMapProps> = ({
  onSelectSprintDay,
  onCloseMobileSheet,
}) => {
  const { isEs } = useTranslation();
  const { user } = useAuthStore();
  const {
    profile,
    completedStages,
    completedWeeks,
    completeWeek,
    personalizedSprint,
  } = useSprintStore();
  const { setActiveView, openLessonGeneratorWith } = useNavigationStore();
  const selectScenario = useTeachingStore((s) => s.selectScenario);

  const weeks = useMemo(
    () =>
      buildClientLearningMap({
        targetLevel: user?.learningGoals?.targetLevel || profile.cefrLevel,
        primaryGoal: user?.learningGoals?.primaryGoal,
        focusSkill: user?.learningGoals?.focusSkill,
        personalObjective: user?.learningGoals?.personalObjective,
        plan: user?.plan || (user?.role === 'admin' ? 'executive' : 'free'),
        completedStages,
        completedWeeks,
        serverMap: personalizedSprint?.learningMap,
      }),
    [
      user?.learningGoals,
      user?.plan,
      user?.role,
      profile.cefrLevel,
      completedStages,
      completedWeeks,
      personalizedSprint?.learningMap,
    ]
  );

  const currentDefaultWeek = weeks.find((w) => w.status === 'current')?.week || 1;
  const [selectedWeekNum, setSelectedWeekNum] = useState<number>(currentDefaultWeek);

  const selectedWeek = weeks.find((w) => w.week === selectedWeekNum) || weeks[0];

  const handleLaunchActivity = (act: LearningMapActivity) => {
    if (act.actionView === 'path' && typeof act.dayIndex === 'number') {
      onSelectSprintDay?.(act.dayIndex);
      onCloseMobileSheet?.();
      return;
    }

    if (act.actionView === 'simulator') {
      if (act.scenarioId) {
        selectScenario(act.scenarioId);
      }
      setActiveView('simulator');
      onCloseMobileSheet?.();
      return;
    }

    if (act.actionView === 'lesson-generator') {
      openLessonGeneratorWith({
        cefrLevel: act.cefrBand,
        topic: act.lessonTopic || selectedWeek.titleEn,
        focusSkill: user?.learningGoals?.focusSkill,
        learningGoal: user?.learningGoals?.primaryGoal,
      });
      onCloseMobileSheet?.();
      return;
    }

    if (act.actionView === 'schedule') {
      setActiveView('schedule');
      onCloseMobileSheet?.();
    }
  };

  const renderActivityIcon = (kind: LearningMapActivity['kind']) => {
    switch (kind) {
      case 'voice_lab':
        return <Headphones size={15} className="text-[#E09B30]" aria-hidden="true" />;
      case 'custom_lesson':
        return <BookOpen size={15} className="text-[#E09B30]" aria-hidden="true" />;
      case 'live_class':
        return <Calendar size={15} className="text-[#E09B30]" aria-hidden="true" />;
      default:
        return <Target size={15} className="text-[#E09B30]" aria-hidden="true" />;
    }
  };

  return (
    <section
      id="autonomous-learning-map"
      aria-label={isEs ? 'Mapa de Aprendizaje Multi-Semanal' : 'Multi-Week Autonomous Learning Map'}
      className="p-5 sm:p-6 rounded-3xl bg-[var(--bg-surface)] dark:bg-[#12223a] border border-[var(--border-hairline)] dark:border-[#A7C7E7]/25 shadow-xl space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1A3153] text-[#E09B30] text-[11px] font-montserrat font-bold uppercase tracking-wider">
            <Compass size={13} aria-hidden="true" />
            <span>{isEs ? 'Mapa de Aprendizaje (4 Semanas)' : '4-Week Autonomous Learning Map'}</span>
          </div>
          <h3 className="font-montserrat font-extrabold text-base sm:text-xl text-[var(--text-primary)] tracking-tight">
            {isEs
              ? 'Tu Progresión MCER Hacia Tu Objetivo Personal'
              : 'Your CEFR Progression Toward Your Personal Objective'}
          </h3>
        </div>

        <span className="px-3 py-1.5 rounded-xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] text-xs font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] inline-flex items-center gap-1.5 self-start sm:self-center">
          <Clock size={13} aria-hidden="true" />
          <span>{isEs ? selectedWeek.estimatedPaceEs : selectedWeek.estimatedPaceEn}</span>
        </span>
      </div>

      {/* Interactive SVG Connector Visual Path */}
      <div className="relative pt-1">
        {/* Desktop horizontal SVG spine */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 12"
          preserveAspectRatio="none"
          className="hidden md:block w-full h-3 mb-2 text-[#A7C7E7]/40"
        >
          <line x1="60" y1="6" x2="740" y2="6" stroke="currentColor" strokeWidth="2" strokeDasharray="6 6" />
          <circle cx="60" cy="6" r="4" fill="#E09B30" />
          <circle cx="286" cy="6" r="4" fill="#E09B30" />
          <circle cx="513" cy="6" r="4" fill="#A7C7E7" />
          <circle cx="740" cy="6" r="4" fill="#A7C7E7" />
        </svg>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3" role="tablist" aria-label={isEs ? 'Semanas del mapa' : 'Learning map weeks'}>
          {weeks.map((wk) => {
            const isSelected = selectedWeekNum === wk.week;
            const isCompleted = wk.status === 'completed';
            const isCurrent = wk.status === 'current';

            return (
              <button
                key={wk.week}
                id={`learning-map-week-${wk.week}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedWeekNum(wk.week)}
                className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                  isSelected
                    ? 'bg-[#1A3153] text-[#FAFAFA] border-[#E09B30] shadow-lg ring-2 ring-[#E09B30]/30'
                    : isCompleted
                    ? 'bg-[var(--bg-sunken)] border-emerald-500/50 text-[var(--text-primary)] hover:border-[#E09B30]'
                    : 'bg-[var(--bg-sunken)]/70 border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#E09B30]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-montserrat font-black uppercase tracking-wider ${
                      isSelected
                        ? 'bg-[#E09B30] text-[#091326]'
                        : isCompleted
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        : isCurrent
                        ? 'bg-[#E09B30]/20 text-[#9A6515] dark:text-[#E09B30]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {isEs ? `Semana ${wk.week}` : `Week ${wk.week}`}
                  </span>

                  {isCompleted ? (
                    <CheckCircle2 size={15} className="text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : isCurrent ? (
                    <Sparkles size={14} className="text-[#E09B30] shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock size={13} className="opacity-60 shrink-0" aria-hidden="true" />
                  )}
                </div>

                <div>
                  <div className={`text-[11px] font-mono font-bold ${isSelected ? 'text-[#E09B30]' : 'text-[#9A6515] dark:text-[#E09B30]'}`}>
                    CEFR {wk.cefrCode}
                  </div>
                  <div className="font-montserrat font-bold text-xs leading-snug line-clamp-2 mt-0.5">
                    {isEs ? wk.titleEs.replace(/^Semana \d:\s*/i, '') : wk.titleEn.replace(/^Week \d:\s*/i, '')}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Week Inspector Panel */}
      <div
        id="learning-map-week-inspector"
        className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-sunken)] dark:bg-[#091326]/70 border border-[var(--border-hairline)] space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-[#1A3153] text-[#FAFAFA] text-[10px] font-montserrat font-bold uppercase tracking-wider inline-flex items-center gap-1">
                <Award size={11} className="text-[#E09B30]" aria-hidden="true" />
                <span>MCER / CEFR {selectedWeek.cefrCode}</span>
              </span>
              <span className="text-[11px] font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] uppercase">
                {selectedWeek.status === 'completed'
                  ? isEs
                    ? 'Hito Completado'
                    : 'Completed'
                  : selectedWeek.status === 'current'
                  ? isEs
                    ? 'En Curso'
                    : 'Active Milestone'
                  : isEs
                  ? 'Vista Previa'
                  : 'Upcoming Preview'}
              </span>
            </div>
            <h4 className="font-montserrat font-extrabold text-sm sm:text-base text-[var(--text-primary)]">
              {isEs ? selectedWeek.titleEs : selectedWeek.titleEn}
            </h4>
            <p className="font-inter text-xs text-[var(--text-secondary)] leading-relaxed">
              <strong className="text-[var(--text-primary)]">Can-Do:</strong>{' '}
              {isEs ? selectedWeek.canDoEs : selectedWeek.canDoEn}
            </p>
          </div>

          {selectedWeek.status !== 'completed' && (
            <button
              type="button"
              id={`learning-map-complete-week-${selectedWeek.week}`}
              onClick={() => completeWeek(selectedWeek.week)}
              className="px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[#E09B30]/50 hover:bg-[#E09B30] hover:text-[#091326] text-[#9A6515] dark:text-[#E09B30] font-montserrat font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <CheckCircle2 size={14} />
              <span>{isEs ? 'Marcar Semana Lista (+100 XP)' : 'Mark Week Complete (+100 XP)'}</span>
            </button>
          )}
        </div>

        {/* Focus Areas Pills */}
        <div className="flex flex-wrap gap-1.5">
          {(isEs ? selectedWeek.focusAreasEs : selectedWeek.focusAreasEn).map((area, idx) => (
            <span
              key={idx}
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-inter font-medium text-[var(--text-primary)]"
            >
              {area}
            </span>
          ))}
        </div>

        {/* Interactive Launchable Week Activities */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {selectedWeek.activities.map((act) => (
            <button
              key={act.id}
              type="button"
              onClick={() => handleLaunchActivity(act)}
              className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#E09B30] text-left transition-all flex items-center justify-between gap-2 cursor-pointer group"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#1A3153] flex items-center justify-center shrink-0">
                  {renderActivityIcon(act.kind)}
                </div>
                <span className="font-montserrat font-bold text-xs text-[var(--text-primary)] truncate">
                  {isEs ? act.titleEs : act.titleEn}
                </span>
              </div>
              <ArrowRight
                size={13}
                className="text-[#9A6515] dark:text-[#E09B30] shrink-0 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

export default AutonomousLearningMap;
