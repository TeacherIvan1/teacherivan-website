import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { useConversationStore } from '../modules/conversation/conversationStore';
import { cleanTranscript } from '../modules/conversation/transcriptCleaner';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import {
  cefrBandToLearnerLevel,
  type PathExercise,
  type PathLessonNode,
} from '../modules/curriculum/pathCurriculum';
import { useAuthStore } from '../modules/auth/authStore';
import { aiFetch } from '../modules/auth/aiFetch';
import { getApiUrl } from '../config/api';
import { useTranslation } from '../modules/i18n/languageStore';
import {
  PERSONA_VOICE_CONFIG,
  personaVoicePlayer,
} from '../modules/audio/personaVoicePlayer';
import { RiggedCharacter } from './RiggedCharacter';
import { CompactPersonaToggle } from './CompactPersonaToggle';

export interface LessonOralEvaluationResult {
  overallScore: number;
  cefrAssessment: string;
  ratings: {
    clarity: number;
    relevance: number;
    naturalPhrasing: number;
  };
  summary: string;
  strengths: string[];
  naturalUpgrades: Array<{
    kind?: 'error' | 'style';
    original: string;
    improved: string;
    explanation: string;
  }>;
  targetVocabUsed: string[];
  targetVocabMissed: string[];
  nextStepTip: string;
  generatedBy: 'gemini' | 'deterministic-fallback';
}

interface InlineLessonOralCoachProps {
  lesson: PathLessonNode;
  exercise: PathExercise;
  evaluation: LessonOralEvaluationResult | null;
  onEvaluated: (result: LessonOralEvaluationResult) => void;
  onRetry: () => void;
  onContinue?: () => void;
}

