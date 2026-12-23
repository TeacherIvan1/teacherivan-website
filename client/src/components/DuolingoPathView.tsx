import { localDay } from '../modules/curriculum/practiceLedger';
import { StudySummary } from './PracticeStudio';
import { isStoreApp as nativeStudio } from '../config/mobile';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flame,
  Headphones,
  Layers,
  Map as MapIcon,
  Pin,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { useScrollLock } from '../hooks/useScrollLock';
import { useAuthStore } from '../modules/auth/authStore';
import { authFetch } from '../modules/auth/authHeaders';
import { getApiUrl } from '../config/api';
import {
  BOOKINGS_UPDATED_EVENT,
  getStudentBookingsCache,
  saveStudentBookingsCache,
  getVerifiedMeetUrl,
  type BookingRecord,
} from '../modules/auth/vaultSync';
import { useTranslation } from '../modules/i18n/languageStore';
import { useSprintStore } from '../modules/sprint/sprintStore';
import { useNavigationStore } from '../modules/navigation/navigationStore';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import {
  GOAL_TRACKS,
  buildPersonalizedPathSections,
  getDefaultSectionIdForBand,
  getGoalTrackMeta,
  resolveGoalKey,
  type NodePedagogicalRole,
  type PathLessonNode,
  type StudyGoalKey,
} from '../modules/curriculum/pathCurriculum';
import {
  computeStudentStageSnapshot,
  usePathStore,
} from '../modules/curriculum/pathStore';
import { personaVoicePlayer, PERSONA_VOICE_CONFIG } from '../modules/audio/personaVoicePlayer';
import { CompactPersonaToggle } from './CompactPersonaToggle';
import { RiggedCharacter } from './RiggedCharacter';
import { UnitGuidebookModal } from './UnitGuidebookModal';
import { SectionOverviewModal } from './SectionOverviewModal';

const STAGGER_OFFSETS = [0, 42, 16, -38, 0];

const ROLE_BADGE_MAP: Record<NodePedagogicalRole, { es: string; en: string }> = {
  foundation: { es: '01 Base práctica', en: '01 Core Patterns' },
  collocations: { es: '02 Expresiones', en: '02 Expressions' },
  applied: { es: '03 Ajustes finos', en: '03 Error Lab' },
  production: { es: '04 Armado fluido', en: '04 Sentence Flow' },
  simulation: { es: '05 Práctica oral', en: '05 Live Speaking' },
};

export interface DuolingoPathViewProps {
  compactMobileOnly?: boolean;
}

