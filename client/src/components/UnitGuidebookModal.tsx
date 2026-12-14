import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Loader2,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useTranslation } from '../modules/i18n/languageStore';
import { useScrollLock } from '../hooks/useScrollLock';
import type { PathUnit } from '../modules/curriculum/pathCurriculum';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import {
  PERSONA_VOICE_CONFIG,
  personaVoicePlayer,
  type PersonaVoiceState,
} from '../modules/audio/personaVoicePlayer';
import { CompactPersonaToggle } from './CompactPersonaToggle';

export interface UnitGuidebookModalProps {
  unit: PathUnit | null;
  sectionNumber: number;
  isOpen: boolean;
  onClose: () => void;
}

export const UnitGuidebookModal: React.FC<UnitGuidebookModalProps> = ({
  unit,
  sectionNumber,
  isOpen,
  onClose,
}) => {
  const { isEs } = useTranslation();
  const persona = useTeachingStore((s) => s.persona);
  const [voiceState, setVoiceState] = useState<PersonaVoiceState>(() =>
    personaVoicePlayer.getState()
  );

  useScrollLock(isOpen);

  useEffect(() => {
    return personaVoicePlayer.subscribe(setVoiceState);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        personaVoicePlayer.stop();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen || !unit) return null;

  const activeVoiceName = PERSONA_VOICE_CONFIG[persona]?.shortName || 'Ivan';

  const pronounce = (text: string) => {
    personaVoicePlayer.speak(text, persona);
  };

  return (
    <div
      id="unit-guidebook-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unit-guidebook-title"
      className="fixed inset-0 z-[135] flex items-center justify-center ti-modal-backdrop-safe bg-[#091326]/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          personaVoicePlayer.stop();
          onClose();
        }
      }}
    >
      <div
        id="unit-guidebook-modal-card"
        data-lenis-prevent
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-full overflow-y-auto overscroll-contain rounded-3xl bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#1A3153] text-[#FAFAFA] border-b border-[#A7C7E7]/25 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-montserrat font-bold uppercase tracking-[0.15em] text-[#E09B30]">
              <BookOpen size={13} aria-hidden="true" />
              <span>
                {isEs
                  ? `Guía • Semana ${sectionNumber}/8 • ${unit.dayLabelEs} (${unit.cefrBand})`
                  : `Guidebook • Week ${sectionNumber}/8 • ${unit.dayLabelEn} (${unit.cefrBand})`}
              </span>
            </div>
            <h2
              id="unit-guidebook-title"
              className="font-montserrat font-extrabold text-base sm:text-lg text-[#FAFAFA] truncate"
            >
              {isEs ? unit.titleEs : unit.titleEn}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <CompactPersonaToggle compact darkSurface />
            <button
              id="close-unit-guidebook-btn"
              type="button"
              onClick={() => {
                personaVoicePlayer.stop();
                onClose();
              }}
              aria-label={isEs ? 'Cerrar guía' : 'Close guidebook'}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-[#E09B30] hover:text-[#091326] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5">
          {voiceState.status === 'error' && (
            <div
              role="status"
              className="px-3.5 py-2 rounded-xl bg-[#E09B30]/15 border border-[#E09B30]/40 text-[#9A6515] dark:text-[#E09B30] text-xs font-inter flex items-center gap-2"
            >
              <AlertCircle size={14} className="shrink-0" />
              <span>{isEs ? voiceState.errorMessageEs : voiceState.errorMessageEn}</span>
            </div>
          )}

          {/* Can-Do & Concrete Situation / Brief Dialogue */}
          <div className="p-3.5 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] text-xs font-inter text-[var(--text-secondary)] space-y-1.5">
            <div>
              <span className="font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] uppercase tracking-wider mr-1.5">
                CEFR {unit.cefrCode}:
              </span>
              <span className="text-[var(--text-primary)]">
                {isEs ? unit.canDoEs : unit.canDoEn}
              </span>
            </div>
            {(isEs ? unit.situationEs : unit.situationEn) && (
              <div>
                <span className="font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] uppercase tracking-wider mr-1.5">
                  {isEs ? 'Situación:' : 'Situation:'}
                </span>
                <span className="text-[var(--text-primary)]">
                  {isEs ? unit.situationEs : unit.situationEn}
                </span>
              </div>
            )}
            {(isEs ? unit.oralObjectiveEs : unit.oralObjectiveEn) && (
              <div>
                <span className="font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] uppercase tracking-wider mr-1.5">
                  {isEs ? 'Objetivo oral:' : 'Oral goal:'}
                </span>
                <span className="text-[var(--text-primary)]">
                  {isEs ? unit.oralObjectiveEs : unit.oralObjectiveEn}
                </span>
              </div>
            )}
          </div>

          {unit.miniDialogue && unit.miniDialogue.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-montserrat font-bold text-xs uppercase tracking-[0.15em] text-[#9A6515] dark:text-[#E09B30]">
                {isEs ? 'Diálogo Breve Modelo' : 'Model Dialogue'}
              </h3>
              <div className="space-y-1.5 p-3.5 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)]">
                {unit.miniDialogue.map((turn, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                    <div className="font-inter text-[var(--text-primary)] min-w-0">
                      <span className="font-montserrat font-bold uppercase text-[10px] tracking-wider text-[var(--text-secondary)] mr-1.5">
                        {turn.speaker === 'tutor' ? activeVoiceName : isEs ? 'Tú' : 'You'}:
                      </span>
                      <span>{turn.textEn}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => pronounce(turn.textEn)}
                      aria-label={`Pronounce dialogue line ${idx + 1} with ${activeVoiceName}`}
                      className="w-9 h-9 rounded-xl bg-[#1A3153] text-[#E09B30] hover:bg-[#E09B30] hover:text-[#091326] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      <Volume2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Key Phrases */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-montserrat font-bold text-xs uppercase tracking-[0.15em] text-[#9A6515] dark:text-[#E09B30]">
                {isEs ? 'Frases Clave de la Unidad' : 'Unit Key Phrases'}
              </h3>
              <span className="text-[11px] font-inter text-[var(--text-secondary)]">
                {isEs ? `Voz: ${activeVoiceName}` : `Voice: ${activeVoiceName}`}
              </span>
            </div>
            <div className="space-y-2">
              {unit.guidebook.keyPhrases.map((kp) => {
                const isThisLoading =
                  voiceState.status === 'loading' && voiceState.activeText === kp.phrase;
                const isThisSpeaking =
                  voiceState.status === 'speaking' && voiceState.activeText === kp.phrase;

                return (
                  <div
                    key={kp.phrase}
                    className="p-3.5 rounded-2xl bg-[var(--bg-sunken)]/70 border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-montserrat font-extrabold text-sm text-[var(--text-primary)]">
                          {kp.phrase}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                          {kp.phonetic}
                        </span>
                      </div>
                      <p className="text-xs font-inter text-[var(--text-secondary)] mt-0.5">
                        {isEs ? kp.meaningEs : kp.meaningEn}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => pronounce(kp.phrase)}
                      aria-label={`Pronounce ${kp.phrase} with ${activeVoiceName}`}
                      className="w-10 h-10 rounded-xl bg-[#1A3153] text-[#E09B30] hover:bg-[#E09B30] hover:text-[#091326] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      {isThisLoading ? (
                        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Volume2
                          size={15}
                          className={isThisSpeaking ? 'animate-pulse' : ''}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Grammar & Pragmatics Tips */}
          <div className="space-y-2.5">
            <h3 className="font-montserrat font-bold text-xs uppercase tracking-[0.15em] text-[#9A6515] dark:text-[#E09B30] flex items-center gap-1.5">
              <Sparkles size={13} aria-hidden="true" />
              <span>{isEs ? 'Consejos de Gramática y Naturalidad' : 'Grammar & Pragmatics Tips'}</span>
            </h3>
            <div className="space-y-3">
              {unit.guidebook.grammarTips.map((tip, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] space-y-2"
                >
                  <h4 className="font-montserrat font-bold text-sm text-[var(--text-primary)]">
                    {isEs ? tip.titleEs : tip.titleEn}
                  </h4>
                  <p className="font-inter text-xs text-[var(--text-secondary)] leading-relaxed">
                    {isEs ? tip.bodyEs : tip.bodyEn}
                  </p>
                  {tip.wrongExample && tip.naturalExample && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                      <div className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-start gap-1.5 text-[var(--text-secondary)]">
                        <AlertCircle size={13} className="text-red-500 shrink-0 mt-0.5" />
                        <span className="line-through italic">&ldquo;{tip.wrongExample}&rdquo;</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => pronounce(tip.naturalExample!)}
                        className="p-2.5 rounded-xl bg-[#E09B30]/10 border border-[#E09B30] text-left flex items-start justify-between gap-2 text-[var(--text-primary)] font-semibold hover:bg-[#E09B30]/20 cursor-pointer"
                        title={
                          isEs
                            ? `Escuchar con ${activeVoiceName}`
                            : `Hear natural phrasing with ${activeVoiceName}`
                        }
                      >
                        <span className="flex items-start gap-1.5">
                          <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>&ldquo;{tip.naturalExample}&rdquo;</span>
                        </span>
                        <Volume2 size={13} className="text-[#9A6515] dark:text-[#E09B30] shrink-0 mt-0.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-[var(--bg-sunken)] border-t border-[var(--border-hairline)] flex justify-end">
          <button
            type="button"
            onClick={() => {
              personaVoicePlayer.stop();
              onClose();
            }}
            className="px-6 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider cursor-pointer"
          >
            {isEs ? 'Volver al Mapa' : 'Back to Map'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default UnitGuidebookModal;
