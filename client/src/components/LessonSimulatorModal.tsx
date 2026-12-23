import { localDay, record } from '../modules/curriculum/practiceLedger';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Flame,
  Loader2,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { usePathStore } from '../modules/curriculum/pathStore';
import { type PathExercise } from '../modules/curriculum/pathCurriculum';
import { useTranslation } from '../modules/i18n/languageStore';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import { useConversationStore } from '../modules/conversation/conversationStore';
import { useScrollLock } from '../hooks/useScrollLock';
import {
  PERSONA_VOICE_CONFIG,
  personaVoicePlayer,
  type PersonaVoiceState,
} from '../modules/audio/personaVoicePlayer';
import { CompactPersonaToggle } from './CompactPersonaToggle';
import { RiggedCharacter } from './RiggedCharacter';
import {
  InlineLessonOralCoach,
  type LessonOralEvaluationResult,
} from './InlineLessonOralCoach';

interface SelectedWordToken {
  idx: number;
  word: string;
}

export const LessonSimulatorModal: React.FC = () => {
  const { isEs } = useTranslation();
  const persona = useTeachingStore((s) => s.persona);

  const activeLesson = usePathStore((s) => s.activeSimulatorLesson);
  const classContext = usePathStore((s) => s.simulatorClassContext);
  const closeLessonSimulator = usePathStore((s) => s.closeLessonSimulator);
  const completeLesson = usePathStore((s) => s.completeLesson);
  const previous = usePathStore(s => activeLesson ? s.reviews[activeLesson.id] : undefined);
  const completedBefore = usePathStore(s => activeLesson ? s.completedLessonIds.includes(activeLesson.id) : false);
  const streakDays = usePathStore((s) => s.streakDays);

  useScrollLock(Boolean(activeLesson));

  // Voice playback state subscribed from Ivan / Emma native player
  const [voiceState, setVoiceState] = useState<PersonaVoiceState>(() =>
    personaVoicePlayer.getState()
  );

  useEffect(() => {
    return personaVoicePlayer.subscribe(setVoiceState);
  }, []);

  // Exercise queue supports a "Review Missed Items" loop at the end
  const [queue, setQueue] = useState<PathExercise[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isReviewRound, setIsReviewRound] = useState(false);
  const [missedQueue, setMissedQueue] = useState<PathExercise[]>([]);
  const [totalAnsweredFirstPass, setTotalAnsweredFirstPass] = useState(0);
  const [correctFirstPass, setCorrectFirstPass] = useState(0);
  const [comboStreak, setComboStreak] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);
  const [awarded, setAwarded] = useState(0);
  const [isCompleted, setIsCompleted] = useState(false);

  // Per-question interaction state
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [selectedBankWords, setSelectedBankWords] = useState<SelectedWordToken[]>([]);
  const [matchedLeftItems, setMatchedLeftItems] = useState<string[]>([]);
  const [activeLeftMatch, setActiveLeftMatch] = useState<string | null>(null);
  const [matchErrorPair, setMatchErrorPair] = useState<string | null>(null);
  const [oralEvaluation, setOralEvaluation] = useState<LessonOralEvaluationResult | null>(null);
  const [latestOralScore, setLatestOralScore] = useState<number | undefined>(undefined);

  // Feedback banner state
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    message: string;
    expectedAnswer?: string;
  } | null>(null);

  // Reset simulator state whenever activeLesson changes
  useEffect(() => {
    if (!activeLesson) {
      personaVoicePlayer.stop();
      return;
    }
    setQueue(activeLesson.exercises);
    setCurrentIndex(0);
    setIsReviewRound(false);
    setMissedQueue([]);
    setTotalAnsweredFirstPass(0);
    setCorrectFirstPass(0);
    setComboStreak(0);
    setEarnedXp(0);
    setIsCompleted(false);
    setLatestOralScore(undefined);
    resetQuestionInputs();
  }, [activeLesson]);

  const stopActiveVoiceSafely = () => {
    personaVoicePlayer.stop();
    const convStatus = useConversationStore.getState().status;
    if (
      convStatus === 'connected' ||
      convStatus === 'connecting' ||
      convStatus === 'requesting_token'
    ) {
      useConversationStore.getState().stopSession({ skipGlobalReport: true });
    }
  };

  useEffect(() => {
    if (!activeLesson) return;
    const root = document.getElementById('lesson-simulator-modal');
    const opener = document.activeElement as HTMLElement | null;
    root?.querySelector('button')?.focus();
    const handleEsc = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key==='Tab' && root) {
        const controls = Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]')).filter(el=>el.getClientRects().length);
        const first = controls[0], last = controls[controls.length-1];
        if (first && (e.shiftKey ? document.activeElement===first : document.activeElement===last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
      if (e.key === 'Escape') {
        stopActiveVoiceSafely();
        closeLessonSimulator();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      if(opener?.isConnected) opener.focus({preventScroll:true});
    };
  }, [activeLesson, closeLessonSimulator]);

  const resetQuestionInputs = () => {
    setSelectedChoice(null);
    setSelectedBankWords([]);
    setMatchedLeftItems([]);
    setActiveLeftMatch(null);
    setMatchErrorPair(null);
    setOralEvaluation(null);
    setFeedback(null);
  };

  const currentExercise = queue[currentIndex] || null;

  // Deterministic ordering for right-hand side matching pairs
  const rightPairOptions = useMemo(() => {
    if (!currentExercise || currentExercise.type !== 'matching_pairs' || !currentExercise.pairs) {
      return [];
    }
    return [...currentExercise.pairs].sort((a, b) => a.right.localeCompare(b.right));
  }, [currentExercise]);

  if (!activeLesson) return null;

  const totalSteps = Math.max(1, queue.length);
  const progressPct = isCompleted
    ? 100
    : Math.round(((currentIndex + (feedback ? 1 : 0)) / totalSteps) * 100);

  const activeVoiceName = PERSONA_VOICE_CONFIG[persona]?.shortName || 'Ivan';

  const speakWithActivePersona = (text: string, slow = false) => {
    personaVoicePlayer.speak(text, persona, { slow });
  };

  const recordOutcome = (isCorrect: boolean, expectedAnswer?: string) => {
    if (!currentExercise) return;
    if (!isReviewRound) {
      setTotalAnsweredFirstPass((n) => n + 1);
      if (isCorrect) setCorrectFirstPass((n) => n + 1);
    }

    if (isCorrect) {
      setComboStreak((c) => c + 1);
      setEarnedXp((xp) => xp + 10);
      setFeedback({
        isCorrect: true,
        message: isEs ? currentExercise.explanationEs : currentExercise.explanationEn,
      });
    } else {
      setComboStreak(0);
      if (!missedQueue.some((m) => m.id === currentExercise.id)) {
        setMissedQueue((prev) => [...prev, currentExercise]);
      }
      setFeedback({
        isCorrect: false,
        message: isEs ? currentExercise.explanationEs : currentExercise.explanationEn,
        expectedAnswer,
      });
    }
  };

  const handleCheckAnswer = () => {
    if (!currentExercise || feedback) return;

    if (currentExercise.type === 'multiple_choice') {
      if (!selectedChoice) return;
      const expectedAns =
        isEs && currentExercise.correctAnswerEs
          ? currentExercise.correctAnswerEs
          : currentExercise.correctAnswer;
      const isCorrect = selectedChoice === expectedAns;
      recordOutcome(isCorrect, expectedAns);
      return;
    }

    if (currentExercise.type === 'word_bank') {
      if (selectedBankWords.length === 0) return;
      const attempt = selectedBankWords.map((w) => w.word).join(' ').trim();
      const target = (currentExercise.correctWords || []).join(' ').trim();
      const isCorrect = attempt.toLowerCase() === target.toLowerCase();
      recordOutcome(isCorrect, target);
      return;
    }

    if (currentExercise.type === 'speaking_recast') {
      if (!oralEvaluation) return;
      recordOutcome(oralEvaluation.overallScore >= 55);
    }
  };

  const handleSelectRightMatch = (rightVal: string) => {
    if (!currentExercise || currentExercise.type !== 'matching_pairs' || !currentExercise.pairs) {
      return;
    }
    if (!activeLeftMatch) return;
    const matchPair = currentExercise.pairs.find(
      (p) => p.left === activeLeftMatch && p.right === rightVal
    );
    if (matchPair) {
      const nextMatched = [...matchedLeftItems, activeLeftMatch];
      setMatchedLeftItems(nextMatched);
      setActiveLeftMatch(null);
      setMatchErrorPair(null);
      speakWithActivePersona(matchPair.left);

      if (nextMatched.length >= currentExercise.pairs.length) {
        recordOutcome(true);
      }
    } else {
      setMatchErrorPair(rightVal);
      setComboStreak(0);
      setTimeout(() => setMatchErrorPair(null), 600);
    }
  };

  const handleNextStep = () => {
    personaVoicePlayer.stop();
    if (currentIndex + 1 < queue.length) {
      setCurrentIndex((i) => i + 1);
      resetQuestionInputs();
      return;
    }

    if (missedQueue.length > 0 && !isReviewRound) {
      setQueue(missedQueue);
      setMissedQueue([]);
      setCurrentIndex(0);
      setIsReviewRound(true);
      resetQuestionInputs();
      return;
    }

    setAwarded(reward === previous ? 0 : reward.points);
    completeLesson(activeLesson, finalAccuracy, finalXp, latestOralScore);
    setIsCompleted(true);
    setFeedback(null);
  };

  const finalAccuracy =
    totalAnsweredFirstPass > 0
      ? Math.min(100, Math.round((correctFirstPass / totalAnsweredFirstPass) * 100))
      : 100;
  const finalXp = Math.max(activeLesson.xpReward, earnedXp + activeLesson.xpReward);

  const reward = record(previous, localDay(), finalAccuracy >= 80, completedBefore ? 0 : finalXp);
  const handleFinishAndContinuePath = () => {
    stopActiveVoiceSafely();
    closeLessonSimulator();
  };

  const handleOralEvaluated = (result: LessonOralEvaluationResult) => {
    setOralEvaluation(result);
    setLatestOralScore(result.overallScore);
    if (!isReviewRound) {
      setTotalAnsweredFirstPass((n) => n + 1);
      if (result.overallScore >= 55) {
        setCorrectFirstPass((n) => n + 1);
      }
    }
    if (result.overallScore >= 55) {
      setComboStreak((c) => c + 1);
      setEarnedXp((xp) => xp + 15);
    } else {
      setComboStreak(0);
    }
  };

  const canCheckCurrent =
    currentExercise?.type === 'multiple_choice'
      ? Boolean(selectedChoice)
      : currentExercise?.type === 'word_bank'
      ? selectedBankWords.length > 0
      : currentExercise?.type === 'speaking_recast'
      ? Boolean(oralEvaluation)
      : false;

  const isLoadingAudio = voiceState.status === 'loading';
  const isSpeakingAudio = voiceState.status === 'speaking';

  return (
    <div
      id="lesson-simulator-modal"
      role="dialog" data-ti-lesson=""
      aria-modal="true"
      aria-label={isEs ? activeLesson.titleEs : activeLesson.titleEn}
      className="fixed inset-0 z-[140] bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col animate-in fade-in duration-150"
    >
      {/* Top Progress Bar Header */}
      <header className="shrink-0 px-4 sm:px-8 pb-3 ti-fullscreen-header-safe bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-3">
          <button
            id="close-lesson-simulator-btn"
            type="button"
            onClick={() => {
              stopActiveVoiceSafely();
              closeLessonSimulator();
            }}
            aria-label={isEs ? 'Salir de la lección' : 'Exit lesson'}
            className="w-10 h-10 rounded-full bg-[var(--bg-sunken)] border border-[var(--border-hairline)] hover:border-[#E09B30] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X size={18} aria-hidden="true" />
          </button>

          {/* Animated Progress Bar */}
          <div className="flex-1 min-w-[110px] h-3.5 rounded-full bg-[var(--bg-sunken)] border border-[var(--border-hairline)] overflow-hidden p-0.5">
            <div
              id="lesson-simulator-progress-fill"
              className="h-full rounded-full bg-[#E09B30] transition-all duration-500 ease-out"
              style={{ width: `${Math.max(5, progressPct)}%` }}
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isCompleted && (
              <span
                id="lesson-simulator-step-counter"
                className="px-2.5 py-1 rounded-full bg-[var(--bg-sunken)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono font-bold text-xs tabular-nums"
              >
                {Math.min(currentIndex + 1, queue.length)}/{queue.length}
              </span>
            )}
            <CompactPersonaToggle compact darkSurface={false} />
            <span className="px-2.5 py-1 rounded-full bg-[#E09B30]/15 border border-[#E09B30]/50 text-[#9A6515] dark:text-[#E09B30] font-montserrat font-black text-xs inline-flex items-center gap-1 tabular-nums">
              <Flame size={13} aria-hidden="true" />
              <span>{comboStreak}</span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1A3153] text-[#FAFAFA] font-mono font-bold text-xs tabular-nums">
              +{earnedXp} XP
            </span>
          </div>
        </div>

        {(classContext?.isLiveClassMode || isReviewRound) && (
          <div className="max-w-3xl mx-auto mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            {classContext?.isLiveClassMode && (
              <span className="px-3 py-1 rounded-full bg-[#1A3153] text-[#E09B30] font-montserrat font-bold inline-flex items-center gap-1.5">
                <Sparkles size={12} aria-hidden="true" />
                <span>
                  {isEs
                    ? `Modo Clase en Vivo 1-a-1${classContext.studentName ? ` • ${classContext.studentName}` : ''}`
                    : `Live 1-on-1 Class Mode${classContext.studentName ? ` • ${classContext.studentName}` : ''}`}
                </span>
              </span>
            )}
            {isReviewRound && (
              <span className="px-3 py-1 rounded-full bg-[#E09B30]/20 text-[#9A6515] dark:text-[#E09B30] font-montserrat font-bold inline-flex items-center gap-1">
                <RotateCcw size={12} aria-hidden="true" />
                <span>{isEs ? 'Repaso de Errores' : 'Review Missed Items'}</span>
              </span>
            )}
          </div>
        )}

        {/* Graceful Non-Robotic Voice Error Toast */}
        {voiceState.status === 'error' && (
          <div
            role="status"
            className="max-w-3xl mx-auto mt-2 px-3 py-1.5 rounded-xl bg-[#E09B30]/15 border border-[#E09B30]/40 text-[#9A6515] dark:text-[#E09B30] text-xs font-inter flex items-center gap-2"
          >
            <AlertCircle size={14} className="shrink-0" />
            <span>{isEs ? voiceState.errorMessageEs : voiceState.errorMessageEn}</span>
          </div>
        )}
      </header>

      {/* Main Interactive Exercise Stage */}
      <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-6 sm:py-10 pb-[calc(2rem+var(--ti-safe-bottom))]">
        <div className="max-w-2xl mx-auto">
          {isCompleted ? (
            <div
              id="lesson-complete-screen" role="status"
              className="p-6 sm:p-8 rounded-3xl bg-[var(--bg-surface)] border-2 border-[#E09B30] shadow-2xl text-center space-y-6 animate-in fade-in duration-200"
            >
              <div className="flex items-center justify-center">
                <div className="w-24 h-24 rounded-3xl bg-[#1A3153] border-2 border-[#E09B30] p-1 overflow-hidden shadow-lg">
                  <RiggedCharacter persona={persona} state="happy" className="w-full h-full" />
                </div>
              </div>

              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-black text-xs uppercase tracking-[0.15em]">
                  <Award size={14} aria-hidden="true" />
                  <span>{isEs ? '¡Lección Completada!' : 'Lesson Complete!'}</span>
                </span>
                <h2 className="font-montserrat font-black text-2xl sm:text-3xl text-[var(--text-primary)] tracking-tight">
                  {isEs ? activeLesson.titleEs : activeLesson.titleEn}
                </h2>
                <p className="font-inter text-sm text-[var(--text-secondary)]">
                  {isEs
                    ? 'Buen trabajo. Tu progreso en el Mapa Interactivo ya quedó guardado.'
                    : 'Nice work! Your progress on the Interactive Map is saved.'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-[#1A3153] text-[#FAFAFA] border border-[#E09B30]/40">
                  <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7]">
                    {isEs ? 'XP Ganados' : 'XP Earned'}
                  </div>
                  <div className="font-montserrat font-black text-2xl text-[#E09B30] tabular-nums mt-1">
                    +{awarded}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)]">
                  <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    {isEs ? 'Precisión' : 'Accuracy'}
                  </div>
                  <div className="font-montserrat font-black text-2xl text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                    {finalAccuracy}%
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)]">
                  <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    {isEs ? 'Racha' : 'Streak'}
                  </div>
                  <div className="font-montserrat font-black text-2xl text-[#9A6515] dark:text-[#E09B30] tabular-nums mt-1">
                    {streakDays}d
                  </div>
                </div>
              </div>
              <p className="ti-review-date">{isEs?'Próximo repaso':'Next review'} · {reward.due}</p>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  id="continue-path-complete-btn"
                  type="button"
                  onClick={handleFinishAndContinuePath}
                  className="flex-1 min-h-[50px] px-6 py-3.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                >
                  <span>{isEs ? 'Volver al Mapa Interactivo' : 'Continue Interactive Map'}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : currentExercise ? (
            <div className="space-y-6">
              {/* Exercise Header + Ivan / Emma Audio Controls */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#1A3153] text-[#E09B30] text-[10px] font-montserrat font-black uppercase tracking-[0.15em]">
                    CEFR {activeLesson.cefrBand} •{' '}
                    {currentExercise.type === 'multiple_choice'
                      ? isEs
                        ? 'Selección Múltiple'
                        : 'Multiple Choice'
                      : currentExercise.type === 'word_bank'
                      ? isEs
                        ? 'Constructor de Oración'
                        : 'Sentence Builder'
                      : currentExercise.type === 'matching_pairs'
                      ? isEs
                        ? 'Conectar Pares'
                        : 'Matching Pairs'
                      : isEs
                      ? 'Práctica Oral'
                      : 'Guided Speaking'}
                  </span>
                  <span className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
                    {currentIndex + 1} / {queue.length}
                  </span>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-[#1A3153] border border-[#E09B30]/50 p-0.5 shrink-0 hidden sm:block">
                    <RiggedCharacter
                      persona={persona}
                      state={
                        isSpeakingAudio
                          ? 'speaking'
                          : feedback
                          ? feedback.isCorrect
                            ? 'happy'
                            : 'thinking'
                          : 'idle'
                      }
                      className="w-full h-full"
                    />
                  </div>
                  <div className="flex-1 space-y-2">
                    <h2 className="font-montserrat font-extrabold text-lg sm:text-xl text-[var(--text-primary)] leading-snug">
                      {isEs ? currentExercise.promptEs : currentExercise.promptEn}
                    </h2>
                    {currentExercise.audioText && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          id="lesson-listen-normal-btn"
                          type="button"
                          onClick={() => speakWithActivePersona(currentExercise.audioText!, false)}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#1A3153] border border-[#E09B30]/50 hover:bg-[#1E3A5F] text-xs font-montserrat font-bold text-[#E09B30] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {isLoadingAudio && voiceState.activeText === currentExercise.audioText ? (
                            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <Volume2
                              size={14}
                              className={
                                isSpeakingAudio && voiceState.activeText === currentExercise.audioText
                                  ? 'animate-pulse'
                                  : ''
                              }
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {isEs
                              ? `Escuchar con ${activeVoiceName}`
                              : `Listen with ${activeVoiceName}`}
                          </span>
                        </button>

                        <button
                          id="lesson-listen-slow-btn"
                          type="button"
                          onClick={() => speakWithActivePersona(currentExercise.audioText!, true)}
                          className="min-h-[36px] px-3 py-1.5 rounded-full bg-[var(--bg-sunken)] border border-[var(--border-hairline)] hover:border-[#E09B30] text-xs font-montserrat font-bold text-[var(--text-secondary)] hover:text-[#9A6515] dark:hover:text-[#E09B30] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{isEs ? 'Más lento' : 'Slower'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Unit Situation, Oral Goal & Brief Dialogue Context Card */}
              {(activeLesson.situationEn || activeLesson.miniDialogue?.length) && (activeLesson.lessonNumber === 1 || activeLesson.lessonNumber === 5 || currentIndex === 0) && (
                <div
                  id="lesson-context-dialogue-card"
                  className="p-3.5 rounded-2xl bg-[var(--bg-sunken)] border border-[var(--border-hairline)] space-y-2 text-xs"
                >
                  {(isEs ? activeLesson.situationEs : activeLesson.situationEn) && (
                    <div className="font-inter text-[var(--text-primary)] leading-snug">
                      <span className="font-montserrat font-extrabold uppercase tracking-wider text-[10px] text-[#9A6515] dark:text-[#E09B30] mr-1.5">
                        {isEs ? 'Situación:' : 'Situation:'}
                      </span>
                      <span>{isEs ? activeLesson.situationEs : activeLesson.situationEn}</span>
                    </div>
                  )}
                  {(isEs ? activeLesson.oralObjectiveEs : activeLesson.oralObjectiveEn) && (
                    <div className="font-inter text-[var(--text-secondary)] leading-snug">
                      <span className="font-montserrat font-extrabold uppercase tracking-wider text-[10px] text-[#9A6515] dark:text-[#E09B30] mr-1.5">
                        {isEs ? 'Objetivo oral:' : 'Oral goal:'}
                      </span>
                      <span>{isEs ? activeLesson.oralObjectiveEs : activeLesson.oralObjectiveEn}</span>
                    </div>
                  )}
                  {activeLesson.miniDialogue && activeLesson.miniDialogue.length > 0 && (
                    <div className="pt-1.5 border-t border-[var(--border-hairline)] space-y-1.5">
                      <div className="text-[10px] font-montserrat font-bold uppercase tracking-wider text-[#9A6515] dark:text-[#E09B30]">
                        {isEs ? 'Diálogo breve en inglés' : 'Brief model dialogue'}
                      </div>
                      {activeLesson.miniDialogue.map((turn, tIdx) => (
                        <div key={tIdx} className="flex items-center justify-between gap-2">
                          <div className="font-inter text-xs text-[var(--text-primary)] min-w-0">
                            <span className="font-montserrat font-bold text-[10px] uppercase tracking-wider text-[var(--text-secondary)] mr-1.5">
                              {turn.speaker === 'tutor' ? activeVoiceName : isEs ? 'Tú' : 'You'}:
                            </span>
                            <span>{turn.textEn}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakWithActivePersona(turn.textEn, false)}
                            aria-label={`Listen line ${tIdx + 1}`}
                            className="w-8 h-8 rounded-full bg-[#1A3153] text-[#E09B30] hover:bg-[#E09B30] hover:text-[#091326] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          >
                            <Volume2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* FORMAT 1: MULTIPLE CHOICE */}
              {currentExercise.type === 'multiple_choice' && (isEs && currentExercise.optionsEs ? currentExercise.optionsEs : currentExercise.options) && (
                <div className="space-y-2.5">
                  {(isEs && currentExercise.optionsEs ? currentExercise.optionsEs : currentExercise.options)!.map((opt, idx) => {
                    const expectedAns =
                      isEs && currentExercise.correctAnswerEs
                        ? currentExercise.correctAnswerEs
                        : currentExercise.correctAnswer;
                    const isPicked = selectedChoice === opt;
                    const showCorrect = Boolean(feedback) && opt === expectedAns;
                    const showWrong = Boolean(feedback) && isPicked && opt !== expectedAns;

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => setSelectedChoice(opt)}
                        className={`w-full p-4 rounded-2xl border-2 text-left font-inter text-sm transition-all flex items-center gap-3 cursor-pointer ${
                          showCorrect
                            ? 'bg-emerald-500/15 border-emerald-500 text-emerald-800 dark:text-emerald-200 font-bold'
                            : showWrong
                            ? 'bg-red-500/15 border-red-500 text-red-700 dark:text-red-300'
                            : isPicked
                            ? 'bg-[#1A3153] text-[#FAFAFA] border-[#E09B30] shadow-md'
                            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[#E09B30]'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                            isPicked
                              ? 'bg-[#E09B30] text-[#091326]'
                              : 'bg-[var(--bg-sunken)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* FORMAT 2: WORD-BANK SENTENCE BUILDER */}
              {currentExercise.type === 'word_bank' && currentExercise.wordBank && (
                <div className="space-y-5">
                  <div
                    id="word-bank-answer-tray"
                    className="min-h-[84px] p-4 rounded-2xl bg-[var(--bg-surface)] border-2 border-dashed border-[#A7C7E7]/60 flex flex-wrap gap-2 items-start"
                  >
                    {selectedBankWords.length === 0 ? (
                      <span className="text-xs font-inter text-[var(--text-secondary)] italic my-auto">
                        {isEs
                          ? 'Toca las palabras abajo para construir la oración...'
                          : 'Tap words below to build your sentence...'}
                      </span>
                    ) : (
                      selectedBankWords.map((token) => (
                        <button
                          key={`tray-${token.idx}`}
                          type="button"
                          disabled={Boolean(feedback)}
                          onClick={() =>
                            setSelectedBankWords((prev) =>
                              prev.filter((item) => item.idx !== token.idx)
                            )
                          }
                          className="px-3.5 py-2 rounded-xl bg-[#1A3153] text-[#FAFAFA] border border-[#E09B30] font-inter font-semibold text-sm shadow-xs cursor-pointer hover:opacity-90"
                        >
                          {token.word}
                        </button>
                      ))
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 justify-center">
                    {currentExercise.wordBank.map((word, idx) => {
                      const used = selectedBankWords.some((t) => t.idx === idx);
                      return (
                        <button
                          key={`bank-${idx}-${word}`}
                          type="button"
                          disabled={used || Boolean(feedback)}
                          onClick={() =>
                            setSelectedBankWords((prev) => [...prev, { idx, word }])
                          }
                          className={`px-3.5 py-2 rounded-xl border-2 font-inter font-semibold text-sm transition-all cursor-pointer ${
                            used
                              ? 'bg-[var(--bg-sunken)] border-transparent text-transparent select-none cursor-default'
                              : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#E09B30] shadow-xs'
                          }`}
                        >
                          {word}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* FORMAT 3: MATCHING PAIRS */}
              {currentExercise.type === 'matching_pairs' && currentExercise.pairs && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    {currentExercise.pairs.map((pair) => {
                      const isMatched = matchedLeftItems.includes(pair.left);
                      const isSelected = activeLeftMatch === pair.left;
                      return (
                        <button
                          key={`left-${pair.left}`}
                          type="button"
                          disabled={isMatched}
                          onClick={() => {
                            setActiveLeftMatch(pair.left);
                            speakWithActivePersona(pair.left);
                          }}
                          className={`w-full min-h-[52px] p-3.5 rounded-2xl border-2 text-left font-montserrat font-bold text-xs sm:text-sm transition-all flex items-center justify-between gap-2 cursor-pointer ${
                            isMatched
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 opacity-70 cursor-default'
                              : isSelected
                              ? 'bg-[#1A3153] text-[#E09B30] border-[#E09B30] shadow-md'
                              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[#E09B30]'
                          }`}
                        >
                          <span>{pair.left}</span>
                          <Volume2 size={13} className="opacity-70 shrink-0" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2">
                    {rightPairOptions.map((pair) => {
                      const isMatched = matchedLeftItems.includes(pair.left);
                      const isWrong = matchErrorPair === pair.right;
                      return (
                        <button
                          key={`right-${pair.right}`}
                          type="button"
                          disabled={isMatched || !activeLeftMatch}
                          onClick={() => handleSelectRightMatch(pair.right)}
                          className={`w-full min-h-[52px] p-3.5 rounded-2xl border-2 text-left font-inter text-xs sm:text-sm transition-all cursor-pointer ${
                            isMatched
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 opacity-70 cursor-default'
                              : isWrong
                              ? 'bg-red-500/20 border-red-500 text-red-700 dark:text-red-300'
                              : activeLeftMatch
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[#A7C7E7] hover:border-[#E09B30]'
                              : 'bg-[var(--bg-sunken)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                          }`}
                        >
                          {pair.right}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* FORMAT 4: EMBEDDED INTERACTIVE VOICE SIMULATOR & ORAL ASSESSMENT */}
              {currentExercise.type === 'speaking_recast' && (
                <InlineLessonOralCoach
                  key={currentExercise.id}
                  lesson={activeLesson}
                  exercise={currentExercise}
                  evaluation={oralEvaluation}
                  onEvaluated={handleOralEvaluated}
                  onRetry={() => setOralEvaluation(null)}
                  onContinue={handleNextStep}
                />
              )}
            </div>
          ) : null}
        </div>
      </main>

      {/* Bottom Action & Feedback Footer */}
      {!isCompleted && currentExercise && (
        <footer
          className={`shrink-0 px-4 sm:px-8 pt-4 ti-fullscreen-footer-safe border-t transition-colors ${
            feedback
              ? feedback.isCorrect
                ? 'bg-emerald-950 text-[#FAFAFA] border-emerald-500/50'
                : 'bg-[#1A3153] text-[#FAFAFA] border-red-400/60'
              : 'bg-[var(--bg-surface)] border-[var(--border-hairline)]'
          }`}
        >
          <div className="max-w-2xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {feedback ? (
              <>
                <div className="flex items-start gap-3">
                  {feedback.isCorrect ? (
                    <CheckCircle2 size={22} className="text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle size={22} className="text-[#E09B30] shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1 text-xs sm:text-sm">
                    <div className="font-montserrat font-black uppercase tracking-wider">
                      {feedback.isCorrect
                        ? isEs
                          ? '¡Excelente!'
                          : 'Great job!'
                        : isEs
                        ? 'Corrección Natural al Instante'
                        : 'Natural Correction'}
                    </div>
                    {feedback.expectedAnswer && (
                      <div className="flex flex-wrap items-center gap-2 font-inter text-[#E09B30] font-semibold">
                        <span>&ldquo;{feedback.expectedAnswer}&rdquo;</span>
                        <button
                          type="button"
                          onClick={() => speakWithActivePersona(feedback.expectedAnswer!)}
                          aria-label={`Hear correction with ${activeVoiceName}`}
                          className="p-1.5 rounded-full bg-[#091326]/70 border border-[#E09B30]/50 text-[#E09B30] hover:bg-[#E09B30] hover:text-[#091326] cursor-pointer"
                        >
                          <Volume2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                    <p className="font-inter text-xs text-[#A7C7E7]">{feedback.message}</p>
                  </div>
                </div>

                <button
                  id="lesson-simulator-continue-btn"
                  type="button"
                  onClick={handleNextStep}
                  className="min-h-[46px] px-7 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider cursor-pointer shrink-0"
                >
                  {isEs ? 'Continuar' : 'Continue'}
                </button>
              </>
            ) : (
              <>
                <div className="text-xs font-inter text-[var(--text-secondary)]">
                  {currentExercise.type === 'matching_pairs'
                    ? isEs
                      ? 'Conecta todos los pares para avanzar'
                      : 'Match all pairs to continue'
                    : currentExercise.type === 'speaking_recast'
                    ? oralEvaluation
                      ? isEs
                        ? 'Revisa tu evaluación oral o continúa al siguiente paso'
                        : 'Review your oral assessment or continue'
                      : isEs
                      ? 'Practica con tu tutor en vivo o escribe tu respuesta para evaluarla'
                      : 'Practice live with your tutor or enter your response to evaluate'
                    : isEs
                    ? 'Verifica tu respuesta para ganar +10 XP'
                    : 'Check your answer to earn +10 XP'}
                </div>

                {currentExercise.type !== 'matching_pairs' &&
                  currentExercise.type !== 'speaking_recast' && (
                    <button
                      id="lesson-simulator-check-btn"
                      type="button"
                      disabled={!canCheckCurrent}
                      onClick={handleCheckAnswer}
                      className="min-h-[46px] px-8 py-2.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] disabled:opacity-45 text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      {isEs ? 'Comprobar' : 'Check'}
                    </button>
                  )}
              </>
            )}
          </div>
        </footer>
      )}
    </div>
  );
};

export default LessonSimulatorModal;
