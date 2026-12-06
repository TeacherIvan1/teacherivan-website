import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flame,
  Gift,
  Headphones,
  Pin,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Target,
  Video,
} from 'lucide-react';
import { useAuthStore } from '../modules/auth/authStore';
import { authFetch } from '../modules/auth/authHeaders';
import { getApiUrl } from '../config/api';
import {
  getStudentBookingsCache,
  saveStudentBookingsCache,
  type BookingRecord,
} from '../modules/auth/vaultSync';
import { useTranslation } from '../modules/i18n/languageStore';
import { useSprintStore } from '../modules/sprint/sprintStore';
import { useNavigationStore } from '../modules/navigation/navigationStore';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import {
  buildPersonalizedPathSections,
  getDefaultSectionIdForBand,
  type PathLessonNode,
} from '../modules/curriculum/pathCurriculum';
import {
  computeStudentStageSnapshot,
  usePathStore,
} from '../modules/curriculum/pathStore';
import { RiggedCharacter } from './RiggedCharacter';
import { UnitGuidebookModal } from './UnitGuidebookModal';
import { SectionOverviewModal } from './SectionOverviewModal';

const STAGGER_OFFSETS = [0, 52, 74, 38, -32, -62, -24];

export interface DuolingoPathViewProps {
  compactMobileOnly?: boolean;
}

