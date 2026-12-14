import React, { useEffect } from 'react';
import { isStoreApp } from '../config/mobile';
import {
  Sparkles,
  Award,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  X,
  Play,
  Clock,
  MessageSquare,
  BookOpen,
  ArrowRight,
  ExternalLink,
  BarChart3,
  Lightbulb,
  ShieldCheck,
  Target,
  Volume2,
  Square,
} from 'lucide-react';
import { useReportStore } from '../modules/report/reportStore';
import { useConversationStore } from '../modules/conversation/conversationStore';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import { useTranslation } from '../modules/i18n/languageStore';
import { translations } from '../modules/i18n/translations';
import { personaVoicePlayer } from '../modules/audio/personaVoicePlayer';
import { buildFeedbackSpeechSegments } from '../modules/report/feedbackSpeech';
import { DiagnosticRetryCard } from './DiagnosticRetryCard';
import { useAuthStore } from '../modules/auth/authStore';
import { isPaidUserPlan, getActivePlanDisplayLabel } from '../modules/auth/planUtils';
import { useNavigationStore } from '../modules/navigation/navigationStore';
import { getWhatsAppUrl } from '../config/contact';
import { Badge, Button, Card } from '../design-system/astryx';
import { useScrollLock } from '../hooks/useScrollLock';