export const DuolingoPathView: React.FC<DuolingoPathViewProps> = ({
  compactMobileOnly = false,
}) => {
  const { isEs } = useTranslation();
  const { user, ensureSessionToken, saveProfileGoals } = useAuthStore();
  const { profile, completedStages, totalXp } = useSprintStore();
  const setActiveView = useNavigationStore((s) => s.setActiveView);
  const persona = useTeachingStore((s) => s.persona);

  const {
    activeGoalOverride,
    selectedSectionId,
    selectedUnitId,
    completedLessonIds,
    lessonResults,
    streakDays,
    totalPathXp,
    setActiveGoalOverride,
    selectSection,
    openLessonSimulator,
  } = usePathStore();

  const [viewMode, setViewMode] = useState<'winding' | 'weekly'>('winding');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isGuidebookOpen, setIsGuidebookOpen] = useState(false);
  const [isOverviewOpen, setIsOverviewOpen] = useState(false);
  const [isGoalPickerOpen, setIsGoalPickerOpen] = useState(false);
  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const [pinSuccessMsg, setPinSuccessMsg] = useState<string | null>(null);
  const [, setBookingsSyncTick] = useState(0);

  useScrollLock(isGoalPickerOpen);

  useEffect(() => {
    if (!isGoalPickerOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsGoalPickerOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isGoalPickerOpen]);

  // Prevent scroll/swipe gestures starting over a node or switcher button from triggering accidental clicks
  const pointerStartRef = useRef<{ x: number; y: number; dragged: boolean }>({
    x: 0,
    y: 0,
    dragged: false,
  });

  const handleInteractivePointerDown = (e: React.PointerEvent) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY, dragged: false };
  };

  const handleInteractivePointerMove = (e: React.PointerEvent) => {
    const start = pointerStartRef.current;
    if (start.dragged) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      start.dragged = true;
    }
  };

  const consumeDragFlag = (): boolean => {
    const wasDragged = pointerStartRef.current.dragged;
    pointerStartRef.current.dragged = false;
    return wasDragged;
  };

  useEffect(() => {
    const bump = () => setBookingsSyncTick((v) => v + 1);
    window.addEventListener(BOOKINGS_UPDATED_EVENT, bump);
    return () => window.removeEventListener(BOOKINGS_UPDATED_EVENT, bump);
  }, []);

  const targetLevel = user?.learningGoals?.targetLevel || profile.cefrLevel || 'B1';
  const registeredGoal = user?.learningGoals?.primaryGoal || 'Daily Conversational Fluency';
  const effectiveGoalKey = activeGoalOverride || resolveGoalKey(registeredGoal);
  const activeGoalMeta = getGoalTrackMeta(effectiveGoalKey);
  const focusSkill = user?.learningGoals?.focusSkill || 'Speaking Fluency & Pronunciation';
  const personalObjective =
    user?.learningGoals?.personalObjective ||
    'Speak English clearly in real situations';

  const sections = useMemo(
    () =>
      buildPersonalizedPathSections({
        targetLevel,
        primaryGoal: activeGoalMeta.primaryGoalLabel,
        focusSkill,
        personalObjective,
      }),
    [targetLevel, activeGoalMeta.primaryGoalLabel, focusSkill, personalObjective]
  );

  const defaultSectionId = getDefaultSectionIdForBand(sections, targetLevel);
  const activeSection =
    sections.find((s) => s.id === selectedSectionId) ||
    sections.find((s) => s.id === defaultSectionId) ||
    sections[0];
  const activeSectionIndex = Math.max(
    0,
    sections.findIndex((s) => s.id === activeSection.id)
  );

  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);

  const activeUnit =
    activeSection.units.find((u) => u.id === selectedUnitId) ||
    activeSection.units.find((u) => u.nodes.some((n) => !completedSet.has(n.id))) ||
    activeSection.units[0];
  const activeUnitIndex = Math.max(
    0,
    activeSection.units.findIndex((u) => u.id === activeUnit.id)
  );

  const flatUnits = useMemo(
    () =>
      sections.flatMap((sec) =>
        sec.units.map((u) => ({ sectionId: sec.id, unit: u }))
      ),
    [sections]
  );
  const flatUnitIndex = flatUnits.findIndex(
    (entry) => entry.sectionId === activeSection.id && entry.unit.id === activeUnit.id
  );
  const prevFlatUnit = flatUnitIndex > 0 ? flatUnits[flatUnitIndex - 1] : null;
  const nextFlatUnit =
    flatUnitIndex >= 0 && flatUnitIndex < flatUnits.length - 1
      ? flatUnits[flatUnitIndex + 1]
      : null;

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

  const nextActiveNode =
    activeUnit.nodes.find((n) => !completedSet.has(n.id)) ||
    activeUnit.nodes[activeUnit.nodes.length - 1];
  const reviews = usePathStore(s=>s.reviews);
  const dueNode = sections.flatMap(section=>section.units.flatMap(unit=>unit.nodes))
    .filter(node=>completedSet.has(node.id) && reviews[node.id]?.due <= localDay())
    .sort((a,b)=>reviews[a.id].due.localeCompare(reviews[b.id].due))[0];
  const activeUnitDoneCount = activeUnit.nodes.filter((n) => completedSet.has(n.id)).length;
  const activeUnitTotalCount = activeUnit.nodes.length;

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

  const handleSelectGoalTrack = async (nextGoalKey: StudyGoalKey) => {
    setActiveGoalOverride(nextGoalKey);
    setSelectedNodeId(null);
    setIsGoalPickerOpen(false);

    const nextMeta = getGoalTrackMeta(nextGoalKey);
    if (user && user.learningGoals?.primaryGoal !== nextMeta.primaryGoalLabel) {
      setIsSavingGoal(true);
      try {
        await saveProfileGoals({
          targetLevel,
          primaryGoal: nextMeta.primaryGoalLabel,
          focusSkill,
          personalObjective,
        });
      } catch {
        // Local activeGoalOverride remains immediately active even if offline
      } finally {
        setIsSavingGoal(false);
      }
    }
  };

  const handlePinForClass = async (node: PathLessonNode) => {
    const targetBooking = myBookings[0];
    if (!targetBooking) {
      setActiveView('schedule');
      return;
    }

    const existing = targetBooking.focusLessons || [];
    const dayPrefix = isEs ? node.dayLabelEs.slice(0, 3) : node.dayLabelEn.slice(0, 3);
    const weekPrefix = isEs ? `S${node.weekNumber}` : `W${node.weekNumber}`;
    const nextItem = {
      id: node.id,
      title: isEs ? node.titleEs : node.titleEn,
      cefrBand: node.cefrBand,
      unitLabel: `${weekPrefix}·${dayPrefix}`,
      source: 'path' as const,
    };
    const merged = existing.some((f) => f.id === node.id)
      ? existing
      : [...existing, nextItem].slice(0, 4);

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
    if (node.pedagogicalRole === 'collocations') {
      return <Layers size={22} aria-hidden="true" />;
    }
    if (node.pedagogicalRole === 'applied') {
      return <Target size={22} aria-hidden="true" />;
    }
    if (node.pedagogicalRole === 'production') {
      return <BookOpen size={22} aria-hidden="true" />;
    }
    if (node.pedagogicalRole === 'simulation') {
      return <Award size={24} aria-hidden="true" />;
    }
    return <Sparkles size={22} aria-hidden="true" />;
  };

  const totalDisplayXp = totalXp + totalPathXp;
  const activeVoiceName = PERSONA_VOICE_CONFIG[persona]?.shortName || 'Ivan';

  return (
    <div id="duolingo-path-view" className="space-y-4 w-full max-w-full">
      {!nativeStudio && nextActiveNode && <StudySummary lesson={nextActiveNode} completed={activeUnitDoneCount} total={activeUnitTotalCount} launch={()=>openLessonSimulator(nextActiveNode)} review={dueNode?()=>openLessonSimulator(dueNode):undefined} />}
      {/* Modals */}
      <UnitGuidebookModal
        unit={activeUnit}
        sectionNumber={activeSection.weekNumber}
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

      {/* 1. GOAL TRACK HEADER + 8-WEEK STRIP + TUTOR VOICE SELECTOR */}
      <div
        id="duolingo-section-header-bar"
        className="rounded-3xl bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30]/60 shadow-xl overflow-x-clip"
      >
        {/* Top Row: Goal Track Switcher + 8-Week Overview + Ivan/Emma Voice Toggle */}
        <div className="px-4 sm:px-6 py-3 bg-[#091326] border-b border-[#A7C7E7]/20 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              id="goal-track-switcher-btn"
              type="button"
              onClick={() => setIsGoalPickerOpen((prev) => !prev)}
              aria-expanded={isGoalPickerOpen}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1A3153] hover:bg-[#1E3A5F] border border-[#E09B30]/50 inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Compass size={14} className="text-[#E09B30] shrink-0" aria-hidden="true" />
              <span className="font-montserrat font-extrabold text-xs text-[#FAFAFA] truncate">
                {isEs ? activeGoalMeta.shortLabelEs : activeGoalMeta.shortLabelEn}
              </span>
              <span className="text-[10px] font-montserrat font-bold uppercase text-[#E09B30]">
                {isSavingGoal ? '...' : isEs ? 'Cambiar' : 'Switch'}
              </span>
              <ChevronDown
                size={13}
                className={`text-[#E09B30] transition-transform ${isGoalPickerOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              id="open-section-overview-btn"
              type="button"
              onClick={() => setIsOverviewOpen(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1A3153] hover:bg-[#1E3A5F] border border-[#A7C7E7]/35 text-left inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <span className="px-2 py-0.5 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-black text-[10px] uppercase tracking-[0.12em]">
                {activeSection.cefrBand}
              </span>
              <span className="font-montserrat font-bold text-xs text-[#A7C7E7]">
                {isEs
                  ? `Semana ${activeSection.weekNumber}/8`
                  : `Week ${activeSection.weekNumber}/8`}
              </span>
              <ChevronDown size={13} className="text-[#A7C7E7]" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CompactPersonaToggle compact darkSurface />
            <button
              id="open-unit-guidebook-btn"
              type="button"
              onClick={() => setIsGuidebookOpen(true)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition-colors"
            >
              <BookOpen size={14} aria-hidden="true" />
              <span>{isEs ? 'Guía' : 'Guidebook'}</span>
            </button>
          </div>
        </div>

        {/* Anchored Goal Track Picker Overlay (no layout shift / accidental map scroll) */}
        {isGoalPickerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isEs ? 'Elegir objetivo de estudio' : 'Choose study objective'}
            className="fixed inset-0 z-[135] flex items-end sm:items-center justify-center sm:ti-modal-backdrop-safe bg-[#091326]/75 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsGoalPickerOpen(false);
            }}
          >
            <div
              id="goal-track-picker-drawer"
              data-lenis-prevent
              onWheel={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[min(82dvh,calc(100dvh-var(--ti-safe-top)-1rem))] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-[#0D1B30] text-[#FAFAFA] border-t-2 sm:border-2 border-[#E09B30]/60 p-4 sm:p-6 ti-sheet-bottom-safe sm:pb-6 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#A7C7E7]/20">
                <div className="text-xs font-montserrat font-extrabold uppercase tracking-wider text-[#E09B30]">
                  {isEs
                    ? 'Elige tu objetivo (8 semanas x 5 días)'
                    : 'Choose your objective (8 weeks x 5 days)'}
                </div>
                <button
                  type="button"
                  onClick={() => setIsGoalPickerOpen(false)}
                  aria-label={isEs ? 'Cerrar selector' : 'Close picker'}
                  className="w-10 h-10 rounded-full bg-[#1A3153] hover:bg-[#E09B30] hover:text-[#091326] text-[#FAFAFA] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {GOAL_TRACKS.map((track) => {
                  const isSelectedTrack = track.key === effectiveGoalKey;
                  return (
                    <button
                      key={track.key}
                      id={`select-goal-track-${track.key}`}
                      type="button"
                      onClick={() => handleSelectGoalTrack(track.key)}
                      className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left text-xs font-montserrat font-bold transition-all cursor-pointer ${
                        isSelectedTrack
                          ? 'bg-[#E09B30] text-[#091326] border-[#E09B30] shadow-sm'
                          : 'bg-[#1A3153] text-[#FAFAFA] border-[#A7C7E7]/30 hover:border-[#E09B30]'
                      }`}
                    >
                      <div>{isEs ? track.shortLabelEs : track.shortLabelEn}</div>
                      <div
                        className={`text-[10px] font-inter font-normal ${
                          isSelectedTrack ? 'text-[#091326]/85' : 'text-[#A7C7E7]'
                        }`}
                      >
                        {isEs ? '8 Semanas • 40 Unidades Lun a Vie' : '8 Weeks • 40 Mon to Fri Units'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Quick 8-Week Selector Grid (W1–W8, tap-only, no horizontal swiping) */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#122642] border-b border-[#A7C7E7]/15">
          <div
            id="week-selector-strip"
            role="tablist"
            aria-label={isEs ? 'Semanas 1 a 8' : 'Weeks 1 to 8'}
            className="grid grid-cols-4 sm:grid-cols-8 gap-1.5"
          >
            {sections.map((sec) => {
              const isWeekSelected = sec.id === activeSection.id;
              const secLessons = sec.units.flatMap((u) => u.nodes);
              const secComplete =
                secLessons.length > 0 && secLessons.every((n) => completedSet.has(n.id));
              return (
                <button
                  key={sec.id}
                  id={`select-week-tab-${sec.weekNumber}`}
                  type="button"
                  role="tab"
                  aria-selected={isWeekSelected}
                  onPointerDown={handleInteractivePointerDown}
                  onPointerMove={handleInteractivePointerMove}
                  onClick={(e) => {
                    if (consumeDragFlag()) {
                      e.preventDefault();
                      return;
                    }
                    const targetUnit =
                      sec.units.find((u) => u.nodes.some((n) => !completedSet.has(n.id))) ||
                      sec.units[0];
                    selectSection(sec.id, targetUnit?.id);
                    setSelectedNodeId(null);
                  }}
                  className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-[11px] font-montserrat font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer transition-all ${
                    isWeekSelected
                      ? 'bg-[#E09B30] text-[#091326] border-[#E09B30] shadow-xs'
                      : secComplete
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50 hover:border-emerald-300'
                      : 'bg-[#091326]/65 text-[#A7C7E7] border-[#A7C7E7]/25 hover:text-[#FAFAFA] hover:border-[#E09B30]/60'
                  }`}
                >
                  {secComplete && <Check size={11} strokeWidth={3} aria-hidden="true" />}
                  <span>{isEs ? `Sem ${sec.weekNumber}` : `W${sec.weekNumber}`}</span>
                  <span
                    className={`hidden sm:inline text-[9px] font-mono px-1 rounded ${
                      isWeekSelected
                        ? 'bg-[#091326]/15 text-[#091326]'
                        : 'bg-[#1A3153] text-[#E09B30]'
                    }`}
                  >
                    {sec.cefrBand}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Week + Daily Unit Banner & Mode Switch */}
        <div className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-montserrat font-bold uppercase tracking-[0.14em] text-[#E09B30]">
                {isEs ? activeSection.titleEs : activeSection.titleEn}
              </span>
              <span
                id="duolingo-live-stage-pill"
                className="px-2 py-0.5 rounded-full bg-[#091326] border border-[#A7C7E7]/30 text-[10px] font-mono font-bold text-[#A7C7E7] tabular-nums"
              >
                {stageSnapshot.completedUnitsCount || 0}/{stageSnapshot.totalUnitsCount || 40}{' '}
                {isEs ? 'unidades' : 'units'} • {stageSnapshot.weeklyCompletionPct}%
              </span>
              <span
                id="duolingo-daily-lessons-pill"
                className="px-2 py-0.5 rounded-full bg-[#091326] border border-[#E09B30]/45 text-[10px] font-mono font-bold text-[#E09B30] tabular-nums"
              >
                {isEs ? 'Hoy' : 'Today'}: {activeUnitDoneCount}/{activeUnitTotalCount}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E09B30]/15 border border-[#E09B30]/40 text-[#E09B30] text-[10px] font-montserrat font-bold tabular-nums">
                <Flame size={11} aria-hidden="true" />
                <span>{streakDays}d • {totalDisplayXp} XP</span>
              </span>
            </div>

            <h3 className="font-montserrat font-black text-base sm:text-xl text-[#FAFAFA] tracking-tight">
              {isEs
                ? `${activeUnit.dayLabelEs} • ${activeUnit.titleEs}`
                : `${activeUnit.dayLabelEn} • ${activeUnit.titleEn}`}
            </h3>
          </div>

          <div
            role="tablist"
            aria-label={isEs ? 'Vista del mapa' : 'Map view mode'}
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
              {isEs ? 'Mapa Interactivo' : 'Interactive Map'}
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
              {isEs ? 'Plan Lun a Vie' : 'Mon to Fri Plan'}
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

      {/* 2A. DUOLINGO-STYLE VERTICAL WINDING MAP */}
      {viewMode === 'winding' ? (
        <div
          id="duolingo-winding-path-canvas"
          className={`relative overflow-x-clip rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-lg ${
            compactMobileOnly ? 'p-4' : 'p-4 sm:p-8'
          }`}
        >
          {/* Monday–Friday 5-Unit Daily Switcher */}
          <div className="mb-4 pb-3 border-b border-[var(--border-hairline)] space-y-2">
            <div className="text-[11px] font-montserrat font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              {isEs
                ? `Semana ${activeSection.weekNumber} • Lunes a Viernes`
                : `Week ${activeSection.weekNumber} • Monday to Friday`}
            </div>

            <div
              id="weekday-unit-switcher"
              role="tablist"
              aria-label={isEs ? 'Unidades de Lunes a Viernes' : 'Monday to Friday Daily Units'}
              className="grid grid-cols-5 gap-1.5 sm:gap-2"
            >
              {activeSection.units.map((unit) => {
                const isDayActive = unit.id === activeUnit.id;
                const uDone = unit.nodes.filter((n) => completedSet.has(n.id)).length;
                const uTotal = unit.nodes.length;
                const isDayCompleted = uTotal > 0 && uDone === uTotal;

                return (
                  <button
                    key={unit.id}
                    id={`select-day-unit-${unit.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isDayActive}
                    onPointerDown={handleInteractivePointerDown}
                    onPointerMove={handleInteractivePointerMove}
                    onClick={(e) => {
                      if (consumeDragFlag()) {
                        e.preventDefault();
                        return;
                      }
                      selectSection(activeSection.id, unit.id);
                      setSelectedNodeId(null);
                    }}
                    className={`min-h-[48px] px-1.5 sm:px-3 py-1.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-0.5 ${
                      isDayActive
                        ? 'bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30] shadow-md'
                        : isDayCompleted
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-[var(--text-primary)] hover:border-[#E09B30]'
                        : 'bg-[var(--bg-sunken)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#E09B30]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`text-[10px] sm:text-xs font-montserrat font-black uppercase tracking-wider truncate ${
                          isDayActive
                            ? 'text-[#E09B30]'
                            : 'text-[#9A6515] dark:text-[#E09B30]'
                        }`}
                      >
                        <span className="sm:hidden">{isEs ? unit.shortDayEs : unit.shortDayEn}</span>
                        <span className="hidden sm:inline">{isEs ? unit.dayLabelEs : unit.dayLabelEn}</span>
                      </span>
                      {isDayCompleted ? (
                        <CheckCircle2 size={12} className="text-emerald-500 shrink-0" />
                      ) : (
                        <span
                          className={`text-[9px] font-mono tabular-nums shrink-0 ${
                            isDayActive ? 'text-[#A7C7E7]' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {uDone}/{uTotal}
                        </span>
                      )}
                    </div>
                    <span
                      className={`hidden sm:block text-[10px] font-inter leading-tight truncate w-full ${
                        isDayActive ? 'text-[#A7C7E7]' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {isEs ? unit.titleEs : unit.titleEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Tutor Voice Companion Strip (Ivan or Emma) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3 pb-3 border-b border-[var(--border-hairline)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#1A3153] border border-[#E09B30]/50 p-0.5 overflow-hidden shrink-0">
                <RiggedCharacter persona={persona} state="idle" className="w-full h-full" />
              </div>
              <div className="font-montserrat font-extrabold text-xs sm:text-sm text-[var(--text-primary)] truncate">
                {isEs ? `Tutor: ${activeVoiceName}` : `Tutor: ${activeVoiceName}`}
              </div>
            </div>

            <button
              id="listen-unit-welcome-voice-btn"
              type="button"
              onClick={() => personaVoicePlayer.speak(activeUnit.canDoEn, persona)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-[#1A3153] hover:bg-[#1E3A5F] text-[#E09B30] font-montserrat font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <Volume2 size={14} aria-hidden="true" />
              <span>{isEs ? `Escuchar objetivo` : `Hear target`}</span>
            </button>
          </div>

          {/* Vertical Sinuous Node Trail */}
          <div className="relative flex flex-col items-center py-4 space-y-6">
            {activeUnit.nodes.map((node, index) => {
              const offsetX = STAGGER_OFFSETS[index % STAGGER_OFFSETS.length];
              const isCompleted = completedSet.has(node.id);
              const isActive = nextActiveNode?.id === node.id && !isCompleted;
              const isSelected = selectedNode?.id === node.id;
              const result = lessonResults[node.id];
              const roleBadge = ROLE_BADGE_MAP[node.pedagogicalRole];

              return (
                <div
                  key={node.id}
                  className="relative flex flex-col items-center w-full"
                >
                  {index > 0 && (
                    <div
                      aria-hidden="true"
                      className="w-0.5 h-6 -mt-6 mb-1 border-l-2 border-dashed border-[#A7C7E7]/50 [transform:translateX(calc(var(--node-offset)*0.25))] sm:[transform:translateX(calc(var(--node-offset)*0.5))]"
                      style={{ '--node-offset': `${offsetX}px` } as React.CSSProperties}
                    />
                  )}

                  <div
                    className="relative flex flex-col items-center transition-transform duration-300 [transform:translateX(calc(var(--node-offset)*0.45))] sm:[transform:translateX(var(--node-offset))]"
                    style={{ '--node-offset': `${offsetX}px` } as React.CSSProperties}
                  >
                    {isActive && (
                      <div className="mb-2 px-3 py-1 rounded-full bg-[#1A3153] border-2 border-[#E09B30] text-[#E09B30] font-montserrat font-black text-[10px] uppercase tracking-[0.15em] shadow-md animate-bounce whitespace-nowrap">
                        {isEs ? `SIGUIENTE +${node.xpReward} XP` : `CURRENT +${node.xpReward} XP`}
                      </div>
                    )}

                    <button
                      id={`path-node-btn-${node.id}`}
                      type="button"
                      onPointerDown={handleInteractivePointerDown}
                      onPointerMove={handleInteractivePointerMove}
                      onClick={(e) => {
                        if (consumeDragFlag()) {
                          e.preventDefault();
                          return;
                        }
                        setSelectedNodeId((curr) => (curr === node.id ? null : node.id));
                      }}
                      aria-label={isEs ? node.titleEs : node.titleEn}
                      aria-expanded={isSelected}
                      className={`relative w-[74px] h-[74px] rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer active:translate-y-1 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#E09B30]/50 ${
                        isCompleted
                          ? 'bg-[#10B981] text-[#091326] shadow-[0_6px_0_#047857]'
                          : isActive
                          ? 'bg-[#E09B30] text-[#091326] shadow-[0_6px_0_#9A6515] ring-4 ring-[#E09B30]/25'
                          : 'bg-[#1A3153] text-[#FAFAFA] border-2 border-[#A7C7E7]/50 shadow-[0_6px_0_#091326] hover:border-[#E09B30]'
                      }`}
                    >
                      {renderNodeIcon(node, isCompleted)}
                    </button>

                    <div className="mt-2.5 text-center max-w-[min(220px,calc(100vw-4rem))]">
                      <div className="text-[10px] font-montserrat font-extrabold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
                        {isEs ? roleBadge.es : roleBadge.en}
                      </div>
                      <div className="font-montserrat font-bold text-xs sm:text-sm text-[var(--text-primary)] leading-snug mt-0.5">
                        {isEs ? node.titleEs : node.titleEn}
                      </div>
                      {result ? (
                        <div className="text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                          {isEs ? 'Completada' : 'Completed'} • {result.accuracy}% • +{result.xpEarned} XP
                        </div>
                      ) : (
                        <div className="text-[10px] font-inter text-[var(--text-secondary)] mt-0.5">
                          {isActive
                            ? isEs
                              ? 'Activa ahora'
                              : 'Active now'
                            : isEs
                            ? 'Próxima actividad'
                            : 'Upcoming'}{' '}
                          • {node.durationMin} min • +{node.xpReward} XP
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Inline Node Details Popover */}
                  {isSelected && (
                    <div
                      id={`path-node-popover-${node.id}`}
                      className="mt-3 w-full max-w-md p-4 sm:p-5 rounded-2xl bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30] shadow-2xl space-y-3 animate-in fade-in duration-150 z-10"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-full bg-[#E09B30] text-[#091326] text-[10px] font-montserrat font-black uppercase tracking-[0.12em]">
                              {isEs
                                ? `S${node.weekNumber}·${node.dayLabelEs}`
                                : `W${node.weekNumber}·${node.dayLabelEn}`}{' '}
                              • {node.cefrBand}
                            </span>
                            <span className="text-[11px] font-mono text-[#A7C7E7] tabular-nums">
                              {node.exercises.length} {isEs ? 'ejercicios' : 'exercises'} • +{node.xpReward} XP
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
                            persona={persona}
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
                                ? 'Repasar Lección'
                                : 'Practice Again'
                              : isEs
                              ? `Comenzar +${node.xpReward} XP`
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

          {/* Previous / Next Day Unit Switcher Footer (crosses Mon–Fri & Week boundaries cleanly) */}
          <div className="pt-4 mt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
            <button
              id="prev-cefr-section-btn"
              type="button"
              disabled={!prevFlatUnit}
              onClick={() => {
                if (prevFlatUnit) {
                  selectSection(prevFlatUnit.sectionId, prevFlatUnit.unit.id);
                  setSelectedNodeId(null);
                }
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--border-hairline)] text-xs font-montserrat font-bold text-[var(--text-primary)] hover:border-[#E09B30] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ChevronLeft size={14} aria-hidden="true" />
              <span>
                {prevFlatUnit
                  ? isEs
                    ? `S${prevFlatUnit.unit.weekNumber}·${prevFlatUnit.unit.shortDayEs}`
                    : `W${prevFlatUnit.unit.weekNumber}·${prevFlatUnit.unit.shortDayEn}`
                  : isEs
                  ? 'Semana 1'
                  : 'Week 1'}
              </span>
            </button>

            <button
              id="map-open-voice-lab-btn"
              type="button"
              onClick={() => setActiveView('simulator')}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#1A3153] text-[#FAFAFA] hover:bg-[#1E3A5F] border border-[#E09B30]/40 text-xs font-montserrat font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Headphones size={13} className="text-[#E09B30]" aria-hidden="true" />
              <span>{isEs ? `Practicar con ${activeVoiceName} 24/7` : `Live Practice with ${activeVoiceName}`}</span>
            </button>

            <button
              id="next-cefr-section-btn"
              type="button"
              disabled={!nextFlatUnit}
              onClick={() => {
                if (nextFlatUnit) {
                  selectSection(nextFlatUnit.sectionId, nextFlatUnit.unit.id);
                  setSelectedNodeId(null);
                }
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--border-hairline)] text-xs font-montserrat font-bold text-[var(--text-primary)] hover:border-[#E09B30] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>
                {nextFlatUnit
                  ? isEs
                    ? `S${nextFlatUnit.unit.weekNumber}·${nextFlatUnit.unit.shortDayEs}`
                    : `W${nextFlatUnit.unit.weekNumber}·${nextFlatUnit.unit.shortDayEn}`
                  : isEs
                  ? 'Meta Sem 8'
                  : 'Week 8 Goal'}
              </span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        /* 2B. WEEKLY PLAN (MON-FRI) FOR THE ACTIVE WEEK SECTION (1..8) */
        <div
          id="duolingo-weekly-path-view"
          className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-lg p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-[#1A3153] text-[#E09B30] font-montserrat font-black text-[10px] uppercase tracking-wider">
                {isEs
                  ? `Semana ${activeSection.weekNumber}/8`
                  : `Week ${activeSection.weekNumber}/8`}{' '}
                • {activeSection.cefrBand}
              </span>
              <h4 className="font-montserrat font-extrabold text-sm sm:text-base text-[var(--text-primary)]">
                {isEs ? activeSection.titleEs : activeSection.titleEn}
              </h4>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeSectionIndex <= 0}
                onClick={() => {
                  const prev = sections[activeSectionIndex - 1];
                  if (prev) selectSection(prev.id, prev.units[0]?.id);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] text-xs font-montserrat font-bold disabled:opacity-40 cursor-pointer"
                aria-label={isEs ? 'Semana anterior' : 'Previous week'}
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={activeSectionIndex >= sections.length - 1}
                onClick={() => {
                  const next = sections[activeSectionIndex + 1];
                  if (next) selectSection(next.id, next.units[0]?.id);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] text-xs font-montserrat font-bold disabled:opacity-40 cursor-pointer"
                aria-label={isEs ? 'Siguiente semana' : 'Next week'}
              >
                <ChevronRight size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setActiveView('schedule')}
                className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Calendar size={13} aria-hidden="true" />
                <span>{isEs ? 'Agendar Clases 1-a-1' : 'Book 1-on-1 Classes'}</span>
              </button>
            </div>
          </div>

          {/* 5 Structured Mon–Fri Units of the Active Week */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {activeSection.units.map((unit, idx) => {
              const booking = myBookings.find((b) => b.dayOfWeek === unit.dayOfWeek);
              const doneCount = unit.nodes.filter((n) => completedSet.has(n.id)).length;
              const unitTotal = unit.nodes.length;
              const done = unitTotal > 0 && doneCount === unitTotal;
              const isSelectedDay = idx === activeUnitIndex;
              const targetNode =
                unit.nodes.find((n) => !completedSet.has(n.id)) || unit.nodes[0];

              return (
                <div
                  key={unit.id}
                  id={`weekly-plan-day-card-${unit.id}`}
                  className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-3 ${
                    booking || isSelectedDay
                      ? 'bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30] shadow-md'
                      : done
                      ? 'bg-emerald-500/10 border-emerald-500/40'
                      : 'bg-[var(--bg-sunken)] border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-xs font-montserrat font-extrabold uppercase tracking-wider ${
                          booking || isSelectedDay
                            ? 'text-[#E09B30]'
                            : 'text-[#9A6515] dark:text-[#E09B30]'
                        }`}
                      >
                        {isEs ? unit.dayLabelEs : unit.dayLabelEn}
                      </span>
                      <span
                        className={`text-[10px] font-mono tabular-nums ${
                          booking || isSelectedDay ? 'text-[#A7C7E7]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        U{unit.unitNumber}/5 • {doneCount}/{unitTotal}
                      </span>
                    </div>

                    {booking && (
                      <div className="px-2 py-1 rounded-lg bg-[#E09B30]/20 border border-[#E09B30]/50 text-[10px] font-mono text-[#E09B30] flex items-center gap-1">
                        <Video size={11} aria-hidden="true" />
                        <span>{booking.startTime} BOT • 1-a-1</span>
                      </div>
                    )}

                    <div className="font-montserrat font-bold text-xs leading-snug">
                      {isEs ? unit.titleEs : unit.titleEn}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {targetNode && (
                      <button
                        type="button"
                        onClick={() => {
                          selectSection(activeSection.id, unit.id);
                          openLessonSimulator(targetNode);
                        }}
                        className={`w-full min-h-[38px] py-1.5 px-2.5 rounded-xl text-[11px] font-montserrat font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                          booking || isSelectedDay
                            ? 'bg-[#E09B30] text-[#091326] hover:bg-[#ECAA41]'
                            : 'bg-[#1A3153] text-[#FAFAFA] hover:bg-[#E09B30] hover:text-[#091326]'
                        }`}
                      >
                        {done
                          ? isEs
                            ? 'Repasar'
                            : 'Review'
                          : isEs
                          ? 'Abrir Lección'
                          : 'Open Lesson'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        selectSection(activeSection.id, unit.id);
                        setViewMode('winding');
                      }}
                      className={`w-full min-h-[34px] py-1 px-2 rounded-xl border text-[10px] font-montserrat font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        booking || isSelectedDay
                          ? 'border-[#A7C7E7]/35 text-[#A7C7E7] hover:text-[#FAFAFA]'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[#E09B30]'
                      }`}
                    >
                      <MapIcon size={11} aria-hidden="true" />
                      <span>{isEs ? 'Ver Mapa' : 'View Map'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. BOTTOM 1-ON-1 CLASS BOOKING BRIDGE CARD */}
      <div
        id="map-booking-integration-bar"
        className="p-4 sm:p-5 rounded-3xl bg-[#1A3153] text-[#FAFAFA] border border-[#A7C7E7]/25 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E09B30]/20 border border-[#E09B30]/50 flex items-center justify-center text-[#E09B30] shrink-0">
            <Clock size={18} aria-hidden="true" />
          </div>
          <div className="font-montserrat font-extrabold text-xs sm:text-sm">
            {myBookings.length > 0
              ? isEs
                ? `Próxima Clase: ${myBookings[0].dayOfWeek} ${myBookings[0].date} (${myBookings[0].startTime} BOT)`
                : `Next 1-on-1 Class: ${myBookings[0].dayOfWeek} ${myBookings[0].date} (${myBookings[0].startTime} BOT)`
              : maxWeeklyClasses > 0
              ? isEs
                ? `${maxWeeklyClasses} clases 1-a-1 disponibles (Lun a Vie 14:00-20:00 BOT)`
                : `${maxWeeklyClasses} live 1-on-1 classes/wk (Mon to Fri 14:00-20:00 BOT)`
              : isEs
              ? 'Clases 1-a-1 en vivo con Plan Pro y Executive'
              : 'Live 1-on-1 classes with Pro & Executive plans'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(() => {
            const verifiedUrl = getVerifiedMeetUrl(myBookings[0]);
            return verifiedUrl ? (
              <a
                id="map-join-meet-btn"
                href={verifiedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Video size={14} aria-hidden="true" />
                <span>{isEs ? 'Unirse a Meet' : 'Join Meet'}</span>
              </a>
            ) : null;
          })()}
          <button
            id="map-go-schedule-btn"
            type="button"
            onClick={() => setActiveView('schedule')}
            className="min-h-[42px] px-5 py-2 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
          >
            <Calendar size={14} aria-hidden="true" />
            <span>{isEs ? 'Agendar Clases' : 'Class Booking'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default DuolingoPathView;
