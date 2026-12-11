import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mic,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { SessionReport } from '../modules/report/types';
import { useReportStore } from '../modules/report/reportStore';
import { useConversationStore } from '../modules/conversation/conversationStore';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import { cleanTranscript } from '../modules/conversation/transcriptCleaner';
import { personaVoicePlayer } from '../modules/audio/personaVoicePlayer';
import { buildRetryFeedbackSpeechSegments } from '../modules/report/feedbackSpeech';
import { trackEvent } from '../utils/analytics';

interface DiagnosticRetryCardProps {
  report: SessionReport;
}

export const DiagnosticRetryCard: React.FC<DiagnosticRetryCardProps> = ({ report }) => {
  const retryEntry = useReportStore((s) => s.retryByReportId[report.id]);
  const beginDiagnosticRetry = useReportStore((s) => s.beginDiagnosticRetry);
  const markDiagnosticRetryRecording = useReportStore((s) => s.markDiagnosticRetryRecording);
  const submitDiagnosticRetry = useReportStore((s) => s.submitDiagnosticRetry);
  const failDiagnosticRetry = useReportStore((s) => s.failDiagnosticRetry);
  const cancelDiagnosticRetry = useReportStore((s) => s.cancelDiagnosticRetry);

  const convStatus = useConversationStore((s) => s.status);
  const convMessages = useConversationStore((s) => s.messages);
  const convError = useConversationStore((s) => s.errorMessage);
  const isUserSpeaking = useConversationStore((s) => s.isUserSpeaking);
  const startSession = useConversationStore((s) => s.startSession);
  const stopSession = useConversationStore((s) => s.stopSession);
  const clearError = useConversationStore((s) => s.clearError);

  const persona = useTeachingStore((s) => s.persona);

  const [typedAnswer, setTypedAnswer] = useState('');
  const [showTextFallback, setShowTextFallback] = useState(false);
  const [retryAudioUnavailable, setRetryAudioUnavailable] = useState(false);

  const doubleTapLockRef = useRef(false);
  const retryOwnedSessionRef = useRef(false);
  const baselineMsgCountRef = useRef(0);
  const silenceCommitTimerRef = useRef<number | null>(null);

  const feedbackLang = report.feedbackLanguage || 'es';
  const isEs = feedbackLang === 'es';
  const focus = report.practiceFocus;
  const retryStatus = retryEntry?.status || 'idle';

  const latestRetryUserText = useMemo(() => {
    if (!retryOwnedSessionRef.current) return '';
    return convMessages
      .slice(baselineMsgCountRef.current)
      .filter((m) => m.role === 'user')
      .map((m) => cleanTranscript(m.content || '').trim())
      .filter((txt) => txt.length > 0 && !txt.startsWith('['))
      .join(' ')
      .trim();
  }, [convMessages]);

  // Cleanup any retry-owned voice capture when unmounted or switching report
  useEffect(() => {
    return () => {
      if (silenceCommitTimerRef.current !== null) {
        window.clearTimeout(silenceCommitTimerRef.current);
      }
      if (retryOwnedSessionRef.current) {
        const s = useConversationStore.getState().status;
        if (s === 'connected' || s === 'connecting' || s === 'requesting_token') {
          useConversationStore.getState().stopSession({ skipGlobalReport: true });
        }
        retryOwnedSessionRef.current = false;
      }
    };
  }, [report.id]);

  // Transition starting -> recording when connected
  useEffect(() => {
    if (retryOwnedSessionRef.current && retryStatus === 'starting' && convStatus === 'connected') {
      markDiagnosticRetryRecording(report.id);
    }
  }, [convStatus, retryStatus, report.id, markDiagnosticRetryRecording]);

  // Surface voice mic denial or dropped connection gracefully without erasing report
  useEffect(() => {
    if (!retryOwnedSessionRef.current) return;
    if (convStatus === 'error' && convError && (retryStatus === 'starting' || retryStatus === 'recording')) {
      retryOwnedSessionRef.current = false;
      doubleTapLockRef.current = false;
      setShowTextFallback(true);
      failDiagnosticRetry(report.id, convError);
    }
  }, [convStatus, convError, retryStatus, report.id, failDiagnosticRetry]);

  // Automatically finalize the single retry answer once the learner finishes speaking + 1.5s pause
  useEffect(() => {
    if (silenceCommitTimerRef.current !== null) {
      window.clearTimeout(silenceCommitTimerRef.current);
      silenceCommitTimerRef.current = null;
    }
    if (!retryOwnedSessionRef.current || retryStatus !== 'recording') return;
    if (isUserSpeaking) return;

    const wordCount = latestRetryUserText.split(/\s+/).filter(Boolean).length;
    if (wordCount < 2) return;

    silenceCommitTimerRef.current = window.setTimeout(() => {
      if (!retryOwnedSessionRef.current) return;
      retryOwnedSessionRef.current = false;
      useConversationStore.getState().stopSession({ skipGlobalReport: true });
      void submitDiagnosticRetry(report.id, latestRetryUserText);
    }, 1600);

    return () => {
      if (silenceCommitTimerRef.current !== null) {
        window.clearTimeout(silenceCommitTimerRef.current);
      }
    };
  }, [retryStatus, isUserSpeaking, latestRetryUserText, report.id, submitDiagnosticRetry]);

  if (!focus) return null;

  const handleStartRetry = async () => {
    if (doubleTapLockRef.current) return;
    const locked = beginDiagnosticRetry(report.id);
    if (!locked) return;

    doubleTapLockRef.current = true;
    clearError();
    trackEvent('diagnostic_retry_started', { lang: feedbackLang });

    const singleAnswerInstruction = [
      'You are Teacher Ivan listening silently while the student speaks one short English answer to a single follow-up prompt.',
      `Follow-up question already shown on screen: "${focus.followUpQuestionEn}".`,
      'Wait patiently without interrupting. Give only a brief warm acknowledgment ("Thanks, got it!") when asked, or stay silent so the app can evaluate their answer cleanly.',
    ].join('\n');

    baselineMsgCountRef.current = useConversationStore.getState().messages.length;
    retryOwnedSessionRef.current = true;

    try {
      await startSession(undefined, {
        preserveReport: true,
        tokenPurpose: 'lesson_voice',
        customInstruction: singleAnswerInstruction,
        skipQuotaSync: true,
      });
      const latestStatus = useConversationStore.getState().status;
      if (latestStatus !== 'connected' && latestStatus !== 'connecting' && latestStatus !== 'requesting_token') {
        retryOwnedSessionRef.current = false;
        doubleTapLockRef.current = false;
        setShowTextFallback(true);
        const msg = useConversationStore.getState().errorMessage;
        if (msg) {
          failDiagnosticRetry(report.id, msg);
        } else {
          cancelDiagnosticRetry(report.id);
        }
      }
    } catch {
      retryOwnedSessionRef.current = false;
      doubleTapLockRef.current = false;
      setShowTextFallback(true);
      failDiagnosticRetry(
        report.id,
        isEs
          ? 'No pudimos iniciar el micrófono. Escribe tu respuesta abajo o vuelve a intentar.'
          : 'Could not start microphone capture. Type your answer below or try again.'
      );
    }
  };

  const handleStopAndSubmitVoice = () => {
    if (silenceCommitTimerRef.current !== null) {
      window.clearTimeout(silenceCommitTimerRef.current);
      silenceCommitTimerRef.current = null;
    }
    const candidate = cleanTranscript(latestRetryUserText || typedAnswer).trim();
    retryOwnedSessionRef.current = false;
    stopSession({ skipGlobalReport: true });
    if (!candidate) {
      doubleTapLockRef.current = false;
      setShowTextFallback(true);
      failDiagnosticRetry(
        report.id,
        isEs
          ? 'No detectamos tu respuesta hablada. Escríbela abajo o intenta hablar de nuevo.'
          : 'We did not capture your spoken answer. Type it below or try speaking again.'
      );
      return;
    }
    void submitDiagnosticRetry(report.id, candidate);
  };

  const handleSubmitTypedRetry = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = typedAnswer.trim();
    if (!clean) return;
    if (retryOwnedSessionRef.current) {
      retryOwnedSessionRef.current = false;
      stopSession({ skipGlobalReport: true });
    }
    void submitDiagnosticRetry(report.id, clean);
  };

  const isRetryInFlight =
    retryStatus === 'starting' || retryStatus === 'recording' || retryStatus === 'processing';

  return (
    <div
      id="diagnostic-practice-retry-card"
      className="p-4 rounded-2xl bg-[#FAFAFA] dark:bg-[#0d1829] border-2 border-[#E09B30]/60 shadow-sm space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
          <Sparkles size={14} aria-hidden="true" />
          <span>
            {focus.mode === 'correction'
              ? isEs
                ? 'Tu mejora clave de esta sesión'
                : 'Your key improvement from this check'
              : focus.mode === 'polite_upgrade'
              ? isEs
                ? 'Opción más cortés para sonar aún más natural'
                : 'More polite option for this situation'
              : isEs
              ? 'Frase práctica para reforzar'
              : 'Useful phrase to practice'}
          </span>
        </span>

        <button
          type="button"
          id="hear-focus-phrase-btn"
          onClick={() => personaVoicePlayer.speak(focus.targetPhraseEn, persona, { language: 'en' })}
          className="min-h-[36px] px-3 py-1 rounded-full bg-[#EEF3F8] dark:bg-[#1A3153] border border-[#1A3153]/15 dark:border-[#A7C7E7]/30 text-[11px] font-montserrat font-bold text-[#1A3153] dark:text-[#FAFAFA] inline-flex items-center gap-1.5 cursor-pointer hover:border-[#E09B30]"
        >
          <Volume2 size={13} className="text-[#9A6515] dark:text-[#E09B30]" aria-hidden="true" />
          <span>{isEs ? 'Escuchar en inglés' : 'Hear in English'}</span>
        </button>
      </div>

      {/* Concrete correction, polite phrasing option, or practice phrase */}
      {focus.mode === 'correction' && focus.originalEn && focus.correctedEn ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-[#1A3153]/60 border border-slate-200 dark:border-[#A7C7E7]/20 text-[#4A5568] dark:text-[#A7C7E7]">
            <span className="block text-[10px] font-montserrat font-bold uppercase tracking-wider mb-0.5">
              {isEs ? 'Dijiste:' : 'You said:'}
            </span>
            <span className="italic line-through decoration-red-400">"{focus.originalEn}"</span>
          </div>
          <div className="p-2.5 rounded-xl bg-[#E09B30]/10 border-2 border-[#E09B30] text-[#1A3153] dark:text-[#FAFAFA] font-semibold">
            <span className="block text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30] mb-0.5">
              {isEs ? 'Mejor:' : 'Better:'}
            </span>
            <span>"{focus.correctedEn}"</span>
          </div>
        </div>
      ) : focus.mode === 'polite_upgrade' && focus.originalEn && focus.correctedEn ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-[#1A3153]/60 border border-emerald-200 dark:border-[#A7C7E7]/25 text-[#1A3153] dark:text-[#A7C7E7]">
            <span className="block text-[10px] font-montserrat font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-0.5">
              {isEs ? 'Lo que dijiste (claro y correcto):' : 'What you said (clear and grammatical):'}
            </span>
            <span>"{focus.originalEn}"</span>
          </div>
          <div className="p-2.5 rounded-xl bg-[#E09B30]/10 border-2 border-[#E09B30] text-[#1A3153] dark:text-[#FAFAFA] font-semibold">
            <span className="block text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30] mb-0.5">
              {isEs ? 'Opción más cortés en inglés:' : 'More polite option in English:'}
            </span>
            <span>"{focus.correctedEn}"</span>
          </div>
        </div>
      ) : (
        <div className="p-3 rounded-xl bg-[#E09B30]/10 border border-[#E09B30] text-xs text-[#1A3153] dark:text-[#FAFAFA] font-semibold">
          <span className="block text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30] mb-0.5">
            {isEs ? 'Frase modelo en inglés:' : 'Practice phrase in English:'}
          </span>
          <span>"{focus.targetPhraseEn}"</span>
        </div>
      )}

      <p className="font-inter text-xs text-[#334155] dark:text-[#A7C7E7] leading-relaxed">
        {focus.explanation}
      </p>

      {/* Single-use optional retry control */}
      {retryStatus === 'idle' && (
        <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            id="diagnostic-retry-trigger-btn"
            onClick={handleStartRetry}
            className="min-h-[44px] px-5 py-2 rounded-full bg-[#E09B30] hover:bg-[#c88624] text-[#091326] hover:text-[#FAFAFA] font-montserrat font-bold text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-sm cursor-pointer transition-colors"
          >
            <Mic size={15} aria-hidden="true" />
            <span>{isEs ? 'Vuelve a intentarlo' : 'Try that answer again'}</span>
          </button>
          <span className="text-[11px] text-[#4A5568] dark:text-[#A7C7E7]">
            {isEs ? 'Opcional • 1 intento extra gratis' : 'Optional • 1 free practice try'}
          </span>
        </div>
      )}

      {/* Active single-answer prompt & voice capture */}
      {(retryStatus === 'starting' || retryStatus === 'recording' || retryStatus === 'processing' || retryStatus === 'error') && (
        <div className="p-3.5 rounded-xl bg-[#EEF3F8] dark:bg-[#132642] border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <span className="block text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30] mb-1">
                {isEs ? 'Responde en inglés esta nueva pregunta:' : 'Answer this fresh question in English:'}
              </span>
              <p className="font-inter text-xs sm:text-sm font-semibold text-[#1A3153] dark:text-[#FAFAFA]">
                "{focus.followUpQuestionEn}"
              </p>
            </div>
            <button
              type="button"
              onClick={() => personaVoicePlayer.speak(focus.followUpQuestionEn, persona, { language: 'en' })}
              className="min-h-[36px] px-3 py-1 rounded-full bg-[#FFFFFF] dark:bg-[#091326] border border-[#1A3153]/20 dark:border-[#A7C7E7]/30 text-[11px] font-montserrat font-bold text-[#1A3153] dark:text-[#FAFAFA] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Volume2 size={13} className="text-[#9A6515] dark:text-[#E09B30]" aria-hidden="true" />
              <span>{isEs ? 'Escuchar pregunta' : 'Hear question'}</span>
            </button>
          </div>

          {retryStatus === 'starting' && (
            <div className="flex items-center gap-2 text-xs text-[#1A3153] dark:text-[#A7C7E7]">
              <Loader2 size={14} className="animate-spin text-[#E09B30]" />
              <span>{isEs ? 'Activando micrófono...' : 'Starting microphone...'}</span>
            </div>
          )}

          {retryStatus === 'recording' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#047857] dark:text-[#10B981]">
                  <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                  {isUserSpeaking
                    ? isEs
                      ? 'Escuchando tu respuesta...'
                      : 'Listening to your answer...'
                    : isEs
                    ? 'Habla en inglés cuando estés listo...'
                    : 'Speak your English reply when ready...'}
                </span>
                <button
                  type="button"
                  id="diagnostic-retry-finish-voice-btn"
                  onClick={handleStopAndSubmitVoice}
                  className="min-h-[36px] px-3.5 py-1 rounded-full bg-[#1A3153] dark:bg-[#E09B30] text-[#FAFAFA] dark:text-[#091326] font-montserrat font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square size={11} fill="currentColor" aria-hidden="true" />
                  <span>{isEs ? 'Evaluar respuesta' : 'Evaluate reply'}</span>
                </button>
              </div>
              {latestRetryUserText && (
                <p className="p-2 rounded-lg bg-white/80 dark:bg-[#091326]/70 text-xs text-[#1A3153] dark:text-[#FAFAFA] italic">
                  "{latestRetryUserText}"
                </p>
              )}
            </div>
          )}

          {retryStatus === 'processing' && (
            <div className="flex items-center gap-2 text-xs text-[#1A3153] dark:text-[#A7C7E7]">
              <Loader2 size={14} className="animate-spin text-[#E09B30]" />
              <span>{isEs ? 'Revisando tu respuesta...' : 'Reviewing your answer...'}</span>
            </div>
          )}

          {retryStatus === 'error' && retryEntry?.error && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/40 text-xs text-red-800 dark:text-red-200 flex items-start gap-2"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-600 dark:text-red-300" />
              <div className="space-y-1.5">
                <p>{retryEntry.error}</p>
                <button
                  type="button"
                  onClick={() => {
                    cancelDiagnosticRetry(report.id);
                    doubleTapLockRef.current = false;
                  }}
                  className="font-montserrat font-bold text-[11px] uppercase tracking-wider underline cursor-pointer"
                >
                  {isEs ? 'Reintentar con micrófono' : 'Try microphone again'}
                </button>
              </div>
            </div>
          )}

          {(showTextFallback || retryStatus === 'error') && retryStatus !== 'processing' && (
            <form onSubmit={handleSubmitTypedRetry} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                placeholder={isEs ? 'O escribe tu respuesta en inglés aquí...' : 'Or type your English reply here...'}
                aria-label={isEs ? 'Respuesta en inglés' : 'English reply'}
                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#091326] border border-[#A7C7E7]/60 text-xs text-[#1A3153] dark:text-[#FAFAFA]"
              />
              <button
                type="submit"
                disabled={!typedAnswer.trim() || isRetryInFlight}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#E09B30] text-[#091326] font-montserrat font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send size={13} aria-hidden="true" />
                <span>{isEs ? 'Enviar' : 'Submit'}</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* Completed single-use retry feedback */}
      {retryStatus === 'completed' && retryEntry?.result && (
        <div
          id="diagnostic-retry-completed-feedback"
          className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/35 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-montserrat font-bold text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-300 shrink-0" />
              <span>
                {isEs ? 'Resultado de tu segundo intento' : 'Feedback on your retry'}
              </span>
            </div>
            <button
              type="button"
              id="hear-retry-feedback-btn"
              onClick={() => {
                setRetryAudioUnavailable(false);
                void personaVoicePlayer.speakSegments(
                  buildRetryFeedbackSpeechSegments(retryEntry.result!, feedbackLang),
                  persona,
                  { onAudioUnavailable: () => setRetryAudioUnavailable(true) },
                );
              }}
              className="min-h-[34px] px-2.5 py-1 rounded-full bg-white dark:bg-[#091326] border border-emerald-300 dark:border-emerald-500/40 text-[11px] font-montserrat font-bold text-[#1A3153] dark:text-[#FAFAFA] inline-flex items-center gap-1 cursor-pointer"
            >
              <Volume2 size={12} className="text-[#9A6515] dark:text-[#E09B30]" aria-hidden="true" />
              <span>{isEs ? 'Escuchar devolución' : 'Hear feedback'}</span>
            </button>
          </div>
          <p className="font-inter text-xs text-[#1A3153] dark:text-[#FAFAFA] leading-relaxed">
            {retryEntry.result.feedback}
          </p>
          {retryAudioUnavailable && (
            <p className="font-inter text-[11px] text-[#9A6515] dark:text-[#E09B30]">
              {isEs
                ? 'El audio no está disponible ahora; puedes leer el comentario arriba.'
                : 'Audio playback is unavailable right now; your written feedback remains above.'}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/70 dark:border-emerald-500/20">
            <span className="text-xs text-emerald-900 dark:text-emerald-100 font-medium">
              <strong>{isEs ? 'Modelo en inglés:' : 'Model answer:'}</strong> "{retryEntry.result.modelAnswerEn}"
            </span>
            <button
              type="button"
              id="hear-retry-model-answer-btn"
              onClick={() => personaVoicePlayer.speak(retryEntry.result!.modelAnswerEn, persona, { language: 'en' })}
              className="min-h-[34px] px-2.5 py-1 rounded-full bg-white dark:bg-[#091326] border border-emerald-300 dark:border-emerald-500/40 text-[11px] font-montserrat font-bold text-[#1A3153] dark:text-[#FAFAFA] inline-flex items-center gap-1 cursor-pointer"
            >
              <Volume2 size={12} className="text-[#9A6515] dark:text-[#E09B30]" aria-hidden="true" />
              <span>{isEs ? 'Escuchar' : 'Listen'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DiagnosticRetryCard;
