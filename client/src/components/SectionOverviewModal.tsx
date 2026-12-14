import React, { useEffect } from 'react';
import { Award, CheckCircle2, Compass, Lock, Play, X } from 'lucide-react';
import { useTranslation } from '../modules/i18n/languageStore';
import { useScrollLock } from '../hooks/useScrollLock';
import type { PathSection } from '../modules/curriculum/pathCurriculum';

export interface SectionOverviewModalProps {
  sections: PathSection[];
  activeSectionId: string;
  activeUnitId: string;
  completedLessonIds: string[];
  isOpen: boolean;
  onSelectUnit: (sectionId: string, unitId: string) => void;
  onClose: () => void;
}

export const SectionOverviewModal: React.FC<SectionOverviewModalProps> = ({
  sections,
  activeSectionId,
  activeUnitId,
  completedLessonIds,
  isOpen,
  onSelectUnit,
  onClose,
}) => {
  const { isEs } = useTranslation();
  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const completedSet = new Set(completedLessonIds);
  const allUnits = sections.flatMap((s) => s.units);
  const totalCompletedUnits = allUnits.filter(
    (u) => u.nodes.length > 0 && u.nodes.every((n) => completedSet.has(n.id))
  ).length;

  return (
    <div
      id="section-overview-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="section-overview-modal-title"
      className="fixed inset-0 z-[135] flex items-center justify-center ti-modal-backdrop-safe bg-[#091326]/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="section-overview-modal-card"
        data-lenis-prevent
        className="w-full max-w-4xl max-h-full overflow-y-auto overscroll-contain rounded-3xl bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] shadow-2xl flex flex-col"
      >
        {/* Top Bar */}
        <div className="px-6 py-4 bg-[#1A3153] text-[#FAFAFA] border-b border-[#A7C7E7]/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Compass size={18} className="text-[#E09B30]" aria-hidden="true" />
            <div>
              <h2
                id="section-overview-modal-title"
                className="font-montserrat font-extrabold text-base sm:text-lg"
              >
                {isEs
                  ? 'Ruta de 8 Semanas x 5 Unidades (Lun a Vie)'
                  : '8-Week Roadmap x 5 Daily Units (Mon to Fri)'}
              </h2>
              <p className="font-inter text-xs text-[#A7C7E7]">
                {isEs
                  ? `${totalCompletedUnits}/${allUnits.length} unidades completadas. Salta a cualquier semana o día.`
                  : `${totalCompletedUnits}/${allUnits.length} daily units completed. Jump to any week or day.`}
              </p>
            </div>
          </div>

          <button
            id="close-section-overview-btn"
            type="button"
            onClick={onClose}
            aria-label={isEs ? 'Cerrar' : 'Close'}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-[#E09B30] hover:text-[#091326] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* 8 Weekly Sections × 5 Mon–Fri Units */}
        <div className="p-4 sm:p-6 space-y-4">
          {sections.map((section) => {
            const totalInSec = section.units.reduce((acc, u) => acc + u.nodes.length, 0);
            const doneInSec = section.units.reduce(
              (acc, u) => acc + u.nodes.filter((n) => completedSet.has(n.id)).length,
              0
            );
            const doneUnitsInSec = section.units.filter(
              (u) => u.nodes.length > 0 && u.nodes.every((n) => completedSet.has(n.id))
            ).length;
            const secPct = totalInSec > 0 ? Math.round((doneInSec / totalInSec) * 100) : 0;
            const isActiveSec = section.id === activeSectionId;

            return (
              <div
                key={section.id}
                id={`overview-week-section-${section.weekNumber}`}
                className={`p-4 rounded-2xl border-2 space-y-3 transition-all ${
                  isActiveSec
                    ? 'bg-[var(--bg-surface)] border-[#E09B30] shadow-md'
                    : 'bg-[var(--bg-sunken)]/60 border-[var(--border-hairline)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#1A3153] text-[#E09B30] text-[10px] font-montserrat font-black uppercase tracking-[0.15em]">
                        {isEs ? `Semana ${section.weekNumber}/8` : `Week ${section.weekNumber}/8`} • {section.cefrBand}
                      </span>
                      <span className="text-xs font-mono font-bold text-[#9A6515] dark:text-[#E09B30] tabular-nums">
                        {doneUnitsInSec}/{section.units.length} {isEs ? 'días' : 'days'} ({secPct}%)
                      </span>
                    </div>
                    <h3 className="font-montserrat font-extrabold text-sm sm:text-base text-[var(--text-primary)] mt-1">
                      {isEs ? section.titleEs : section.titleEn}
                    </h3>
                    <p className="font-inter text-xs text-[var(--text-secondary)]">
                      {isEs ? section.milestoneEs : section.milestoneEn}
                    </p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2 rounded-full bg-[var(--bg-sunken)] border border-[var(--border-hairline)] overflow-hidden">
                  <div
                    className="h-full bg-[#E09B30] transition-all duration-500"
                    style={{ width: `${Math.max(secPct > 0 ? 6 : 0, secPct)}%` }}
                  />
                </div>

                {/* 5 Mon–Fri Daily Units Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1">
                  {section.units.map((unit) => {
                    const uDone = unit.nodes.filter((n) => completedSet.has(n.id)).length;
                    const uTotal = unit.nodes.length;
                    const uCompleted = uTotal > 0 && uDone === uTotal;
                    const isUnitActive =
                      section.id === activeSectionId && unit.id === activeUnitId;

                    return (
                      <button
                        key={unit.id}
                        id={`jump-unit-btn-${unit.id}`}
                        type="button"
                        onClick={() => {
                          onSelectUnit(section.id, unit.id);
                          onClose();
                        }}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                          isUnitActive
                            ? 'bg-[#1A3153] text-[#FAFAFA] border-[#E09B30] ring-1 ring-[#E09B30]'
                            : uCompleted
                            ? 'bg-emerald-500/10 border-emerald-500/40 text-[var(--text-primary)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#E09B30]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-[10px] font-montserrat font-black uppercase tracking-wider ${
                              isUnitActive
                                ? 'text-[#E09B30]'
                                : 'text-[#9A6515] dark:text-[#E09B30]'
                            }`}
                          >
                            {isEs ? unit.dayLabelEs : unit.dayLabelEn}
                          </span>
                          {uCompleted ? (
                            <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                          ) : isUnitActive ? (
                            <Play size={12} className="text-[#E09B30] shrink-0" fill="currentColor" />
                          ) : uDone > 0 ? (
                            <Award size={12} className="text-[#9A6515] dark:text-[#E09B30] shrink-0" />
                          ) : (
                            <Lock size={11} className="opacity-45 shrink-0" />
                          )}
                        </div>
                        <div className="font-montserrat font-bold text-xs leading-snug line-clamp-2">
                          {isEs ? unit.titleEs : unit.titleEn}
                        </div>
                        <div
                          className={`text-[10px] font-mono tabular-nums ${
                            isUnitActive ? 'text-[#A7C7E7]' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {uDone}/{uTotal} {isEs ? 'lecc.' : 'lessons'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default SectionOverviewModal;