export const DuolingoPathView: React.FC<DuolingoPathViewProps> = ({
  compactMobileOnly = false,
}) => {
  const { isEs } = useTranslation();
  const { user, ensureSessionToken } = useAuthStore();
  const { profile, completedStages, totalXp } = useSprintStore();
  const setActiveView = useNavigationStore((s) => s.setActiveView);
  const selectScenario = useTeachingStore((s) => s.selectScenario);

  const {
    selectedSectionId,
    selectedUnitId,
    completedLessonIds,
    lessonResults,
    customPathLessons,
    streakDays,
    totalPathXp,
    selectSection,
    openLessonSimulator,
  } = usePathStore();

  const [viewMode, setViewMode] = useState<'winding' | 'weekly'>('winding');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isGuidebookOpen, setIsGuidebookOpen] = useState(false);
  const [isOverviewOpen, setIsOverviewOpen] = useState(false);
  const [pinSuccessMsg, setPinSuccessMsg] = useState<string | null>(null);

  const targetLevel = user?.learningGoals?.targetLevel || profile.cefrLevel || 'B1';
  const primaryGoal = user?.learningGoals?.primaryGoal || 'Daily Conversational Fluency';
  const focusSkill = user?.learningGoals?.focusSkill || 'Speaking Fluency & Pronunciation';
  const personalObjective =
    user?.learningGoals?.personalObjective ||
    'Speak English with confidence in real conversations';

  const sections = useMemo(
    () =>
      buildPersonalizedPathSections({
        targetLevel,
        primaryGoal,
        focusSkill,
        personalObjective,
        customLessons: customPathLessons,
      }),
    [targetLevel, primaryGoal, focusSkill, personalObjective, customPathLessons]
  );

  const defaultSectionId = getDefaultSectionIdForBand(sections, targetLevel);
  const activeSection =
    sections.find((s) => s.id === selectedSectionId) ||
    sections.find((s) => s.id === defaultSectionId) ||
    sections[0];

  const activeUnit =
    activeSection.units.find((u) => u.id === selectedUnitId) ||
    activeSection.units.find((u) =>
      u.nodes.some((n) => !completedLessonIds.includes(n.id))
    ) ||
    activeSection.units[0];

  const stageSnapshot = useMemo(
    () =>
      computeStudentStageSnapshot({
        sections,
        selectedSectionId: activeSection.id,
        selectedUnitId: activeUnit.id,
        targetLevel,
        completedLessonIds,
        lessonResults,
        completedSprintStages: completedStages,
        focusSkill,
        weakCompetency: profile.weakCompetency,
        isEs,
      }),
    [
      sections,
      activeSection.id,
      activeUnit.id,
      targetLevel,
      completedLessonIds,
      lessonResults,
      completedStages,
      focusSkill,
      profile.weakCompetency,
      isEs,
    ]
  );

  const completedSet = new Set(completedLessonIds);
  const nextActiveNode =
    activeUnit.nodes.find((n) => !completedSet.has(n.id)) ||
    activeUnit.nodes[activeUnit.nodes.length - 1];

  const selectedNode =
    activeUnit.nodes.find((n) => n.id === selectedNodeId) || null;

  // Plan tier & Mon-Fri booked classes
  const userPlan = user?.plan || (user?.role === 'admin' ? 'executive' : 'free');
  const maxWeeklyClasses =
    user?.role === 'admin'
      ? 5
      : userPlan === 'executive'
      ? 5
      : userPlan === 'pro'
      ? 3
      : 0;

  const normEmail = (user?.email || '').toLowerCase().trim();
  const cachedBookings = getStudentBookingsCache();
  const myBookings: BookingRecord[] = cachedBookings.filter(
    (b) =>
      b.studentId === user?.id ||
      (normEmail && b.studentEmail.toLowerCase().trim() === normEmail)
  );

  const handlePinForClass = async (node: PathLessonNode) => {
    const targetBooking = myBookings[0];
    if (!targetBooking) {
      setActiveView('schedule');
      return;
    }

    const existing = targetBooking.focusLessons || [];
    const nextItem = {
      id: node.id,
      title: isEs ? node.titleEs : node.titleEn,
      cefrBand: node.cefrBand,
      unitLabel: `S${node.sectionNumber}·U${node.unitNumber}`,
      source: node.source || 'path',
    };
    const merged = existing.some((f) => f.id === node.id)
      ? existing
      : [...existing, nextItem].slice(0, 4);

    // Update local cache immediately
    const updatedBookings = cachedBookings.map((b) =>
      b.id === targetBooking.id
        ? { ...b, focusLessons: merged, studentStageSnapshot: stageSnapshot }
        : b
    );
    saveStudentBookingsCache(updatedBookings);

    try {
      await ensureSessionToken();
      await authFetch(getApiUrl(`/api/bookings/${targetBooking.id}/focus-lessons`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          focusLessons: merged,
          studentStageSnapshot: stageSnapshot,
        }),
      });
    } catch {}

    setPinSuccessMsg(
      isEs
        ? `Fijada para tu clase del ${targetBooking.dayOfWeek} (${targetBooking.startTime})`
        : `Pinned for your ${targetBooking.dayOfWeek} (${targetBooking.startTime}) class`
    );
    setTimeout(() => setPinSuccessMsg(null), 3500);
  };

  const renderNodeIcon = (node: PathLessonNode, isCompleted: boolean) => {
    if (isCompleted) {
      return <Check size={24} strokeWidth={3} aria-hidden="true" />;
    }
    if (node.kind === 'chest') {
      return <Gift size={24} aria-hidden="true" />;
    }
    if (node.kind === 'review') {
      return <Award size={24} aria-hidden="true" />;
    }
    if (node.kind === 'custom') {
      return <Sparkles size={22} aria-hidden="true" />;
    }
    return <Star size={22} fill="currentColor" aria-hidden="true" />;
  };

  const weekdayCards = [
    { dayKey: 'Monday', shortEs: 'Lunes', shortEn: 'Monday', sprintIdx: 0 },
    { dayKey: 'Tuesday', shortEs: 'Martes', shortEn: 'Tuesday', sprintIdx: 1 },
    { dayKey: 'Wednesday', shortEs: 'Miércoles', shortEn: 'Wednesday', sprintIdx: 2 },
    { dayKey: 'Thursday', shortEs: 'Jueves', shortEn: 'Thursday', sprintIdx: 3 },
    { dayKey: 'Friday', shortEs: 'Viernes', shortEn: 'Friday', sprintIdx: 4 },
  ];

  const totalDisplayXp = totalXp + totalPathXp;

  return (
    <div
      id="duolingo-path-view"
      className="space-y-4"
    >
      {/* Modals */}
      <UnitGuidebookModal
        unit={activeUnit}
        sectionNumber={activeSection.sectionNumber}
        isOpen={isGuidebookOpen}
        onClose={() => setIsGuidebookOpen(false)}
      />
      <SectionOverviewModal
        sections={sections}
        activeSectionId={activeSection.id}
        activeUnitId={activeUnit.id}
        completedLessonIds={completedLessonIds}
        isOpen={isOverviewOpen}
        onSelectUnit={(secId, unitId) => {
          selectSection(secId, unitId);
          setSelectedNodeId(null);
        }}
        onClose={() => setIsOverviewOpen(false)}
      />

      {/* 1. DUOLINGO-STYLE TOP SECTION SWITCHER & UNIT BANNER */}
      <div
        id="duolingo-section-header-bar"
        className="rounded-3xl bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30]/60 shadow-xl overflow-hidden"
      >
        {/* Top Row: Clickable Section Pill + Live Stage Stats + Guidebook */}
        <div className="px-4 sm:px-6 py-3 bg-[#091326]/70 border-b border-[#A7C7E7]/20 flex flex-wrap items-center justify-between gap-2.5">
          <button
            id="open-section-overview-btn"
            type="button"
            onClick={() => setIsOverviewOpen(true)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1A3153] hover:bg-[#1E3A5F] border border-[#A7C7E7]/35 text-left inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <span className="px-2 py-0.5 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-black text-[10px] uppercase tracking-[0.15em]">
              CEFR {activeSection.cefrBand}
            </span>
            <span className="font-montserrat font-extrabold text-xs uppercase tracking-wider text-[#FAFAFA]">
              {isEs
                ? `Sección ${activeSection.sectionNumber} · Unidad ${activeUnit.unitNumber}`
                : `Section ${activeSection.sectionNumber} · Unit ${activeUnit.unitNumber}`}
            </span>
            <ChevronDown size={14} className="text-[#E09B30]" aria-hidden="true" />
          </button>

          {/* Live Stage Metrics + Guidebook CTA */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              id="duolingo-live-stage-pill"
              className="px-2.5 py-1 rounded-full bg-[#1A3153] border border-[#A7C7E7]/30 text-[11px] font-mono font-bold text-[#A7C7E7] tabular-nums"
            >
              {isEs
                ? `Lección ${stageSnapshot.lessonNumber} • ${stageSnapshot.completedLessonsCount}/${stageSnapshot.totalLessonsCount} • ${stageSnapshot.weeklyCompletionPct}%`
                : `Lesson ${stageSnapshot.lessonNumber} • ${stageSnapshot.completedLessonsCount}/${stageSnapshot.totalLessonsCount} • ${stageSnapshot.weeklyCompletionPct}%`}
            </span>

            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E09B30]/15 border border-[#E09B30]/40 text-[#E09B30] text-[11px] font-montserrat font-bold tabular-nums">
              <Flame size={12} aria-hidden="true" />
              <span>
                {streakDays}d • {totalDisplayXp} XP
              </span>
            </span>

            <button
              id="open-unit-guidebook-btn"
              type="button"
              onClick={() => setIsGuidebookOpen(true)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition-colors"
            >
              <BookOpen size={14} aria-hidden="true" />
              <span>{isEs ? 'Guía' : 'Guidebook'}</span>
            </button>
          </div>
        </div>

        {/* Unit Banner Body */}
        <div className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <span className="text-[11px] font-montserrat font-bold uppercase tracking-[0.15em] text-[#E09B30]">
              {isEs ? activeSection.titleEs : activeSection.titleEn}
            </span>
            <h3 className="font-montserrat font-black text-lg sm:text-xl text-[#FAFAFA] tracking-tight">
              {isEs ? activeUnit.titleEs : activeUnit.titleEn}
            </h3>
            <p className="font-inter text-xs text-[#A7C7E7] leading-relaxed">
              {isEs ? activeUnit.canDoEs : activeUnit.canDoEn}
            </p>
          </div>

          {/* Mode Toggle: Winding Path vs Weekly Path (Mon-Fri) */}
          <div
            role="tablist"
            aria-label={isEs ? 'Vista de ruta' : 'Path view mode'}
            className="inline-flex p-1 rounded-2xl bg-[#091326] border border-[#A7C7E7]/25 shrink-0 self-start sm:self-center"
          >
            <button
              id="path-mode-winding-btn"
              type="button"
              role="tab"
              aria-selected={viewMode === 'winding'}
              onClick={() => setViewMode('winding')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-montserrat font-bold uppercase tracking-wider cursor-pointer transition-all ${
                viewMode === 'winding'
                  ? 'bg-[#E09B30] text-[#091326]'
                  : 'text-[#A7C7E7] hover:text-[#FAFAFA]'
              }`}
            >
              {isEs ? 'Mapa de Ruta' : 'Winding Path'}
            </button>
            <button
              id="path-mode-weekly-btn"
              type="button"
              role="tab"
              aria-selected={viewMode === 'weekly'}
              onClick={() => setViewMode('weekly')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-montserrat font-bold uppercase tracking-wider cursor-pointer transition-all ${
                viewMode === 'weekly'
                  ? 'bg-[#E09B30] text-[#091326]'
                  : 'text-[#A7C7E7] hover:text-[#FAFAFA]'
              }`}
            >
              {isEs ? 'Semana Lun–Vie' : 'Weekly (Mon–Fri)'}
            </button>
          </div>
        </div>
      </div>

      {/* Pin Confirmation Banner */}
      {pinSuccessMsg && (
        <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-montserrat font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
          <span>{pinSuccessMsg}</span>
        </div>
      )}

      {/* 2A. WINDING PATH VIEW */}
      {viewMode === 'winding' ? (
        <div
          id="duolingo-winding-path-canvas"
          className={`relative rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-lg ${
            compactMobileOnly ? 'p-4' : 'p-5 sm:p-8'
          }`}
        >
          {/* Decorative Companion Character Floating Stage Cards */}
          <div className="hidden lg:flex items-center justify-between pointer-events-none mb-2">
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)]">
              <div className="w-11 h-11 rounded-xl bg-[#1A3153] p-0.5 overflow-hidden">
                <RiggedCharacter persona="teacher-ivan" state="idle" className="w-full h-full" />
              </div>
              <div className="text-left">
                <div className="font-montserrat font-bold text-xs text-[var(--text-primary)]">
                  Teacher Ivan
                </div>
                <div className="text-[11px] font-inter text-[var(--text-secondary)]">
                  {isEs ? 'Tu mentor 1-a-1' : 'Your 1-on-1 Coach'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)]">
              <div className="text-right">
                <div className="font-montserrat font-bold text-xs text-[var(--text-primary)]">
                  Emma AI
                </div>
                <div className="text-[11px] font-inter text-[var(--text-secondary)]">
                  {isEs ? 'Práctica Oral 24/7' : '24/7 Speaking Partner'}
                </div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-[#1A3153] p-0.5 overflow-hidden">
                <RiggedCharacter persona="emma" state="happy" className="w-full h-full" />
              </div>
            </div>
          </div>

          {/* Vertical Sinuous Node Trail */}
          <div className="relative flex flex-col items-center py-4 space-y-6">
            {activeUnit.nodes.map((node, index) => {
              const offsetX = STAGGER_OFFSETS[index % STAGGER_OFFSETS.length];
              const isCompleted = completedSet.has(node.id);
              const isActive = nextActiveNode?.id === node.id && !isCompleted;
              const isSelected = selectedNode?.id === node.id;
              const result = lessonResults[node.id];

              return (
                <div
                  key={node.id}
                  className="relative flex flex-col items-center w-full"
                >
                  {/* Vertical dashed spine connector between nodes */}
                  {index > 0 && (
                    <div
                      aria-hidden="true"
                      className="w-0.5 h-6 -mt-6 mb-1 border-l-2 border-dashed border-[#A7C7E7]/50"
                      style={{ transform: `translateX(${offsetX * 0.5}px)` }}
                    />
                  )}

                  <div
                    className="relative flex flex-col items-center transition-transform duration-300"
                    style={{ transform: `translateX(${offsetX}px)` }}
                  >
                    {/* Floating START / CONTINUE pill above the next active node */}
                    {isActive && (
                      <div className="mb-2 px-3 py-1 rounded-full bg-[#1A3153] border-2 border-[#E09B30] text-[#E09B30] font-montserrat font-black text-[10px] uppercase tracking-[0.15em] shadow-md animate-bounce whitespace-nowrap">
                        {isEs ? `EMPEZAR +${node.xpReward} XP` : `START +${node.xpReward} XP`}
                      </div>
                    )}

                    {/* Circular 3D Node Button */}
                    <button
                      id={`path-node-btn-${node.id}`}
                      type="button"
                      onClick={() =>
                        setSelectedNodeId((curr) => (curr === node.id ? null : node.id))
                      }
                      aria-label={isEs ? node.titleEs : node.titleEn}
                      aria-expanded={isSelected}
                      className={`relative w-[72px] h-[72px] rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer active:translate-y-1 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#E09B30]/50 ${
                        isCompleted
                          ? 'bg-[#10B981] text-[#091326] shadow-[0_6px_0_#047857]'
                          : isActive
                          ? 'bg-[#E09B30] text-[#091326] shadow-[0_6px_0_#9A6515] ring-4 ring-[#E09B30]/25'
                          : node.kind === 'custom'
                          ? 'bg-[#1A3153] text-[#E09B30] border-2 border-[#E09B30] shadow-[0_6px_0_#091326]'
                          : 'bg-[#1A3153] text-[#FAFAFA] border-2 border-[#A7C7E7]/50 shadow-[0_6px_0_#091326] hover:border-[#E09B30]'
                      }`}
                    >
                      {renderNodeIcon(node, isCompleted)}
                      {node.kind === 'custom' && (
                        <span className="absolute -top-1 -right-2 px-1.5 py-0.5 rounded-full bg-[#E09B30] text-[#091326] text-[8px] font-montserrat font-black uppercase">
                          {isEs ? 'Tuya' : 'Custom'}
                        </span>
                      )}
                    </button>

                    {/* Concise Node Label */}
                    <div className="mt-2 text-center max-w-[200px]">
                      <div className="font-montserrat font-bold text-xs text-[var(--text-primary)] leading-snug">
                        {isEs ? node.titleEs : node.titleEn}
                      </div>
                      {result ? (
                        <div className="text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {result.accuracy}% • +{result.xpEarned} XP
                        </div>
                      ) : (
                        <div className="text-[10px] font-inter text-[var(--text-secondary)]">
                          {node.durationMin} min • +{node.xpReward} XP
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Inline Action Popover when clicked */}
                  {isSelected && (
                    <div
                      id={`path-node-popover-${node.id}`}
                      className="mt-3 w-full max-w-md p-4 sm:p-5 rounded-2xl bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30] shadow-2xl space-y-3 animate-in fade-in duration-150 z-10"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-full bg-[#E09B30] text-[#091326] text-[10px] font-montserrat font-black uppercase tracking-[0.15em]">
                              CEFR {node.cefrBand}
                            </span>
                            <span className="text-[11px] font-mono text-[#A7C7E7] tabular-nums">
                              {node.exercises.length}{' '}
                              {isEs ? 'actividades' : 'exercises'} • +{node.xpReward} XP
                            </span>
                          </div>
                          <h4 className="font-montserrat font-extrabold text-sm sm:text-base text-[#FAFAFA]">
                            {isEs ? node.titleEs : node.titleEn}
                          </h4>
                          <p className="font-inter text-xs text-[#A7C7E7]">
                            {isEs ? node.subtitleEs : node.subtitleEn}
                          </p>
                        </div>

                        <div className="w-12 h-12 rounded-2xl bg-[#091326] border border-[#E09B30]/40 p-0.5 shrink-0">
                          <RiggedCharacter
                            persona={index % 2 === 0 ? 'teacher-ivan' : 'emma'}
                            state={isCompleted ? 'happy' : 'speaking'}
                            className="w-full h-full"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          id={`start-path-lesson-btn-${node.id}`}
                          type="button"
                          onClick={() => {
                            setSelectedNodeId(null);
                            openLessonSimulator(node);
                          }}
                          className="flex-1 min-h-[44px] px-5 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-md cursor-pointer"
                        >
                          {isCompleted ? (
                            <RotateCcw size={14} aria-hidden="true" />
                          ) : (
                            <Play size={14} fill="currentColor" aria-hidden="true" />
                          )}
                          <span>
                            {isCompleted
                              ? isEs
                                ? 'Practicar Lección'
                                : 'Practice Again'
                              : isEs
                              ? `Empezar +${node.xpReward} XP`
                              : `Start +${node.xpReward} XP`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePinForClass(node)}
                          className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#091326]/70 hover:bg-[#091326] border border-[#A7C7E7]/40 text-[#A7C7E7] hover:text-[#FAFAFA] font-montserrat font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                          title={
                            isEs
                              ? 'Practicar esta lección en tu clase semanal 1-a-1'
                              : 'Practice this lesson in your 1-on-1 weekly class'
                          }
                        >
                          <Pin size={13} className="text-[#E09B30]" aria-hidden="true" />
                          <span>
                            {myBookings.length > 0
                              ? isEs
                                ? 'Fijar para Clase'
                                : 'Focus in Class'
                              : isEs
                              ? 'Agendar Clase'
                              : 'Book Class'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* 2B. WEEKLY PATH (MON–FRI) SYNCED WITH BOOKINGS & AUTONOMOUS TRACK */
        <div
          id="duolingo-weekly-path-view"
          className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-lg p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <div>
              <h4 className="font-montserrat font-extrabold text-sm sm:text-base text-[var(--text-primary)]">
                {isEs
                  ? 'Ruta Semanal Sincronizada (Lunes a Viernes)'
                  : 'Synchronized Weekly Path (Monday–Friday)'}
              </h4>
              <p className="font-inter text-xs text-[var(--text-secondary)]">
                {maxWeeklyClasses > 0
                  ? isEs
                    ? `Plan ${userPlan.toUpperCase()} (${maxWeeklyClasses} clases 1-a-1/sem, 14:00–20:00 BOT) + práctica autónoma diaria.`
                    : `${userPlan.toUpperCase()} Plan (${maxWeeklyClasses} live 1-on-1 classes/wk, 14:00–20:00 BOT) + daily practice nodes.`
                  : isEs
                  ? 'Ruta Autónoma 24/7: completa tu lección diaria y refuerza en el Simulador de Voz o Generador de Lecciones.'
                  : 'Autonomous 24/7 Path: complete each daily lesson and practice in the Voice Lab or Lesson Generator.'}
              </p>
            </div>

            {maxWeeklyClasses > 0 && (
              <button
                type="button"
                onClick={() => setActiveView('schedule')}
                className="px-4 py-2 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Calendar size={13} aria-hidden="true" />
                <span>{isEs ? 'Gestionar Clases' : 'Manage Classes'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {weekdayCards.map((day, idx) => {
              const unitNode = activeUnit.nodes[idx] || activeUnit.nodes[0];
              const bookingForDay = myBookings.find((b) => b.dayOfWeek === day.dayKey);
              const isNodeDone = unitNode ? completedSet.has(unitNode.id) : false;

              return (
                <div
                  key={day.dayKey}
                  className={`p-4 rounded-2xl border-2 flex flex-col justify-between gap-3 ${
                    bookingForDay
                      ? 'bg-[#1A3153] text-[#FAFAFA] border-[#E09B30] shadow-md'
                      : isNodeDone
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-[var(--text-primary)]'
                      : 'bg-[var(--bg-sunken)]/60 border-[var(--border-hairline)] text-[var(--text-primary)]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[10px] font-montserrat font-black uppercase tracking-[0.15em] ${
                          bookingForDay
                            ? 'text-[#E09B30]'
                            : 'text-[#9A6515] dark:text-[#E09B30]'
                        }`}
                      >
                        D{idx + 1} • {isEs ? day.shortEs : day.shortEn}
                      </span>
                      {isNodeDone && (
                        <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                      )}
                    </div>

                    <div className="font-montserrat font-bold text-xs leading-snug">
                      {unitNode
                        ? isEs
                          ? unitNode.titleEs
                          : unitNode.titleEn
                        : isEs
                        ? 'Práctica Diaria'
                        : 'Daily Practice'}
                    </div>

                    {bookingForDay ? (
                      <div className="p-2 rounded-xl bg-[#091326]/70 border border-[#E09B30]/40 text-[11px] space-y-1">
                        <div className="flex items-center gap-1 text-[#E09B30] font-bold">
                          <Video size={12} aria-hidden="true" />
                          <span>
                            {bookingForDay.startTime}–{bookingForDay.endTime} BOT
                          </span>
                        </div>
                        <div className="text-[#A7C7E7] text-[10px]">
                          {isEs ? 'Clase 1-a-1 en vivo' : 'Live 1-on-1 session'}
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`text-[11px] font-inter flex items-center gap-1 ${
                          bookingForDay ? 'text-[#A7C7E7]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        <Clock size={11} aria-hidden="true" />
                        <span>10–15 min AI</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    {unitNode && (
                      <button
                        type="button"
                        onClick={() =>
                          openLessonSimulator(
                            unitNode,
                            bookingForDay
                              ? {
                                  bookingId: bookingForDay.id,
                                  studentName: user?.fullName,
                                  isLiveClassMode: true,
                                }
                              : undefined
                          )
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Play size={12} fill="currentColor" aria-hidden="true" />
                        <span>{isEs ? 'Practicar' : 'Practice'}</span>
                      </button>
                    )}

                    {idx === 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          selectScenario(unitNode?.voiceScenarioPreset || 'casual-coffee');
                          setActiveView('simulator');
                        }}
                        className="w-full py-1.5 px-2.5 rounded-xl border border-[#A7C7E7]/40 text-[10px] font-montserrat font-bold text-[#9A6515] dark:text-[#A7C7E7] hover:border-[#E09B30] inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Headphones size={11} aria-hidden="true" />
                        <span>{isEs ? 'Voz 24/7' : 'Voice Lab'}</span>
                      </button>
                    )}

                    {maxWeeklyClasses > 0 && !bookingForDay && (
                      <button
                        type="button"
                        onClick={() => setActiveView('schedule')}
                        className="w-full py-1 text-[10px] font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] hover:underline inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Target size={10} aria-hidden="true" />
                        <span>{isEs ? '+ Reservar 1-a-1' : '+ Book 1-on-1'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default DuolingoPathView;