export const StudentReportModal: React.FC = () => {
  const {
    isModalOpen,
    isGenerating,
    currentReport,
    tooShortNotice,
    error,
    isRateLimited,
    retryGeneration,
    dismissReport,
  } = useReportStore();
  useScrollLock(isModalOpen);

  const startSession = useConversationStore((s) => s.startSession);
  const stopSession = useConversationStore((s) => s.stopSession);
  const convStatus = useConversationStore((s) => s.status);
  const persona = useTeachingStore((s) => s.persona);
  const setCustomExerciseScenario = useTeachingStore((s) => s.setCustomExerciseScenario);
  const { lang, isEs } = useTranslation();
  const reportLang = currentReport?.feedbackLanguage || lang || 'es';
  const reportIsEs = reportLang === 'es';
  const modalCopy = translations[reportLang].studentModal;
  const reportStrings = translations[reportLang].report;
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const updateUserStats = useAuthStore((s) => s.updateUserStats);
  const setActiveView = useNavigationStore((s) => s.setActiveView);
  const hasPaidPlan = isAuthenticated && isPaidUserPlan(user);

  const [voiceState, setVoiceState] = React.useState(() => personaVoicePlayer.getState());
  const [summaryAudioActive, setSummaryAudioActive] = React.useState(false);
  const [audioUnavailable, setAudioUnavailable] = React.useState(false);

  useEffect(() => {
    const unsubscribe = personaVoicePlayer.subscribe((nextState) => {
      setVoiceState(nextState);
      if (nextState.status === 'idle' || nextState.status === 'error') {
        setSummaryAudioActive(false);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    setAudioUnavailable(false);
    setSummaryAudioActive(false);
  }, [currentReport?.id]);

  useEffect(() => {
    if (!isModalOpen) {
      personaVoicePlayer.stop();
      setSummaryAudioActive(false);
    }
  }, [isModalOpen]);

  const handleCloseModal = () => {
    if (convStatus === 'connected' || convStatus === 'connecting' || convStatus === 'requesting_token') {
      stopSession({ skipGlobalReport: true });
    }
    personaVoicePlayer.disconnect();
    dismissReport();
  };

  const handleGoToMyPath = () => {
    handleCloseModal();
    setActiveView('map');
  };

  const handleSaveScoreAndUnlock = () => {
    updateUserStats(cefrBand, overallScore);
    handleCloseModal();
    openAuthModal('signup');
  };

  // Handle escape key to dismiss modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isModalOpen) {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, convStatus]);

  if (!isModalOpen) {
    return null;
  }

  const handlePracticeAgain = () => {
    if (currentReport?.nextExercise) {
      setCustomExerciseScenario(currentReport.nextExercise);
    }
    dismissReport();
    const startBtn = document.getElementById('start-session-btn');
    if (startBtn) {
      startBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    startSession();
  };

  const handleEnrollInPlan = (whatsappMessage?: string) => {
    dismissReport();
    // 1. Scroll to pricing plans section
    const plansSection = document.getElementById('pricing-plans-section');
    if (plansSection) {
      plansSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // 2. Open WhatsApp if pre-filled message is provided
    if (whatsappMessage) {
      const url = getWhatsAppUrl(whatsappMessage);
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const topErrors = currentReport?.topErrors?.slice(0, 3) || [];
  const vocabItems = currentReport?.vocabularyUsed || [];

  // Fallback defaults for score and competencies if session report was generated before or externally
  const overallScore = currentReport?.overallScore ?? 75;
  const cefrBand = currentReport?.cefrLevel ?? (currentReport?.level === 'beginner' ? 'A2' : currentReport?.level === 'advanced' ? 'C1' : 'B1');
  const competencies = currentReport?.competencies ?? {
    discourseFluency: 78,
    syntacticControl: 72,
    lexicalPrecision: 74,
    phonologicalControl: 76,
  };
  const plan = currentReport?.recommendedPlan;

  return (
    <div
      id="student-report-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center ti-modal-backdrop-safe bg-[#1A3153]/80 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-report-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isGenerating) {
          handleCloseModal();
        }
      }}
    >
      <div
        id="student-report-modal-card"
        data-lenis-prevent
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl max-h-full overflow-y-auto overscroll-contain rounded-[var(--radius-container)] p-4 sm:p-5 box-border bg-[#FAFAFA] text-[#1A3153] dark:bg-[#132642] dark:text-[#FAFAFA] border border-[#A7C7E7] dark:border-[#A7C7E7]/30 shadow-2xl flex flex-col my-auto"
      >
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 bg-gradient-to-r from-[#1A3153] to-[#12223a] text-[#FAFAFA] border-b border-[#A7C7E7]/30">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#E09B30]/20 border border-[#E09B30] flex items-center justify-center text-[#E09B30] shrink-0">
              <Sparkles size={16} />
            </div>
            <div className="min-w-0">
              <h2
                id="student-report-title"
                className="font-montserrat font-bold text-base sm:text-lg tracking-tight truncate"
              >
                {modalCopy.title}
              </h2>
              {currentReport && (
                <p className="text-xs text-[#A7C7E7] truncate">
                  {currentReport.scenarioTitle === 'Diagnostic Placement Test'
                    ? reportIsEs
                      ? 'Diagnóstico hablado (90 s) • Resultado orientativo'
                      : '90s Spoken Diagnostic • Estimated Result'
                    : currentReport.scenarioTitle}
                </p>
              )}
            </div>
          </div>

          <button
            id="close-student-report-btn"
            onClick={handleCloseModal}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#A7C7E7] hover:text-[#FAFAFA] hover:bg-[#FAFAFA]/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E09B30] shrink-0"
            aria-label={modalCopy.closeBtn}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          {/* 1. Loading State */}
          {isGenerating && (
            <div
              id="student-report-loading"
              className="py-12 flex flex-col items-center justify-center text-center space-y-4"
            >
              <div className="relative">
                <div className="w-16 h-16 rounded-full border-4 border-[#A7C7E7]/30 border-t-[#E09B30] animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center text-[#E09B30]">
                  <Sparkles size={22} className="animate-pulse" />
                </div>
              </div>
              <div className="max-w-md space-y-2">
                <h3 className="font-montserrat font-bold text-lg text-[#1A3153] dark:text-[#FAFAFA]">
                  {modalCopy.analyzingTitle}
                </h3>
                <p className="font-inter text-sm text-[#4A5568] dark:text-[#A7C7E7] leading-relaxed">
                  {modalCopy.analyzingSubtitle}
                </p>
              </div>
            </div>
          )}

          {/* 2. Session Too Short Notice */}
          {!isGenerating && tooShortNotice && (
            <div
              id="student-report-too-short"
              className="py-8 flex flex-col items-center text-center space-y-4"
            >
              <div className="w-14 h-14 rounded-full bg-[#E09B30]/15 border border-[#E09B30]/40 flex items-center justify-center text-[#E09B30]">
                <Clock size={24} />
              </div>
              <div className="max-w-md space-y-2">
                <h3 className="font-montserrat font-bold text-lg text-[#1A3153] dark:text-[#FAFAFA]">
                  {modalCopy.tooShortTitle}
                </h3>
                <p className="font-inter text-sm text-[#4A5568] dark:text-[#A7C7E7] leading-relaxed">
                  {tooShortNotice || modalCopy.tooShortDesc}
                </p>
              </div>
            </div>
          )}

          {/* 3. Error Notice */}
          {!isGenerating && error && (
            <div
              id="student-report-error"
              className="py-8 flex flex-col items-center text-center space-y-4"
            >
              <div className="w-14 h-14 rounded-full bg-red-100 border border-red-300 text-red-600 dark:bg-red-950/50 dark:border-red-500/40 dark:text-red-300 flex items-center justify-center">
                <AlertCircle size={24} />
              </div>
              <div className="max-w-md space-y-2">
                <h3 className="font-montserrat font-bold text-lg text-red-700 dark:text-red-300">
                  {modalCopy.errorTitle}
                </h3>
                <p className="font-inter text-sm text-[#4A5568] dark:text-[#A7C7E7] leading-relaxed">
                  {error}
                </p>
                {isRateLimited && (
                  <p className="text-xs text-[#9A6515] dark:text-[#E09B30] font-medium">
                    {reportStrings.rateLimitTitle}
                  </p>
                )}
              </div>
              <button
                id="retry-report-generation-btn"
                onClick={retryGeneration}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-montserrat font-bold text-xs uppercase tracking-wider bg-[#1A3153] text-[#FAFAFA] hover:bg-[#12223a] dark:bg-[#E09B30] dark:text-[#091326] dark:hover:bg-[#ECAA41] transition-all"
              >
                <RefreshCw size={14} />
                <span>{modalCopy.retryBtn}</span>
              </button>
            </div>
          )}

          {/* 4. Complete Analytical Report Content */}
          {!isGenerating && !tooShortNotice && !error && currentReport && (
            <>
              {/* Overall Estimated CEFR Score & Band Card */}
              <div
                id="cefr-overall-score-card"
                className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#1A3153] via-[#1A3153] to-[#12223a] text-[#FAFAFA] border border-[#A7C7E7]/30 shadow-md flex flex-col gap-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="relative flex items-center justify-center w-20 h-20 rounded-2xl bg-[#FAFAFA]/10 border-2 border-[#E09B30] shadow-inner shrink-0">
                      <span className="font-montserrat font-extrabold text-3xl text-[#FAFAFA]">
                        {overallScore}
                      </span>
                      <span className="absolute bottom-1.5 text-[9px] uppercase tracking-wider font-semibold text-[#A7C7E7]">
                        / 100
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7]">
                        {modalCopy.cefrLevel}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          id="estimated-cefr-badge"
                          className="px-3 py-1 rounded-full bg-[#E09B30] text-[#091326] text-xs sm:text-sm font-montserrat font-extrabold tracking-wide shadow-sm"
                        >
                          {reportIsEs ? `Nivel MCER estimado: ${cefrBand}` : `Estimated CEFR level: ${cefrBand}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#A7C7E7]">
                    <span className="flex items-center gap-1.5 bg-[#FAFAFA]/10 px-3 py-1 rounded-full border border-[#A7C7E7]/25">
                      <Clock size={12} className="text-[#E09B30]" />
                      <strong>{currentReport.stats.durationFormatted}</strong>
                    </span>
                    <span className="flex items-center gap-1.5 bg-[#FAFAFA]/10 px-3 py-1 rounded-full border border-[#A7C7E7]/25">
                      <MessageSquare size={12} className="text-[#E09B30]" />
                      <strong>{currentReport.stats.learnerWords} {modalCopy.wordsSpoken}</strong>
                    </span>
                  </div>
                </div>

                {currentReport.levelExplanation && (
                  <p className="font-inter text-xs text-[#A7C7E7] leading-relaxed border-t border-[#A7C7E7]/20 pt-2.5">
                    {currentReport.levelExplanation}
                  </p>
                )}
              </div>

              {/* Summary Description + Optional Hear Feedback Button */}
              <div className="bg-[#1A3153]/5 dark:bg-[#0d1829] rounded-xl p-3.5 border border-[#A7C7E7]/40 dark:border-[#A7C7E7]/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
                    {reportIsEs ? 'Resumen de tu muestra' : 'Sample summary'}
                  </span>
                  <button
                    type="button"
                    id="listen-report-summary-btn"
                    onClick={() => {
                      if (summaryAudioActive && (voiceState.status === 'loading' || voiceState.status === 'speaking')) {
                        personaVoicePlayer.stop();
                        setSummaryAudioActive(false);
                        return;
                      }
                      const segments = buildFeedbackSpeechSegments(currentReport, reportLang);
                      setAudioUnavailable(false);
                      setSummaryAudioActive(true);
                      void personaVoicePlayer.speakSegments(segments, persona, {
                        onAudioUnavailable: () => {
                          setSummaryAudioActive(false);
                          setAudioUnavailable(true);
                        },
                      });
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-full bg-[#FFFFFF] dark:bg-[#1A3153] border border-[#1A3153]/20 dark:border-[#A7C7E7]/30 text-[11px] font-montserrat font-bold text-[#1A3153] dark:text-[#FAFAFA] inline-flex items-center gap-1.5 cursor-pointer hover:border-[#E09B30]"
                  >
                    {summaryAudioActive && (voiceState.status === 'loading' || voiceState.status === 'speaking') ? (
                      <>
                        <Square size={12} className="text-[#9A6515] dark:text-[#E09B30]" aria-hidden="true" />
                        <span>{reportIsEs ? 'Detener audio' : 'Stop audio'}</span>
                      </>
                    ) : (
                      <>
                        <Volume2 size={13} className="text-[#9A6515] dark:text-[#E09B30]" aria-hidden="true" />
                        <span>{reportIsEs ? 'Escuchar resumen' : 'Hear feedback'}</span>
                      </>
                    )}
                  </button>
                </div>
                {audioUnavailable && (
                  <p className="font-inter text-[11px] text-[#9A6515] dark:text-[#E09B30]">
                    {reportIsEs
                      ? 'El audio no está disponible en este momento. Tu devolución completa sigue visible aquí.'
                      : 'Audio playback is unavailable right now. Your full written feedback stays below.'}
                  </p>
                )}
                <p className="font-inter text-xs sm:text-sm text-[#1A3153] dark:text-[#FAFAFA] leading-relaxed">
                  {currentReport.summary}
                </p>
                {currentReport.strengths && currentReport.strengths.length > 0 && (
                  <ul className="space-y-1 pt-1 border-t border-[#A7C7E7]/25 text-xs text-[#334155] dark:text-[#A7C7E7]">
                    {currentReport.strengths.map((str, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2 size={13} className="text-[#10b981] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{str}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Single-Use Optional Diagnostic Retry Card */}
              <DiagnosticRetryCard report={currentReport} />

              {/* 4 CEFR Competency Sub-Scores Progress Bars */}
              <div className="p-4 rounded-2xl bg-[#FAFAFA] dark:bg-[#0d1829] border border-[#A7C7E7] dark:border-[#A7C7E7]/25 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-[#A7C7E7]/30 dark:border-[#A7C7E7]/20 pb-2">
                  <h3 className="font-montserrat font-bold text-xs uppercase tracking-wider text-[#1A3153] dark:text-[#FAFAFA] flex items-center gap-1.5">
                    <BarChart3 size={15} className="text-[#E09B30]" />
                    <span>{modalCopy.competenciesTitle}</span>
                  </h3>
                  <span className="text-[11px] text-[#4A5568] dark:text-[#A7C7E7] font-semibold">
                    {reportIsEs ? 'Escala MCER' : 'CEFR Scale'}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {/* 1. Discourse Fluency */}
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-[#1A3153] dark:text-[#FAFAFA]">{modalCopy.discourseFluency}</span>
                      <strong className="text-[#1A3153] dark:text-[#FAFAFA]">{competencies.discourseFluency}/100</strong>
                    </div>
                    <div className="w-full bg-slate-200 dark:bg-[#1A3153] rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-[#1A3153] dark:bg-[#A7C7E7] h-2 rounded-full transition-all duration-500"
                        style={{ width: `${competencies.discourseFluency}%` }}
                      />
                    </div>
                  </div>

                  {/* 2. Syntactic Control */}
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-[#1A3153] dark:text-[#FAFAFA]">{modalCopy.syntacticControl}</span>
                      <strong className="text-[#1A3153] dark:text-[#FAFAFA]">{competencies.syntacticControl}/100</strong>
                    </div>
                    <div className="w-full bg-slate-200 dark:bg-[#1A3153] rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-[#E09B30] h-2 rounded-full transition-all duration-500"
                        style={{ width: `${competencies.syntacticControl}%` }}
                      />
                    </div>
                  </div>

                  {/* 3. Lexical Precision */}
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-[#1A3153] dark:text-[#FAFAFA]">{modalCopy.lexicalPrecision}</span>
                      <strong className="text-[#1A3153] dark:text-[#FAFAFA]">{competencies.lexicalPrecision}/100</strong>
                    </div>
                    <div className="w-full bg-slate-200 dark:bg-[#1A3153] rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-[#1A3153] dark:bg-[#A7C7E7] h-2 rounded-full transition-all duration-500"
                        style={{ width: `${competencies.lexicalPrecision}%` }}
                      />
                    </div>
                  </div>

                  {/* 4. Phonological Control */}
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-[#1A3153] dark:text-[#FAFAFA]">{modalCopy.phonologicalControl}</span>
                      <strong className="text-[#1A3153] dark:text-[#FAFAFA]">{competencies.phonologicalControl}/100</strong>
                    </div>
                    <div className="w-full bg-slate-200 dark:bg-[#1A3153] rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-[#E09B30] h-2 rounded-full transition-all duration-500"
                        style={{ width: `${competencies.phonologicalControl}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Top 3 Recasts (Side-by-side with #E09B30 highlight) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-montserrat font-bold text-xs uppercase tracking-wider text-[#1A3153] dark:text-[#FAFAFA] flex items-center gap-1.5">
                    <Sparkles size={14} className="text-[#E09B30]" />
                    <span>{modalCopy.recastsTitle}</span>
                  </h3>
                  <span className="text-[11px] text-[#4A5568] dark:text-[#A7C7E7] font-medium">
                    {topErrors.length > 0 ? `${topErrors.length} / 3` : ''}
                  </span>
                </div>

                {topErrors.length > 0 ? (
                  <div className="space-y-2">
                    {topErrors.map((err, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0d1829] border border-[#A7C7E7] dark:border-[#A7C7E7]/25 shadow-xs space-y-2 hover:border-[#E09B30] transition-colors"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {/* What you said */}
                          <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-200 text-[#4A5568] dark:bg-[#1A3153]/60 dark:border-[#A7C7E7]/20 dark:text-[#A7C7E7]">
                            <span className="block text-[9px] font-montserrat font-bold uppercase tracking-wider text-[#4A5568]/80 dark:text-[#A7C7E7]/80 mb-0.5">
                              {modalCopy.whatYouSaid}
                            </span>
                            <span className="italic line-through decoration-red-400">
                              "{err.original}"
                            </span>
                          </div>

                          {/* Professional English Alternative */}
                          <div className="p-2.5 rounded-lg bg-[#E09B30]/10 border-2 border-[#E09B30] text-[#1A3153] dark:text-[#FAFAFA] font-semibold">
                            <span className="block text-[9px] font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30] mb-0.5 flex items-center gap-1">
                              <Sparkles size={9} />
                              {modalCopy.alternativeHeading}
                            </span>
                            <span>"{err.corrected}"</span>
                          </div>
                        </div>

                        {err.explanation && (
                          <p className="text-[11px] text-[#4A5568] dark:text-[#A7C7E7] px-1 italic flex items-center gap-1.5">
                            <Lightbulb size={12} className="text-[#E09B30] shrink-0" />
                            <span>{err.explanation}</span>
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-500/35 dark:text-emerald-200 flex items-center gap-2.5 text-xs">
                    <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-300 flex-shrink-0" />
                    <div>
                      <strong className="block font-semibold">
                        {modalCopy.noErrorsTitle}
                      </strong>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        {modalCopy.noErrorsDesc}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Active Paid Plan Confirmation OR Recommended Coaching Plan Card */}
              {hasPaidPlan ? (
                <div
                  id="active-paid-plan-status-card"
                  className="p-4 sm:p-5 rounded-2xl bg-[#1A3153] text-[#FAFAFA] border border-[#10B981]/50 shadow-md space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#A7C7E7]/20 pb-3">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10B981]/20 border border-[#10B981]/50 text-[#10B981] text-xs font-montserrat font-bold uppercase tracking-wider">
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>{getActivePlanDisplayLabel(user, isEs)}</span>
                    </div>
                  </div>
                  <p className="font-inter text-xs sm:text-sm text-[#A7C7E7] leading-relaxed">
                    {isEs
                      ? 'Tu plan activo ya incluye sesiones ilimitadas en Voz 24/7 y seguimiento completo en el Mapa Interactivo.'
                      : 'Your active plan includes unlimited 24/7 Voice Lab practice and full Interactive Map tracking.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      id="go-to-my-path-report-btn"
                      type="button"
                      onClick={handleGoToMyPath}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full font-montserrat font-bold text-xs uppercase tracking-wider bg-[#E09B30] text-[#091326] hover:bg-[#ECAA41] transition-all cursor-pointer"
                    >
                      <Target size={14} aria-hidden="true" />
                      <span>{reportIsEs ? 'Ir al Mapa Interactivo' : 'Go to Interactive Map'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                !isStoreApp && plan && (
                  <div
                    id="recommended-coaching-plan-card"
                    className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#1A3153] to-[#12223a] text-[#FAFAFA] border-2 border-[#E09B30] shadow-lg space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#A7C7E7]/25 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#E09B30] animate-ping" />
                        <span className="text-[10px] font-montserrat font-bold uppercase tracking-widest text-[#E09B30]">
                          {modalCopy.recommendedPlanTitle}
                        </span>
                      </div>
                      <span className="text-xs font-montserrat font-bold px-2.5 py-0.5 rounded-full bg-[#E09B30]/20 text-[#E09B30] border border-[#E09B30]/40">
                        {plan.priceBob} / {plan.priceUsd}
                      </span>
                    </div>

                    <div>
                      <h4 className="font-montserrat font-extrabold text-lg sm:text-xl text-[#FAFAFA]">
                        {plan.name}
                      </h4>
                      <p className="font-inter text-xs sm:text-sm text-[#A7C7E7] leading-relaxed mt-1">
                        {plan.reason}
                      </p>
                    </div>

                    {/* Primary CTA Button */}
                    <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
                      <button
                        id="enroll-recommended-plan-btn"
                        onClick={() => handleEnrollInPlan(plan.whatsappMessage)}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full font-montserrat font-bold text-xs uppercase tracking-wider bg-[#E09B30] text-[#091326] hover:bg-[#ECAA41] transition-all shadow-md shadow-[#E09B30]/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E09B30]"
                      >
                        <span>{reportIsEs ? `Inscribirme al ${plan.name}` : `Enroll in ${plan.name}`}</span>
                        <ExternalLink size={13} />
                      </button>

                      <button
                        onClick={() => handleEnrollInPlan()}
                        className="w-full sm:w-auto text-xs text-[#A7C7E7] hover:text-[#FAFAFA] hover:underline font-medium py-1 px-3"
                      >
                        {modalCopy.explorePlansBtn}
                      </button>
                    </div>
                  </div>
                )
              )}

              {/* Target Vocabulary Used & Quick Next-Step Exercise */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Vocabulary Tags */}
                <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0d1829] border border-[#A7C7E7] dark:border-[#A7C7E7]/25 space-y-1.5">
                  <span className="block font-montserrat font-bold text-xs uppercase tracking-wider text-[#1A3153] dark:text-[#FAFAFA] flex items-center gap-1.5">
                    <BookOpen size={12} className="text-[#E09B30]" />
                    {modalCopy.vocabTitle}
                  </span>
                  {vocabItems.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {vocabItems.map((word, wIdx) => (
                        <span
                          key={wIdx}
                          className="px-2 py-0.5 rounded-full bg-[#A7C7E7]/25 dark:bg-[#1A3153] border border-[#A7C7E7] dark:border-[#A7C7E7]/35 text-[11px] font-semibold text-[#1A3153] dark:text-[#FAFAFA] inline-flex items-center gap-1"
                        >
                          <CheckCircle2 size={11} className="text-[#10b981]" />
                          <span>{word}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#4A5568] dark:text-[#A7C7E7] italic pt-0.5">
                      {modalCopy.noVocabDesc}
                    </p>
                  )}
                </div>

                {/* 1 Quick Next-Step Exercise */}
                <div className="p-3 rounded-xl bg-gradient-to-br from-[#E09B30]/10 to-[#E09B30]/5 dark:bg-[#0d1829] border border-[#E09B30]/40 space-y-1.5">
                  <span className="block font-montserrat font-bold text-xs uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30] flex items-center gap-1.5">
                    <Award size={12} />
                    {modalCopy.nextStepTitle}
                  </span>
                  <p className="font-inter text-xs text-[#1A3153] dark:text-[#FAFAFA] font-medium leading-relaxed">
                    {currentReport.nextExercise}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Modal Actions Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-100 dark:bg-[#0d1829] border-t border-[#A7C7E7]/30 dark:border-[#A7C7E7]/20 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
          <button
            id="close-student-report-footer-btn"
            onClick={handleCloseModal}
            className="w-full sm:w-auto px-6 py-2 rounded-full font-montserrat font-semibold text-xs uppercase tracking-wider border border-[#A7C7E7] dark:border-[#A7C7E7]/35 text-[#4A5568] dark:text-[#A7C7E7] hover:bg-slate-200 hover:text-[#1A3153] dark:hover:bg-[#1A3153] dark:hover:text-[#FAFAFA] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A3153] dark:focus-visible:ring-[#E09B30]"
          >
            {modalCopy.closeBtn}
          </button>

          <div className="w-full sm:w-auto flex flex-col sm:flex-row items-center gap-2.5">
            {!isGenerating && !isAuthenticated && (
              <button
                id="save-score-unlock-resources-btn"
                type="button"
                onClick={handleSaveScoreAndUnlock}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2 rounded-full font-montserrat font-bold text-xs uppercase tracking-wider bg-[#E09B30] text-[#1A3153] hover:bg-[#c88624] hover:text-[#FAFAFA] transition-all duration-200 shadow-md shadow-[#E09B30]/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E09B30] cursor-pointer"
              >
                <Sparkles size={14} />
                <span>{translations[reportLang].authModal.saveScoreAndUnlock}</span>
              </button>
            )}

            {!isGenerating && (
              <button
                id="practice-again-student-report-btn"
                onClick={handlePracticeAgain}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-2 rounded-full font-montserrat font-bold text-xs uppercase tracking-wider transition-all duration-200 shadow-md focus:outline-none focus-visible:ring-2 cursor-pointer ${
                  !isAuthenticated
                    ? 'border border-[#A7C7E7] dark:border-[#A7C7E7]/35 text-[#1A3153] dark:text-[#FAFAFA] hover:bg-slate-200 dark:hover:bg-[#1A3153] focus-visible:ring-[#1A3153] dark:focus-visible:ring-[#E09B30]'
                    : 'bg-[#E09B30] text-[#1A3153] hover:bg-[#c88624] hover:text-[#FAFAFA] shadow-[#E09B30]/25 focus-visible:ring-[#E09B30]'
                }`}
              >
                <Play size={13} fill="currentColor" />
                <span>{modalCopy.practiceAgainBtn}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentReportModal;