export const InlineLessonOralCoach: React.FC<InlineLessonOralCoachProps> = ({
  lesson,
  exercise,
  evaluation,
  onEvaluated,
  onRetry,
  onContinue,
}) => {
  const { isEs, lang } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const persona = useTeachingStore((s) => s.persona);
  const applyLessonVoiceContext = useTeachingStore((s) => s.applyLessonVoiceContext);

  const status = useConversationStore((s) => s.status);
  const messages = useConversationStore((s) => s.messages);
  const micLevel = useConversationStore((s) => s.micLevel);
  const isTutorSpeaking = useConversationStore((s) => s.isTutorSpeaking);
  const isUserSpeaking = useConversationStore((s) => s.isUserSpeaking);
  const isMuted = useConversationStore((s) => s.isMuted);
  const liveError = useConversationStore((s) => s.errorMessage);
  const startSession = useConversationStore((s) => s.startSession);
  const stopSession = useConversationStore((s) => s.stopSession);
  const toggleMute = useConversationStore((s) => s.toggleMute);
  const clearMessages = useConversationStore((s) => s.clearMessages);
  const clearError = useConversationStore((s) => s.clearError);

  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [manualText, setManualText] = useState('');
  const [showTextFallback, setShowTextFallback] = useState(false);

  const startedHereRef = useRef(false);
  const activeVoiceName = PERSONA_VOICE_CONFIG[persona]?.shortName || 'Ivan';
  const targetPhrases = useMemo(
    () =>
      (exercise.speakingTargetPhrases && exercise.speakingTargetPhrases.length > 0
        ? exercise.speakingTargetPhrases
        : lesson.targetVocabulary
      ).slice(0, 5),
    [exercise.speakingTargetPhrases, lesson.targetVocabulary]
  );

  // Stop any inline Gemini Live session owned by this widget if unmounted
  useEffect(() => {
    return () => {
      if (startedHereRef.current) {
        const curStatus = useConversationStore.getState().status;
        if (
          curStatus === 'connected' ||
          curStatus === 'connecting' ||
          curStatus === 'requesting_token'
        ) {
          useConversationStore.getState().stopSession({ skipGlobalReport: true });
        }
        startedHereRef.current = false;
      }
    };
  }, []);

  const dialogTurns = useMemo(
    () =>
      messages
        .map((m) => ({
          ...m,
          cleanText: cleanTranscript(m.content || '').trim(),
        }))
        .filter(
          (m) =>
            (m.role === 'user' || m.role === 'assistant') &&
            m.cleanText.length > 0 &&
            !m.cleanText.startsWith('[')
        ),
    [messages]
  );

  const capturedUserSpeech = useMemo(
    () =>
      dialogTurns
        .filter((m) => m.role === 'user')
        .map((m) => m.cleanText)
        .join(' ')
        .trim(),
    [dialogTurns]
  );

  const normalizedCaptured = useMemo(
    () => `${capturedUserSpeech} ${manualText}`.toLowerCase(),
    [capturedUserSpeech, manualText]
  );

  const isLiveActive =
    status === 'requesting_token' || status === 'connecting' || status === 'connected';
  const isConnecting = status === 'requesting_token' || status === 'connecting';

  const evaluateSpokenAttempt = async (transcriptToGrade: string) => {
    const clean = transcriptToGrade.trim();
    const wordCount = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
    if (wordCount < 2) {
      setShowTextFallback(true);
      setEvalError(
        isEs
          ? 'No detectamos audio suficiente todavía. Habla con el micrófono o escribe brevemente tu respuesta abajo para evaluarla.'
          : 'Not enough spoken audio was captured yet. Try speaking into your mic or enter your response below to evaluate.'
      );
      return;
    }

    setIsEvaluating(true);
    setEvalError(null);

    try {
      const res = await aiFetch(getApiUrl('/api/curriculum/evaluate-oral'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: clean,
          lessonTitle: isEs ? lesson.titleEs : lesson.titleEn,
          prompt: isEs ? exercise.promptEs : exercise.promptEn,
          cefrLevel: lesson.cefrBand,
          targetVocabulary: targetPhrases,
          targetGrammar: lesson.targetGrammar,
          modelAnswer: exercise.audioText,
          learningGoal: user?.learningGoals?.primaryGoal,
          lang,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.evaluation) {
        const msg =
          (isEs ? json.errorEs : json.errorEn) ||
          json.error ||
          (isEs
            ? 'No pudimos evaluar tu respuesta en este momento.'
            : 'Unable to evaluate your attempt right now.');
        throw new Error(msg);
      }

      onEvaluated(json.evaluation as LessonOralEvaluationResult);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleStartLiveVoice = async () => {
    setEvalError(null);
    clearError();
    personaVoicePlayer.stop();
    clearMessages();
    startedHereRef.current = true;

    applyLessonVoiceContext({
      scenarioId: exercise.voiceScenarioPreset || lesson.voiceScenarioPreset,
      title: isEs ? lesson.titleEs : lesson.titleEn,
      description: isEs ? exercise.promptEs : exercise.promptEn,
      level: cefrBandToLearnerLevel(lesson.cefrBand),
      targetVocabulary: targetPhrases,
      grammarFocus: lesson.targetGrammar,
    });

    await startSession();
  };

  const handleStopAndEvaluate = async () => {
    const preStopTranscript = capturedUserSpeech;
    if (isLiveActive) {
      stopSession({ skipGlobalReport: true });
    }
    startedHereRef.current = false;

    const latestMessages = useConversationStore.getState().messages;
    const latestSpoken = latestMessages
      .filter((m) => m.role === 'user')
      .map((m) => cleanTranscript(m.content || '').trim())
      .filter((txt) => txt.length > 0 && !txt.startsWith('['))
      .join(' ')
      .trim();

    const finalText = latestSpoken || preStopTranscript || manualText;
    if (finalText) {
      setManualText(finalText);
    }
    await evaluateSpokenAttempt(finalText);
  };

  const handleResetForRetry = () => {
    setEvalError(null);
    clearMessages();
    setManualText('');
    onRetry();
  };

  const renderMetricBar = (label: string, score: number) => {
    const safe = Math.min(100, Math.max(0, Math.round(score)));
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-montserrat font-bold">
          <span className="text-[#A7C7E7]">{label}</span>
          <span className="text-[#E09B30] tabular-nums">{safe}%</span>
        </div>
        <div className="h-2 rounded-full bg-[#091326] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#E09B30] transition-all duration-500"
            style={{ width: `${safe}%` }}
          />
        </div>
      </div>
    );
  };

  // RENDER ORAL ASSESSMENT RESULTS CARD ONCE EVALUATED
  if (evaluation) {
    const passed = evaluation.overallScore >= 60;
    return (
      <div
        id="inline-oral-assessment-card"
        className="p-4 sm:p-5 rounded-3xl bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30] shadow-xl space-y-4 animate-in fade-in duration-200"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#A7C7E7]/20">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-[#091326] border-2 border-[#E09B30] flex flex-col items-center justify-center shrink-0">
              <span className="font-montserrat font-black text-lg text-[#E09B30] leading-none tabular-nums">
                {evaluation.overallScore}
              </span>
              <span className="text-[9px] font-mono text-[#A7C7E7] uppercase">
                {evaluation.cefrAssessment}
              </span>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-montserrat font-black uppercase tracking-wider text-[#E09B30]">
                <Award size={13} aria-hidden="true" />
                <span>
                  {isEs ? 'Evaluación Oral de la Lección' : 'Lesson Oral Assessment'}
                </span>
              </div>
              <div className="font-montserrat font-extrabold text-sm sm:text-base">
                {passed
                  ? isEs
                    ? '¡Excelente producción oral!'
                    : 'Strong Spoken Performance!'
                  : isEs
                  ? 'Buen intento, sigue afinando'
                  : 'Good attempt, keep refining'}
              </div>
            </div>
          </div>

          <button
            id="oral-assessment-retry-btn"
            type="button"
            onClick={handleResetForRetry}
            className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#091326] hover:bg-white/10 border border-[#A7C7E7]/40 text-xs font-montserrat font-bold text-[#FAFAFA] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>{isEs ? 'Reintentar' : 'Retry'}</span>
          </button>
        </div>

        <p className="font-inter text-xs sm:text-sm text-[#FAFAFA]/90 leading-relaxed">
          {evaluation.summary}
        </p>

        {/* Sub-metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-2xl bg-[#091326]/65 border border-[#A7C7E7]/15">
          {renderMetricBar(isEs ? 'Claridad' : 'Clarity', evaluation.ratings.clarity)}
          {renderMetricBar(isEs ? 'Relevancia' : 'Relevance', evaluation.ratings.relevance)}
          {renderMetricBar(isEs ? 'Naturalidad' : 'Natural Phrasing', evaluation.ratings.naturalPhrasing)}
        </div>

        {/* Target Phrases Coverage */}
        {(evaluation.targetVocabUsed.length > 0 || evaluation.targetVocabMissed.length > 0) && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7]">
              {isEs ? 'Frases clave de la lección' : 'Target Lesson Phrases'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {evaluation.targetVocabUsed.map((phrase) => (
                <span
                  key={`used-${phrase}`}
                  className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-montserrat font-bold inline-flex items-center gap-1"
                >
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>{phrase}</span>
                </span>
              ))}
              {evaluation.targetVocabMissed.map((phrase) => (
                <button
                  key={`missed-${phrase}`}
                  type="button"
                  onClick={() => personaVoicePlayer.speak(phrase, persona)}
                  className="px-2.5 py-1 rounded-full bg-[#091326] border border-[#E09B30]/45 text-[#E09B30] text-xs font-montserrat font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#E09B30] hover:text-[#091326]"
                >
                  <Volume2 size={11} aria-hidden="true" />
                  <span>{phrase}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Strengths */}
        {evaluation.strengths.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-emerald-300">
              {isEs ? 'Fortalezas' : 'Strengths'}
            </div>
            <ul className="space-y-1 text-xs font-inter text-[#FAFAFA]/90">
              {evaluation.strengths.map((s, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <Sparkles size={12} className="text-[#E09B30] shrink-0 mt-1" aria-hidden="true" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Natural Phrasing Upgrades */}
        {evaluation.naturalUpgrades.length > 0 && (
          <div className="space-y-2">
            <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#E09B30]">
              {isEs ? 'Opciones más naturales' : 'Natural Phrasing Upgrades'}
            </div>
            <div className="space-y-2">
              {evaluation.naturalUpgrades.map((up, idx) => {
                const isStyleOption = up.kind === 'style';
                return (
                <div
                  key={idx}
                  className="p-3 rounded-2xl bg-[#091326]/80 border border-[#A7C7E7]/20 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[9px] font-montserrat font-extrabold uppercase tracking-wider text-[#A7C7E7]">
                        {isStyleOption
                          ? isEs
                            ? 'Tu frase (correcta) • Opción más natural:'
                            : 'Your phrase (clear) • Natural option:'
                          : isEs
                          ? 'Corrección:'
                          : 'Correction:'}
                      </div>
                      <div className={`text-[11px] font-inter text-[#A7C7E7] ${isStyleOption ? '' : 'line-through'}`}>
                        {up.original}
                      </div>
                      <div className="text-xs sm:text-sm font-montserrat font-bold text-[#E09B30]">
                        {up.improved}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => personaVoicePlayer.speak(up.improved, persona)}
                      aria-label={isEs ? 'Escuchar mejora natural' : 'Listen to natural upgrade'}
                      className="min-w-[34px] min-h-[34px] rounded-full bg-[#1A3153] border border-[#E09B30]/50 text-[#E09B30] hover:bg-[#E09B30] hover:text-[#091326] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Volume2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                  {up.explanation && (
                    <p className="text-[11px] font-inter text-[#A7C7E7] leading-snug">
                      {up.explanation}
                    </p>
                  )}
                </div>
                );
              })}
            </div>
          </div>
        )}

        {onContinue && (
          <button
            id="oral-assessment-continue-btn"
            type="button"
            onClick={onContinue}
            className="w-full min-h-[46px] px-5 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <span>{isEs ? 'Continuar con la Lección' : 'Continue Lesson'}</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  // EMBEDDED INTERACTIVE GEMINI LIVE VOICE SIMULATOR STAGE
  return (
    <div
      id="inline-lesson-oral-coach"
      className="p-4 sm:p-5 rounded-3xl bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30]/60 shadow-lg space-y-4"
    >
      {/* Top Row: Live Mascot Tutor + Persona Switch + Model Audio */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#A7C7E7]/20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-[#091326] border border-[#E09B30]/50 p-0.5 shrink-0">
            <RiggedCharacter
              persona={persona}
              state={isTutorSpeaking ? 'speaking' : isLiveActive ? 'listening' : 'idle'}
              audioLevel={micLevel / 100}
              className="w-full h-full"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-montserrat font-extrabold text-[#E09B30] uppercase tracking-wider">
                {isEs ? `Simulador Oral en Vivo • ${activeVoiceName}` : `Live Oral Simulator • ${activeVoiceName}`}
              </span>
              {isLiveActive && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-mono font-bold inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{isConnecting ? (isEs ? 'Conectando' : 'Connecting') : (isEs ? 'En Vivo' : 'Live')}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] font-inter text-[#A7C7E7]">
              {isEs
                ? 'Presiona el micrófono para practicar con tu tutor y recibir evaluación inmediata.'
                : 'Start your mic to speak with your tutor and get instant lesson feedback.'}
            </p>
          </div>
        </div>

        <CompactPersonaToggle compact darkSurface />
      </div>

      {/* Target Phrases Highlight Chips */}
      {targetPhrases.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7]">
            {isEs ? 'Usa estas expresiones (toca para escuchar):' : 'Try using these phrases (tap to hear):'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {targetPhrases.map((phrase) => {
              const hit = normalizedCaptured.includes(phrase.toLowerCase().trim());
              return (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => personaVoicePlayer.speak(phrase, persona)}
                  className={`px-3 py-1 rounded-full border text-xs font-montserrat font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    hit
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-[#091326] border-[#E09B30]/50 text-[#E09B30] hover:bg-[#E09B30] hover:text-[#091326]'
                  }`}
                >
                  {hit ? (
                    <CheckCircle2 size={12} aria-hidden="true" />
                  ) : (
                    <Volume2 size={12} aria-hidden="true" />
                  )}
                  <span>{phrase}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Live Mic Bar + Live Conversation Bubbles */}
      {(isLiveActive || dialogTurns.length > 0) && (
        <div className="p-3 rounded-2xl bg-[#091326]/75 border border-[#A7C7E7]/20 space-y-2.5">
          {isLiveActive && (
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-mono text-[#A7C7E7] shrink-0">
                {isMuted
                  ? isEs
                    ? 'Silenciado'
                    : 'Muted'
                  : isUserSpeaking
                  ? isEs
                    ? 'Escuchando...'
                    : 'Listening...'
                  : isTutorSpeaking
                  ? `${activeVoiceName}...`
                  : isEs
                  ? 'Tu turno'
                  : 'Your turn'}
              </span>
              <div className="flex-1 h-2 rounded-full bg-[#1A3153] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#E09B30] transition-all duration-100"
                  style={{ width: `${Math.min(100, Math.max(8, micLevel))}%` }}
                />
              </div>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? (isEs ? 'Activar micrófono' : 'Unmute') : (isEs ? 'Silenciar micrófono' : 'Mute')}
                className="p-1.5 rounded-lg bg-[#1A3153] border border-[#A7C7E7]/30 text-[#FAFAFA] hover:border-[#E09B30] cursor-pointer"
              >
                {isMuted ? <MicOff size={14} /> : <Mic size={14} className="text-[#E09B30]" />}
              </button>
            </div>
          )}

          {dialogTurns.length > 0 && (
            <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
              {dialogTurns.slice(-4).map((turn) => (
                <div
                  key={turn.id}
                  className={`px-3 py-1.5 rounded-xl text-xs font-inter ${
                    turn.role === 'user'
                      ? 'bg-[#E09B30]/20 border border-[#E09B30]/40 text-[#FAFAFA] ml-4'
                      : 'bg-[#1A3153] border border-[#A7C7E7]/20 text-[#A7C7E7] mr-4'
                  }`}
                >
                  <span className="font-montserrat font-bold text-[10px] uppercase tracking-wider mr-1.5 text-[#E09B30]">
                    {turn.role === 'user' ? (isEs ? 'Tú:' : 'You:') : `${activeVoiceName}:`}
                  </span>
                  <span>{turn.cleanText}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Errors */}
      {(liveError || evalError) && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-500/15 border border-red-400/50 text-red-100 text-xs font-inter flex items-start gap-2"
        >
          <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-300" aria-hidden="true" />
          <span>{evalError || liveError}</span>
        </div>
      )}

      {/* Primary Interactive Voice Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        {!isLiveActive ? (
          <button
            id="inline-oral-start-mic-btn"
            type="button"
            disabled={isEvaluating}
            onClick={() => void handleStartLiveVoice()}
            className="flex-1 min-h-[46px] px-5 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] disabled:opacity-50 text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <Mic size={15} aria-hidden="true" />
            <span>
              {isEs ? `Hablar en Vivo con ${activeVoiceName}` : `Speak Live with ${activeVoiceName}`}
            </span>
          </button>
        ) : (
          <button
            id="inline-oral-stop-evaluate-btn"
            type="button"
            disabled={isEvaluating}
            onClick={() => void handleStopAndEvaluate()}
            className="flex-1 min-h-[46px] px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            {isEvaluating ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <Square size={14} fill="currentColor" aria-hidden="true" />
            )}
            <span>
              {isEvaluating
                ? isEs
                  ? 'Evaluando...'
                  : 'Evaluating...'
                : isEs
                ? 'Terminar y Evaluar'
                : 'Finish & Evaluate'}
            </span>
          </button>
        )}

        {!isLiveActive && capturedUserSpeech && (
          <button
            id="inline-oral-evaluate-captured-btn"
            type="button"
            disabled={isEvaluating}
            onClick={() => void evaluateSpokenAttempt(capturedUserSpeech)}
            className="min-h-[46px] px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isEvaluating ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles size={14} aria-hidden="true" />
            )}
            <span>{isEs ? 'Evaluar mi Audio' : 'Evaluate My Speech'}</span>
          </button>
        )}

        <button
          id="inline-oral-toggle-fallback-btn"
          type="button"
          onClick={() => setShowTextFallback((v) => !v)}
          className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#091326]/70 hover:bg-[#091326] border border-[#A7C7E7]/35 text-[11px] font-montserrat font-bold text-[#A7C7E7] cursor-pointer"
        >
          {showTextFallback
            ? isEs
              ? 'Ocultar texto'
              : 'Hide text'
            : isEs
            ? 'Escribir / Editar'
            : 'Type / Edit'}
        </button>
      </div>

      {/* Accessible Text Fallback for Denied Mic / Quiet Environments */}
      {showTextFallback && (
        <div className="p-3.5 rounded-2xl bg-[#091326]/80 border border-[#A7C7E7]/25 space-y-2.5 animate-in fade-in duration-150">
          <label
            htmlFor="inline-oral-manual-input"
            className="block text-[11px] font-montserrat font-bold text-[#A7C7E7]"
          >
            {isEs
              ? 'Escribe o ajusta tu respuesta en inglés para evaluarla contra esta lección:'
              : 'Enter or refine your English spoken response to evaluate it against this lesson:'}
          </label>
          <textarea
            id="inline-oral-manual-input"
            rows={2}
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder={
              isEs
                ? 'Ej. Good morning, I would like to clarify the timeline for our next milestone.'
                : 'e.g. Good morning, I would like to clarify the timeline for our next milestone.'
            }
            className="w-full px-3 py-2 rounded-xl bg-[#1A3153] border border-[#A7C7E7]/35 text-xs sm:text-sm text-[#FAFAFA] placeholder:text-[#A7C7E7]/50 focus:outline-none focus:border-[#E09B30]"
          />
          <button
            id="inline-oral-submit-manual-btn"
            type="button"
            disabled={isEvaluating || manualText.trim().length < 4}
            onClick={() => void evaluateSpokenAttempt(manualText)}
            className="min-h-[40px] px-4 py-2 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] disabled:opacity-45 text-[#091326] font-montserrat font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
          >
            {isEvaluating ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Send size={13} aria-hidden="true" />
            )}
            <span>{isEs ? 'Evaluar mi Respuesta Oral' : 'Evaluate Spoken Attempt'}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default InlineLessonOralCoach;
