import React, { useState, useEffect } from 'react';
import {
  Mic,
  Volume2,
  Square,
  CheckCircle2,
  Loader2,
  Info,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Sparkles,
  Radio,
  Clock,
  AlertCircle,
  X,
  Lock,
  User,
} from 'lucide-react';
import { useConversationStore } from '../modules/conversation/conversationStore';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import { useTranslation } from '../modules/i18n/languageStore';
import { TutorAvatarStage } from './TutorAvatarStage';
import { ChatTranscript } from './ChatTranscript';
import { LearnerLevel } from '../modules/teaching/types';
import { Badge, Button, Card } from '../design-system/astryx';

import { useAuthStore } from '../modules/auth/authStore';
import { fetchSessionQuota } from '../modules/auth/tokenService';
import {
  formatQuotaBadgeLabel,
  formatQuotaResetNote,
  QuotaStatus,
} from '../modules/auth/quotaDisplay';
import { trackEvent } from '../utils/analytics';
import { buildWhatsAppUrl, handleWhatsAppClick } from '../utils/whatsapp';
import { getMascotAlt, getMascotAssetUrl } from '../config/mascotAssets';

export const DIAGNOSTIC_DURATION_SECONDS = 90;

export const CompactVoiceSimulator: React.FC = () => {
  const { t, lang, isEs } = useTranslation();
  const { isAuthenticated, openAuthModal, user } = useAuthStore();
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [quotaStatus, setQuotaStatus] = useState<QuotaStatus>({ status: 'loading' });
  const {
    status,
    messages,
    micLevel,
    isTutorSpeaking,
    isUserSpeaking,
    isThinking,
    isFinishingDiagnostic,
    sessionStartTime,
    isReconnecting,
    errorMessage,
    startSession,
    stopSession,
    finishDiagnosticGracefully,
    forceTurnComplete,
    clearError,
  } = useConversationStore();

  const {
    persona,
    level,
    correctionMode,
    selectedScenarioId,
    availableScenarios,
    isLocked,
    setPersona,
    setLevel,
    setCorrectionMode,
    selectScenario,
  } = useTeachingStore();

  const [showVocabTips, setShowVocabTips] = useState(false);
  const [showTranscriptDrawer, setShowTranscriptDrawer] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const diagnosticAutoTriggeredRef = React.useRef(false);

  const refreshQuota = React.useCallback(async () => {
    const next = await fetchSessionQuota();
    setQuotaStatus(next);
  }, []);

  useEffect(() => {
    void refreshQuota();
  }, [refreshQuota, isAuthenticated, user?.id, user?.plan, status]);

  const handleStartSession = () => {
    setQuotaError(null);
    clearError();
    if (quotaStatus.status === 'ready' && quotaStatus.remaining === 0) {
      const resetNote = formatQuotaResetNote(quotaStatus, lang);
      const errorText = isEs
        ? `No quedan intentos gratuitos por hoy. ${resetNote} Crea tu cuenta o escribe a Teacher Ivan para practicar sin límites.`
        : `No free attempts left today. ${resetNote} Sign up or message Teacher Ivan for unlimited practice.`;
      setQuotaError(errorText);
      return;
    }
    trackEvent('voice_tutor_launch', {
      tutor: persona === 'emma' ? 'emma' : 'ivan',
      level,
    });
    void startSession().finally(() => {
      void refreshQuota();
    });
  };

  // Guests are strictly locked to diagnostic placement test mode
  useEffect(() => {
    if (!isAuthenticated && selectedScenarioId !== 'diagnostic-placement') {
      selectScenario('diagnostic-placement');
    }
  }, [isAuthenticated, selectedScenarioId, selectScenario]);

  // Active scenario metadata
  const activeScenario =
    availableScenarios.find((s) => s.id === selectedScenarioId) || availableScenarios[0];

  const isConnected = status === 'connected';
  const isRequesting = status === 'requesting_token';
  const isConnecting = status === 'connecting';
  const isPending = isRequesting || isConnecting;

  // Session timer & 90-second diagnostic auto-wrap (never drops an in-progress final answer)
  useEffect(() => {
    let interval: number | undefined;
    if (isConnected && sessionStartTime) {
      diagnosticAutoTriggeredRef.current = false;
      interval = window.setInterval(() => {
        const secs = Math.floor((Date.now() - sessionStartTime) / 1000);
        setElapsedSeconds(secs);
        if (
          selectedScenarioId === 'diagnostic-placement' &&
          secs >= DIAGNOSTIC_DURATION_SECONDS &&
          !diagnosticAutoTriggeredRef.current
        ) {
          diagnosticAutoTriggeredRef.current = true;
          finishDiagnosticGracefully();
        }
      }, 1000);
    } else {
      diagnosticAutoTriggeredRef.current = false;
      setElapsedSeconds(0);
    }
    return () => clearInterval(interval);
  }, [isConnected, sessionStartTime, selectedScenarioId, finishDiagnosticGracefully]);

  const formatTimer = (totalSeconds: number): string => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const promptTierLock = () => {
    openAuthModal('signup', undefined, t.authModal.tierLockBanner);
  };

  // Level selector mapping: [Diagnostic | A1 | A2 | B1 | B2 | IELTS]
  type LevelPillId = 'diag' | 'a1' | 'a2' | 'b1' | 'b2' | 'ielts';
  const [selectedBand, setSelectedBand] = useState<LevelPillId | null>(null);
  const levelPills: { id: LevelPillId; label: string; cefr: string }[] = [
    { id: 'diag', label: t.compactSimulator.diagnosticPill, cefr: 'Diag' },
    { id: 'a1', label: 'A1', cefr: 'Beginner' },
    { id: 'a2', label: 'A2', cefr: 'Elem' },
    { id: 'b1', label: 'B1', cefr: 'Inter' },
    { id: 'b2', label: 'B2', cefr: 'Upper' },
    { id: 'ielts', label: 'IELTS', cefr: 'Adv' },
  ];

  const handleLevelPillClick = (pillId: LevelPillId) => {
    if (isLocked) return;

    if (!isAuthenticated && pillId !== 'diag') {
      promptTierLock();
      return;
    }

    setSelectedBand(pillId);
    if (pillId === 'diag') {
      selectScenario('diagnostic-placement');
    } else if (pillId === 'a1' || pillId === 'a2') {
      setLevel('beginner');
      if (selectedScenarioId === 'diagnostic-placement') {
        selectScenario('casual-coffee');
      }
    } else if (pillId === 'b1' || pillId === 'b2') {
      setLevel('intermediate');
      if (selectedScenarioId === 'diagnostic-placement') {
        selectScenario('job-interview');
      }
    } else if (pillId === 'ielts') {
      setLevel('advanced');
      if (selectedScenarioId === 'diagnostic-placement') {
        selectScenario('ielts-speaking');
      }
    }
  };

  // Determine active level pill
  const isPillActive = (pillId: LevelPillId): boolean => {
    if (selectedScenarioId === 'diagnostic-placement') {
      return pillId === 'diag';
    }
    if (pillId === 'a1' || pillId === 'a2') return level === 'beginner' && pillId === (selectedBand === 'a2' ? 'a2' : 'a1');
    if (pillId === 'b1' || pillId === 'b2') return level === 'intermediate' && pillId === (selectedBand === 'b2' ? 'b2' : 'b1');
    if (pillId === 'ielts') return level === 'advanced';
    return false;
  };

  // Extract latest user and tutor message for live docked captions
  const latestTutorMsg = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' && m.content && m.content.trim().length > 0);

  const latestUserMsg = [...messages]
    .reverse()
    .find((m) => m.role === 'user' && m.content && m.content.trim().length > 0);

  return (
    <div
      id="compact-voice-simulator"
      className="w-full max-w-4xl mx-auto flex flex-col gap-4 py-4 px-3 sm:px-6"
    >
      {/* 1. Header & Live Indicator */}
      <div className="flex items-center justify-between gap-3 pb-2 border-b border-[#A7C7E7]/20">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EEF3F8] dark:bg-[#E09B30]/15 border border-[#1A3153]/15 dark:border-[#E09B30]/30 text-[#9A6515] dark:text-[#E09B30] text-[10px] font-montserrat font-bold uppercase tracking-wider mb-1">
            <Radio size={11} className="text-[#10b981] animate-pulse" aria-hidden="true" />
            <span>{isEs ? 'Laboratorio de Voz 24/7 • Audio Natural' : '24/7 Voice Lab • Natural Audio'}</span>
          </div>
          <h3 className="font-montserrat font-extrabold text-xl sm:text-2xl text-[var(--text-primary)] dark:text-[#FAFAFA] tracking-tight">
            {t.compactSimulator.title}
          </h3>
          <p className="ti-voice-hint">{isEs?'Elige un tutor y un tema. Haz una pausa cuando necesites pensar.':'Choose a tutor and a topic. Pause whenever you need time to think.'}</p>
        </div>

        {/* Timer, Reconnecting Pill, Quota Badge or Status */}
        <div className="flex flex-wrap items-center gap-2 justify-end">
          {/* Daily Sessions Quota Badge */}
          <div
            id="simulator-daily-quota-badge"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-sunken)] dark:bg-[#1A3153] border border-[var(--border-hairline)] dark:border-[#A7C7E7]/30 text-xs font-montserrat font-bold text-[var(--text-primary)] dark:text-[#FAFAFA] shadow-sm"
            title={formatQuotaResetNote(quotaStatus, lang) || undefined}
          >
            <Sparkles size={12} className="text-[#E09B30]" />
            <span>{formatQuotaBadgeLabel(quotaStatus, lang)}</span>
          </div>

          {isFinishingDiagnostic && (
            <div
              id="diagnostic-finishing-pill"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E09B30] text-[#091326] text-xs font-montserrat font-bold shadow-sm"
            >
              <Loader2 size={12} className="animate-spin" />
              <span>{isEs ? 'Guardando tu última respuesta...' : 'Saving your final answer...'}</span>
            </div>
          )}

          {isReconnecting && (
            <div
              id="reconnecting-audio-pill"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E09B30] text-[#1A3153] text-xs font-montserrat font-bold uppercase tracking-wider animate-pulse shadow-md"
            >
              <Loader2 size={13} className="animate-spin text-[#1A3153]" />
              <span>{t.authModal.reconnecting}</span>
            </div>
          )}

          {isConnected ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#12223a] border border-[#10b981]/50 text-xs text-[#10b981] font-mono font-bold shadow-sm">
              <Clock size={13} className="text-[#10b981]" />
              <span>
                {selectedScenarioId === 'diagnostic-placement'
                  ? `${formatTimer(Math.min(elapsedSeconds, DIAGNOSTIC_DURATION_SECONDS))} / 01:30`
                  : formatTimer(elapsedSeconds)}
              </span>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--text-secondary)] dark:text-[#A7C7E7]">
              <span className="w-2 h-2 rounded-full bg-[#10b981] animate-pulse" />
              <span>{isEs ? 'Disponible 24/7' : '24/7 Available'}</span>
            </div>
          )}
        </div>
      </div>

      {/* 2. Compact Control Bar (Tutor Persona + Level Selector + Scenario Strip) */}
      <div className="bg-[var(--bg-surface)] dark:bg-[#12223a]/90 backdrop-blur-md rounded-2xl border border-[var(--border-hairline)] dark:border-[#A7C7E7]/25 p-3 sm:p-4 flex flex-col gap-3 shadow-md">
        {/* Row A1: Tutor Persona Pill */}
        <div className="flex items-center gap-2 w-full">
          {/* Tutor Persona Toggle: [Ivan | Emma] */}
          <div className="flex items-center gap-1 bg-[var(--bg-sunken)] dark:bg-[#1A3153] p-1 rounded-xl border border-[var(--border-hairline)] dark:border-[#A7C7E7]/30 shrink-0">
            <button
              type="button"
              id="tutor-persona-ivan-btn" aria-pressed={persona==='teacher-ivan'}
              disabled={isLocked}
              onClick={() => setPersona('teacher-ivan')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-montserrat font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                persona === 'teacher-ivan'
                  ? 'bg-[#E09B30] text-[#1A3153] shadow-md'
                  : 'text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA]'
              }`}
            >
              <img
                src={getMascotAssetUrl('teacher-ivan')}
                alt={getMascotAlt('teacher-ivan')}
                className="w-5 h-5 rounded-full object-contain bg-[#1A3153] p-0.5 shrink-0"
              />
              <span>{t.persona.teacherIvan.name}</span>
            </button>
            <button
              type="button"
              id="tutor-persona-emma-btn" aria-pressed={persona==='emma'}
              disabled={isLocked}
              onClick={() => setPersona('emma')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-montserrat font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                persona === 'emma'
                  ? 'bg-[#E09B30] text-[#1A3153] shadow-md'
                  : 'text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA]'
              }`}
            >
              <img
                src={getMascotAssetUrl('emma')}
                alt={getMascotAlt('emma')}
                className="w-5 h-5 rounded-full object-contain bg-[#1A3153] p-0.5 shrink-0"
              />
              <span>{t.persona.emma.name}</span>
            </button>
          </div>
        </div>

        {/* Row A2: Level Pill Selector (Horizontal Swipe Row with >=44px touch height) */}
        <div className="relative w-full">
          <div className="flex items-center gap-2 w-full overflow-x-auto no-scrollbar py-0.5 pr-8">
            {levelPills.map((pill) => {
              const active = isPillActive(pill.id);
              const isPillLocked = !isAuthenticated && pill.id !== 'diag';
              return (
                <button
                  key={pill.id} aria-pressed={active}
                  type="button"
                  id={`level-pill-${pill.id}`}
                  disabled={isLocked}
                  onClick={() => handleLevelPillClick(pill.id)}
                  title={isPillLocked ? t.authModal.tierLockBanner : undefined}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-montserrat font-bold uppercase tracking-[0.15em] transition-all cursor-pointer shrink-0 flex items-center justify-center gap-1.5 ${
                    active
                      ? 'bg-[#E09B30] text-[#1A3153] shadow-sm font-black scale-105'
                      : 'bg-[var(--bg-sunken)] dark:bg-[#1A3153]/70 text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:bg-[var(--bg-surface)] dark:hover:bg-[#1A3153] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA] border border-[var(--border-hairline)] dark:border-[#A7C7E7]/20'
                  }`}
                >
                  <span>{pill.label}</span>
                  {isPillLocked && <Lock size={10} className="text-[#E09B30]" />}
                </button>
              );
            })}
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--bg-surface)] dark:from-[#12223a] to-transparent" />
        </div>

        {/* Row B: Scenario Selector + Inline Info Button */}
        <div className="flex items-center gap-2 w-full pt-2 border-t border-[var(--border-hairline)] dark:border-[#A7C7E7]/15">
          <span className="text-[11px] font-montserrat font-bold uppercase tracking-wider text-[var(--text-secondary)] dark:text-[#A7C7E7] shrink-0 hidden md:inline">
            {t.compactSimulator.scenarioLabel}:
          </span>
          <select
            id="compact-scenario-select"
            disabled={isLocked}
            value={selectedScenarioId}
            onChange={(e) => {
              if (!isAuthenticated && e.target.value !== 'diagnostic-placement') {
                promptTierLock();
                return;
              }
              selectScenario(e.target.value);
            }}
            className="bg-[var(--bg-sunken)] dark:bg-[#1A3153] text-[var(--text-primary)] dark:text-[#FAFAFA] text-xs font-inter font-medium rounded-xl border border-[var(--border-hairline)] dark:border-[#A7C7E7]/30 px-3 py-2 flex-1 min-w-0 truncate focus:outline-none focus:border-[#E09B30] cursor-pointer min-h-[44px]"
          >
            {availableScenarios.map((scenario) => {
              const isScenarioLocked = !isAuthenticated && scenario.id !== 'diagnostic-placement';
              const scenarioLabel =
                scenario.id === 'diagnostic-placement' && isEs
                  ? 'Diagnóstico Hablado (Evaluación 90s)'
                  : `${scenario.title} (${scenario.category})`;
              return (
                <option key={scenario.id} value={scenario.id} className="bg-[var(--bg-surface)] dark:bg-[#12223a] text-[var(--text-primary)] dark:text-[#FAFAFA]">
                  {isScenarioLocked ? `[Pro] ${scenario.title}` : scenarioLabel}
                </option>
              );
            })}
          </select>

          {/* Compact 44x44px Info Icon strictly inline beside scenario dropdown */}
          <button
            type="button"
            id="toggle-vocab-tips-btn"
            onClick={() => setShowVocabTips((prev) => !prev)}
            className={`min-w-[44px] min-h-[44px] w-11 h-11 flex items-center justify-center rounded-xl transition-all shrink-0 cursor-pointer ${
              showVocabTips
                ? 'bg-[#E09B30] text-[#1A3153]'
                : 'bg-[var(--bg-sunken)] dark:bg-[#1A3153] text-[#9A6515] dark:text-[#E09B30] border border-[var(--border-hairline)] dark:border-[#E09B30]/30 hover:border-[#E09B30]'
            }`}
            title={t.compactSimulator.vocabTipsBtn}
            aria-label={t.compactSimulator.vocabTipsBtn}
          >
            <Info size={16} />
          </button>
        </div>

        {/* Row C: Correction Mode Selector [Fluency | Coaching] Full-Width */}
        <div className="w-full">
          <div className="grid grid-cols-2 gap-2 w-full p-1 bg-[var(--bg-sunken)] dark:bg-[#1A3153] rounded-xl border border-[var(--border-hairline)] dark:border-[#A7C7E7]/30 min-h-[44px]">
            <button
              type="button"
              id="correction-mode-conversation-btn"
              onClick={() => setCorrectionMode('conversation')}
              className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-montserrat font-bold transition-all cursor-pointer flex items-center justify-center ${
                correctionMode === 'conversation'
                  ? 'bg-[#E09B30] text-[#1A3153] shadow-sm'
                  : 'text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA]'
              }`}
              title="Fluency Mode: Natural conversation flow"
            >
              <span>{isEs ? 'Fluidez' : 'Fluency'}</span>
            </button>
            <button
              type="button"
              id="correction-mode-coaching-btn"
              onClick={() => {
                if (!isAuthenticated) {
                  promptTierLock();
                  return;
                }
                setCorrectionMode('coaching');
              }}
              className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-montserrat font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                correctionMode === 'coaching'
                  ? 'bg-[#E09B30] text-[#1A3153] shadow-sm'
                  : 'text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA]'
              }`}
              title="Coaching Mode: Instant natural corrections"
            >
              <span>{isEs ? 'Corrección Activa' : 'Coaching'}</span>
              {!isAuthenticated && <Lock size={11} className="text-[#E09B30]" />}
            </button>
          </div>
        </div>

        {/* Collapsible Popover: Vocab & Tips */}
        {showVocabTips && (
          <div
            id="vocab-tips-popover"
            className="p-3.5 rounded-xl bg-[var(--bg-surface)] dark:bg-[#1A3153]/90 border border-[#E09B30]/40 text-xs animate-in fade-in duration-150"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-montserrat font-bold text-[#E09B30] flex items-center gap-1.5">
                <Sparkles size={13} />
                <span>Target Focus: {activeScenario.title}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowVocabTips(false)}
                className="text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA]"
              >
                <X size={14} />
              </button>
            </div>
            <p className="text-[var(--text-secondary)] dark:text-[#A7C7E7] text-[11px] mb-2 leading-relaxed">
              {activeScenario.description}
            </p>
            {activeScenario.targetVocabulary && activeScenario.targetVocabulary.length > 0 && (
              <div className="mb-2">
                <span className="text-[10px] font-bold text-[var(--text-primary)] dark:text-[#FAFAFA] block mb-1">
                  Vocabulary:
                </span>
                <div className="flex flex-wrap gap-1">
                  {activeScenario.targetVocabulary.map((word, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-md bg-[var(--bg-sunken)] dark:bg-[#12223a] text-[#9A6515] dark:text-[#E09B30] border border-[#E09B30]/30 text-[10px] font-mono"
                    >
                      {word}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {activeScenario.targetGrammar && activeScenario.targetGrammar.length > 0 && (
              <div>
                <span className="text-[10px] font-bold text-[var(--text-primary)] dark:text-[#FAFAFA] block mb-1">
                  Grammar / Connectors:
                </span>
                <p className="text-[11px] text-[var(--text-secondary)] dark:text-[#A7C7E7]">
                  {activeScenario.targetGrammar.join(' • ')}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Centered 2D Avatar Stage (Compact: h-36 mobile / h-64 desktop) */}
      <div className="relative w-full overflow-hidden rounded-2xl">
        <TutorAvatarStage className="min-h-[144px] sm:min-h-[220px] md:min-h-[280px] py-1 sm:py-3" />
      </div>

      {/* 4. Live Docked Caption Overlay (Latest Tutor & User Utterance) */}
      <div
        id="compact-live-captions-dock"
        className="rounded-2xl bg-[var(--bg-surface)] dark:bg-[#12223a]/80 backdrop-blur-sm border border-[var(--border-hairline)] dark:border-[#A7C7E7]/25 p-3 sm:p-4 flex flex-col gap-2 shadow-sm"
      >
        {/* Tutor Latest Bubble */}
        <div className="flex items-start gap-2.5 text-xs sm:text-sm">
          <div className="w-6 h-6 rounded-full bg-[#E09B30] text-[#1A3153] flex items-center justify-center shrink-0 font-bold text-[11px]">
            {persona === 'teacher-ivan' ? 'I' : 'E'}
          </div>
          <div className="flex-1 bg-[var(--bg-sunken)] dark:bg-[#1A3153]/80 rounded-xl rounded-tl-none p-2.5 border border-[#E09B30]/30">
            <div className="flex items-center justify-between text-[10px] font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] mb-0.5">
              <span>{persona === 'teacher-ivan' ? t.persona.teacherIvan.name : t.persona.emma.name}</span>
              {isTutorSpeaking ? (
                <span className="inline-flex items-center gap-1 text-[#047857] dark:text-[#10b981] animate-pulse">
                  <Volume2 size={11} />
                  <span>{isEs ? 'Hablando...' : 'Speaking...'}</span>
                </span>
              ) : isThinking ? (
                <span className="inline-flex items-center gap-1 text-[#9A6515] dark:text-[#E09B30]">
                  <Loader2 size={11} className="animate-spin" />
                  <span>{isEs ? 'Preparando respuesta...' : 'Preparing reply...'}</span>
                </span>
              ) : isUserSpeaking ? (
                <span className="inline-flex items-center gap-1 text-[#1A3153] dark:text-[#A7C7E7]">
                  <span>{isEs ? 'Te escucho...' : 'Listening...'}</span>
                </span>
              ) : null}
            </div>
            <p className="text-[var(--text-primary)] dark:text-[#FAFAFA] font-inter leading-relaxed">
              {latestTutorMsg?.content || (
                <span className="text-[var(--text-secondary)] dark:text-[#A7C7E7]/70 italic">
                  {isConnected
                    ? t.avatarStage.speaking
                    : t.compactSimulator.idleHint}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* User Latest Bubble (if exists) */}
        {latestUserMsg && (
          <div className="flex items-start gap-2.5 text-xs sm:text-sm flex-row-reverse">
            <div className="w-6 h-6 rounded-full bg-[#A7C7E7] text-[#1A3153] flex items-center justify-center shrink-0 font-bold text-[11px]">
              <User size={13} className="text-[#1A3153]" />
            </div>
            <div className="flex-1 bg-[var(--bg-sunken)] dark:bg-[#1A3153]/50 rounded-xl rounded-tr-none p-2.5 border border-[var(--border-hairline)] dark:border-[#A7C7E7]/20 text-right">
              <div className="text-[10px] font-montserrat font-bold text-[var(--text-secondary)] dark:text-[#A7C7E7] mb-0.5">
                You
              </div>
              <p className="text-[var(--text-primary)] dark:text-[#FAFAFA] font-inter leading-relaxed">
                {latestUserMsg.content}
              </p>
            </div>
          </div>
        )}

        {/* Full Transcript Drawer Toggle Button */}
        <div className="flex justify-end pt-1">
          <button
            type="button"
            id="toggle-chat-transcript-btn"
            onClick={() => setShowTranscriptDrawer((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] dark:text-[#A7C7E7] hover:text-[var(--text-primary)] dark:hover:text-[#FAFAFA] transition-colors cursor-pointer"
          >
            <MessageSquare size={13} className="text-[#E09B30]" />
            <span>{t.compactSimulator.chatTranscriptBtn}</span>
            {showTranscriptDrawer ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* Collapsible Full Transcript Drawer */}
      {showTranscriptDrawer && (
        <div className="w-full animate-in fade-in duration-200">
          <ChatTranscript />
        </div>
      )}

      {/* 5. Simple, Intuitive 1-Tap Action Dock */}
      <div
        id="compact-action-dock"
        className="w-full rounded-2xl bg-[var(--bg-surface)] dark:bg-[#12223a] border-2 border-[#E09B30]/40 p-4 shadow-xl flex flex-col items-center gap-3"
      >
        {!isConnected ? (
          /* IDLE STATE: 1 Large #E09B30 Pill Button */
          <div className="w-full flex flex-col items-center gap-2">
            <button
              id="start-session-btn"
              type="button"
              disabled={isPending}
              onClick={handleStartSession}
              className="w-full max-w-md py-4 px-6 rounded-full font-montserrat font-bold text-sm sm:text-base uppercase tracking-[0.15em] bg-[#E09B30] text-[#1A3153] hover:bg-[#c88624] hover:text-[#FAFAFA] transition-all duration-200 shadow-lg shadow-[#E09B30]/30 flex items-center justify-center gap-3 cursor-pointer min-h-[54px]"
            >
              {isRequesting ? (
                <>
                  <Loader2 className="animate-spin" size={20} />
                  <span>{t.tutorConsole.mintingToken}</span>
                </>
              ) : isConnecting ? (
                <>
                  <Loader2 className="animate-spin" size={20} />
                  <span>{t.tutorConsole.connectingLive}</span>
                </>
              ) : (
                <>
                  <Mic size={22} className="text-[#1A3153]" />
                  <span>{t.compactSimulator.startSpeaking}</span>
                </>
              )}
            </button>
          </div>
        ) : (
          /* ACTIVE STATE: Large Green/Amber "Done Speaking" + Compact Red "End & Score" */
          <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-3">
            {/* Primary Action: Done Speaking (Forces instant reply) */}
            <button
              id="done-speaking-btn"
              type="button"
              onClick={() => forceTurnComplete()}
              className="w-full sm:flex-1 py-3.5 px-6 rounded-full font-montserrat font-bold text-sm uppercase tracking-wider bg-[#10b981] hover:bg-[#059669] text-[#FAFAFA] transition-all duration-200 shadow-lg shadow-[#10b981]/25 flex items-center justify-center gap-2 cursor-pointer min-h-[50px] animate-pulse-glow-amber"
            >
              <CheckCircle2 size={18} />
              <span>{t.compactSimulator.doneSpeaking}</span>
            </button>

            {/* Compact Red: End & Score */}
            <button
              id="stop-session-btn"
              type="button"
              onClick={() => stopSession()}
              className="w-full sm:w-auto py-3.5 px-6 rounded-full font-montserrat font-bold text-xs uppercase tracking-wider bg-[#f43f5e]/15 hover:bg-[#f43f5e] text-[#dc2626] dark:text-[#f87171] hover:text-[#FAFAFA] border border-[#f43f5e]/30 transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer min-h-[50px]"
            >
              <Square size={16} fill="currentColor" />
              <span>{t.compactSimulator.endAndScore}</span>
            </button>
          </div>
        )}

        {/* Quota Exceeded Alert with WhatsApp CTA */}
        {quotaError && (
          <div
            id="simulator-quota-reached-alert"
            className="w-full p-4 rounded-2xl bg-[#E09B30]/15 dark:bg-[#E09B30]/20 border-2 border-[#E09B30] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#1A3153] dark:text-[#FAFAFA] animate-in fade-in"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle size={18} className="text-[#9A6515] dark:text-[#E09B30] shrink-0" />
              <span className="font-medium">{quotaError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              <a
                id="quota-upgrade-whatsapp-btn"
                href={buildWhatsAppUrl(
                  isEs
                    ? 'Hola Teacher Ivan, alcancé el límite diario del Laboratorio de Voz y quiero conocer los planes.'
                    : 'Hi Teacher Ivan, I reached my daily Voice Lab limit and would like to explore your plans.'
                )}
                onClick={() => handleWhatsAppClick('portal')}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-md transition-all"
              >
                <span>{isEs ? 'Desbloquear en WhatsApp' : 'Upgrade on WhatsApp'}</span>
              </a>
              <button
                type="button"
                onClick={() => setQuotaError(null)}
                className="text-xs hover:opacity-80 cursor-pointer p-1"
                aria-label={isEs ? 'Cerrar' : 'Close'}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Error Notification with clear actionable retry */}
        {errorMessage && (
          <div
            id="compact-simulator-error"
            role="alert"
            className="w-full p-3.5 rounded-xl bg-red-50 dark:bg-[#f43f5e]/15 border border-red-300 dark:border-[#f43f5e]/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs text-red-900 dark:text-[#fecaca]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle size={16} className="text-red-600 dark:text-[#f87171] shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              {!isConnected && !isPending && (
                <button
                  type="button"
                  id="compact-simulator-retry-btn"
                  onClick={handleStartSession}
                  className="min-h-[36px] px-3 py-1 rounded-full bg-[#1A3153] dark:bg-[#E09B30] text-[#FAFAFA] dark:text-[#091326] font-montserrat font-bold text-[11px] uppercase tracking-wider cursor-pointer"
                >
                  {isEs ? 'Reintentar' : 'Try again'}
                </button>
              )}
              <button
                type="button"
                onClick={clearError}
                className="text-[#1A3153] dark:text-[#FAFAFA] hover:underline font-bold text-xs cursor-pointer px-2 py-1"
              >
                {isEs ? 'Cerrar' : 'Dismiss'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CompactVoiceSimulator;
