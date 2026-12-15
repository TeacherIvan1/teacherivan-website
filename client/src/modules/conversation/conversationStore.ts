import { create } from 'zustand';
import { ConversationState, ConversationMessage, StartSessionOptions } from './types';
import { requestEphemeralToken } from '../auth/tokenService';
import { audioManager } from '../audio/audioManager';
import { personaVoicePlayer, getPersonaVoiceName } from '../audio/personaVoicePlayer';
import { voiceSessionClient } from '../live/voiceSessionClient';
import { buildSystemInstruction, useTeachingStore } from '../teaching/teachingStore';
import { useReportStore } from '../report/reportStore';
import { debugLog } from '../debug/debugLogger';
import { latencyTracker } from '../latency/latencyTracker';
import { cleanTranscript, mergeTranscriptionChunks } from './transcriptCleaner';
import { useAiConsent } from './aiConsent';
import { useLanguageStore } from '../i18n/languageStore';
import { trackEvent } from '../../utils/analytics';

export const TURN_END_WATCHDOG_MS = 2600;

export function shouldDeferDiagnosticStop(
  state: Pick<ConversationState, 'isUserSpeaking' | 'isThinking' | 'messages'>
): boolean {
  if (state.isUserSpeaking || state.isThinking) {
    return true;
  }
  return state.messages.some(
    (m) => m.role === 'user' && m.isInterim && m.content.trim().length > 0
  );
}

function voiceError(error?: unknown, microphone = false): string {
  const isEs = useLanguageStore.getState().lang === 'es';
  if (error instanceof Error && error.name === 'VOICE_BUDGET_REACHED') {
    return isEs ? 'La práctica por voz alcanzó el límite de este mes. Puedes continuar con tu mapa de aprendizaje.'
      : 'Voice practice reached this month\'s limit. You can continue with your learning map.';
  }
  if (error instanceof Error && error.name === 'VOICE_SERVER_BUSY') {
    return isEs
      ? 'Muchos estudiantes están practicando por voz en este momento. Intenta de nuevo en unos segundos.'
      : 'Many students are practicing by voice right now. Please try again in a few seconds.';
  }
  if (error instanceof Error && error.name === 'VOICE_IDLE_TIMEOUT') {
    return isEs
      ? 'Tu sesión de voz se cerró por inactividad para liberar el micrófono.'
      : 'Your voice session closed due to inactivity to release your microphone.';
  }
  if (error instanceof Error && error.name === 'VOICE_ALREADY_ACTIVE') {
    return isEs ? 'Cierra tu otra práctica por voz y vuelve a intentarlo.' : 'Close your other voice session and try again.';
  }
  if (error instanceof Error && error.name === 'DAILY_QUOTA_REACHED' && error.message === 'Voice session unavailable') {
    return isEs ? 'Alcanzaste tu límite de intentos de hoy.' : 'You reached your daily limit of attempts.';
  }
  if (microphone) {
    if (error instanceof Error && ['NotAllowedError', 'SecurityError'].includes(error.name)) {
      return isEs
        ? 'No pudimos acceder a tu micrófono. Activa el permiso en tu navegador o dispositivo y vuelve a intentar, o responde por escrito si la opción está disponible.'
        : 'Microphone access was denied. Enable microphone permission in your browser or device settings and try again, or type your answer if available.';
    }
    return isEs
      ? 'No pudimos usar tu micrófono. Comprueba que esté conectado y no lo esté usando otra app, luego vuelve a intentar.'
      : 'We couldn\'t access your microphone. Check that it is available and not in use by another app, then try again.';
  }
  if (error instanceof Error && ['MOBILE_AI_UNAVAILABLE', 'DAILY_QUOTA_REACHED'].includes(error.name)) {
    return error.message;
  }
  return isEs
    ? 'Se perdió la conexión con el tutor. Tu reporte guardado sigue disponible; revisa tu internet e inténtalo de nuevo.'
    : 'Connection to the tutor was lost. Any completed report remains saved; check your internet connection and try again.';
}

let cleanupAudioStats: (() => void) | null = null;
let turnEndWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
let processingTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
let diagnosticFinishInterval: ReturnType<typeof setInterval> | null = null;
let diagnosticFinishTimeout: ReturnType<typeof setTimeout> | null = null;
let activeSessionPreserveReport: boolean = false;
let userInitiatedStop: boolean = true;
let isReconnectingInProgress: boolean = false;
let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
let reconnectAttempts = 0;
let screenWakeLockSentinel: any = null;
let visibilityHiddenTimer: ReturnType<typeof setTimeout> | null = null;
let cleanupVisibilityListener: (() => void) | null = null;

function getReconnectDelayMs(attempt: number): number {
  const base = Math.min(8000, 1000 * Math.pow(2, Math.max(0, attempt - 1)));
  return base + Math.floor(Math.random() * 1200);
}

function stopVisibilityGuard(): void {
  if (visibilityHiddenTimer) {
    clearTimeout(visibilityHiddenTimer);
    visibilityHiddenTimer = null;
  }
  if (cleanupVisibilityListener) {
    cleanupVisibilityListener();
    cleanupVisibilityListener = null;
  }
}

function startVisibilityGuard(get: () => ConversationState): void {
  stopVisibilityGuard();
  if (typeof document === 'undefined') return;
  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (visibilityHiddenTimer) clearTimeout(visibilityHiddenTimer);
      visibilityHiddenTimer = setTimeout(() => {
        visibilityHiddenTimer = null;
        if (!userInitiatedStop && get().status === 'connected') {
          debugLog('general', 'info', 'Closing backgrounded voice session cleanly after 30s.');
          get().stopSession({ skipGlobalReport: true });
        }
      }, 30_000);
    } else if (visibilityHiddenTimer) {
      clearTimeout(visibilityHiddenTimer);
      visibilityHiddenTimer = null;
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);
  cleanupVisibilityListener = () => document.removeEventListener('visibilitychange', handleVisibility);
}

function cancelTurnEndWatchdog(): void {
  if (turnEndWatchdogTimer) {
    clearTimeout(turnEndWatchdogTimer);
    turnEndWatchdogTimer = null;
  }
}

function cancelProcessingTimeout(): void {
  if (processingTimeoutTimer) {
    clearTimeout(processingTimeoutTimer);
    processingTimeoutTimer = null;
  }
}

function cancelDiagnosticFinishTimers(): void {
  if (diagnosticFinishInterval) {
    clearInterval(diagnosticFinishInterval);
    diagnosticFinishInterval = null;
  }
  if (diagnosticFinishTimeout) {
    clearTimeout(diagnosticFinishTimeout);
    diagnosticFinishTimeout = null;
  }
}

function turnFailureMessage(code?: string): string {
  const isEs = useLanguageStore.getState().lang === 'es';
  if (code === 'TURN_TIMEOUT' || code === 'response_timeout_20s') {
    return isEs
      ? 'La respuesta tardó más de lo normal. Por favor habla o envía tu mensaje de nuevo.'
      : 'The tutor took too long to respond. Please speak or send your message again.';
  }
  return isEs
    ? 'No se pudo completar esa respuesta. Intenta hablar de nuevo.'
    : 'Could not complete that response. Please try speaking again.';
}

function startProcessingTimeout(
  get: () => ConversationState,
  set: (fn: Partial<ConversationState> | ((s: ConversationState) => Partial<ConversationState>)) => void
): void {
  cancelProcessingTimeout();
  processingTimeoutTimer = setTimeout(() => {
    processingTimeoutTimer = null;
    if (!get().isThinking || get().status !== 'connected') return;
    const elapsedMs = latencyTracker.markTurnFailed('response_timeout_20s');
    debugLog('websocket', 'warn', 'Turn processing watchdog triggered (20s without tutor audio).', { elapsedMs });
    set({
      isThinking: false,
      isUserSpeaking: false,
      lastTurnStages: latencyTracker.getLastStageMetrics(),
      errorMessage: turnFailureMessage('response_timeout_20s'),
    });
  }, 20_000);
}

function createTurnEventCallbacks(
  get: () => ConversationState,
  set: (fn: Partial<ConversationState> | ((s: ConversationState) => Partial<ConversationState>)) => void,
  options: { isReconnect: boolean }
) {
  return {
    onInputSnapshot: (text: string, final: boolean) => {
      const clean = cleanTranscript(text).trim();
      if (!clean) return;
      const last = get().messages.at(-1);
      if (last?.role === 'user' && last.isInterim) {
        set({ messages: [...get().messages.slice(0, -1), { ...last, content: clean }] });
      } else {
        get().appendInterimText('user', clean);
      }
      if (final) {
        cancelTurnEndWatchdog();
        audioManager.markNextTurnReady();
        latencyTracker.markEndOfSpeech();
        get().finalizeTurn('user');
        set({ isUserSpeaking: false, isThinking: true, errorMessage: null });
        startProcessingTimeout(get, set);
      }
    },

    onStageMetrics: (metrics: {
      turnId?: number;
      sttFinalMs?: number | null;
      llmFirstTokenMs: number | null;
      ttsFirstByteMs: number | null;
      firstAudioSendMs: number | null;
      modelUsed?: string;
      hedged?: boolean;
    }) => {
      latencyTracker.recordStageMetrics(metrics);
      set({ lastTurnStages: latencyTracker.getLastStageMetrics() });
      debugLog('websocket', 'info', 'Voice pipeline stage timing (ms)', metrics);
    },

    onTurnError: (event: { turnId?: number; code?: string; message?: string }) => {
      cancelTurnEndWatchdog();
      cancelProcessingTimeout();
      const elapsedMs = latencyTracker.markTurnFailed(event.code || 'TURN_FAILED');
      debugLog('websocket', 'error', `Tutor turn error (${event.code || 'TURN_FAILED'}): ${event.message || 'Unknown error'}`, {
        turnId: event.turnId,
        elapsedMs,
      });
      set({
        isUserSpeaking: false,
        isThinking: false,
        lastTurnStages: latencyTracker.getLastStageMetrics(),
        errorMessage: turnFailureMessage(event.code),
      });
    },

    onBudgetWarning: () => set({
      errorMessage: useLanguageStore.getState().lang === 'es'
        ? 'La práctica por voz está cerca de su límite mensual.'
        : 'Voice practice is approaching its monthly limit.',
    }),

    onInputTranscription: (text: string) => {
      get().appendInterimText('user', text);
    },

    onOutputTranscription: (text: string) => {
      cancelTurnEndWatchdog();
      cancelProcessingTimeout();
      set({ isUserSpeaking: false, isThinking: false, errorMessage: null });
      get().finalizeTurn('user');
      get().appendInterimText('assistant', text);
    },

    onAudioChunk: (pcmBase64: string, turnId?: number) => {
      cancelTurnEndWatchdog();
      cancelProcessingTimeout();
      latencyTracker.markFirstChunkReceived();
      set({ isUserSpeaking: false, isThinking: false, errorMessage: null });
      get().finalizeTurn('user');
      audioManager.playChunk(pcmBase64, turnId).catch((err) => {
        console.warn('[Audio Playback Warning]:', err);
      });
    },

    onInterrupted: (turnId?: number) => {
      cancelTurnEndWatchdog();
      cancelProcessingTimeout();
      audioManager.interrupt();
      latencyTracker.cancelCurrentTurn();
      set({ isThinking: false });
      if (!voiceSessionClient.isBridge || get().isTutorSpeaking || get().isThinking) {
        get().handleInterruption(turnId);
      }
    },

    onTurnComplete: () => {
      cancelProcessingTimeout();
      audioManager.markPlaybackTurnComplete();
      audioManager.markNextTurnReady();
      set({ isThinking: false, isUserSpeaking: false });
      get().finalizeTurn();
    },

    onError: (err: Error | string) => {
      cancelProcessingTimeout();
      set({ isThinking: false });
      trackEvent('voice_connection_dropped', { stage: 'socket_error' });
      if (err instanceof Error && (err.name === 'VOICE_BUDGET_REACHED' || err.name === 'VOICE_SERVER_BUSY' || err.name === 'VOICE_IDLE_TIMEOUT')) {
        get().stopSession({ skipGlobalReport: activeSessionPreserveReport });
        set({ status: 'error', errorMessage: voiceError(err) });
        return;
      }
      const msg = typeof err === 'string' ? err : err.message;
      console.error(options.isReconnect ? '[Gemini Live Reconnected Socket Error]:' : '[Gemini Live Error]:', msg);
      if (options.isReconnect) {
        if (!userInitiatedStop) {
          setTimeout(() => {
            isReconnectingInProgress = false;
            attemptAutoReconnect(get, set);
          }, getReconnectDelayMs(Math.max(1, reconnectAttempts)));
        }
        return;
      }
      if (!userInitiatedStop) {
        attemptAutoReconnect(get, set);
      } else {
        set({
          status: 'error',
          errorMessage: voiceError(),
        });
      }
    },

    onClose: (code: number, reason: string) => {
      cancelProcessingTimeout();
      set({ isThinking: false });
      console.log(
        options.isReconnect
          ? `[Gemini Live Reconnected Socket Closed]: code ${code}, reason: ${reason}`
          : `[Gemini Live Closed]: code ${code}, reason: ${reason}`
      );
      if (code === 4008 || code === 4009) {
        const err = new Error(reason || 'VOICE_CLOSED');
        err.name = code === 4008 ? 'VOICE_BUDGET_REACHED' : 'VOICE_IDLE_TIMEOUT';
        get().stopSession({ skipGlobalReport: activeSessionPreserveReport });
        set({ status: code === 4008 ? 'error' : 'stopped', errorMessage: voiceError(err) });
        return;
      }
      if (!userInitiatedStop && code !== 1000) {
        trackEvent('voice_connection_dropped', { code });
      }
      if (options.isReconnect) {
        if (!userInitiatedStop) {
          setTimeout(() => {
            isReconnectingInProgress = false;
            attemptAutoReconnect(get, set);
          }, getReconnectDelayMs(Math.max(1, reconnectAttempts)));
        }
        return;
      }
      if (!userInitiatedStop) {
        attemptAutoReconnect(get, set);
      } else {
        const currentStatus = get().status;
        if (currentStatus === 'connected' || currentStatus === 'connecting') {
          get().stopSession();
        }
      }
    },
  };
}

function resetTurnEndWatchdog(onTimeout: () => void): void {
  cancelTurnEndWatchdog();
  turnEndWatchdogTimer = setTimeout(() => {
    turnEndWatchdogTimer = null;
    onTimeout();
  }, TURN_END_WATCHDOG_MS);
}

async function requestScreenWakeLock(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && (navigator as any).wakeLock?.request) {
      screenWakeLockSentinel = await (navigator as any).wakeLock.request('screen');
      screenWakeLockSentinel?.addEventListener?.('release', () => {
        screenWakeLockSentinel = null;
      });
    }
  } catch {
    // WakeLock is non-essential; fails silently on unsupported browsers/environments
  }
}

function releaseScreenWakeLock(): void {
  try {
    if (screenWakeLockSentinel) {
      screenWakeLockSentinel.release().catch(() => {});
      screenWakeLockSentinel = null;
    }
  } catch {}
}

function startKeepAliveLoop(): void {
  stopKeepAliveLoop();
  requestScreenWakeLock().catch(() => {});
  // Periodically check if audioContext is suspended and resume it every 3s
  keepAliveTimer = setInterval(async () => {
    try {
      await audioManager.ensureAudioContextsActive();
      if (!screenWakeLockSentinel) {
        await requestScreenWakeLock();
      }
    } catch {}
  }, 3000);
}

function stopKeepAliveLoop(): void {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
  releaseScreenWakeLock();
}

/**
 * Re-establishes the WebSocket connection seamlessly without ending the session or popping the report.
 * Injects existing conversation transcript into systemInstruction.
 */
async function attemptAutoReconnect(
  get: () => ConversationState,
  set: (fn: Partial<ConversationState> | ((s: ConversationState) => Partial<ConversationState>)) => void
): Promise<void> {
  if (isReconnectingInProgress || userInitiatedStop) return;
  if (++reconnectAttempts > 3) {
    get().stopSession();
    set({ status: 'error', errorMessage: voiceError() });
    return;
  }
  isReconnectingInProgress = true;

  set({ isReconnecting: true });
  debugLog('websocket', 'warn', 'Unexpected WebSocket drop detected! Initiating seamless auto-reconnect...');

  try {
    // 1. Cleanly disconnect dead socket without touching audio session timers
    voiceSessionClient.disconnect();

    // 2. Mint fresh token
    const tokenData = await requestEphemeralToken(undefined, 'conversation', get().tokenInfo?.resume);
    if (userInitiatedStop) return;
    set({ tokenInfo: tokenData });

    // 3. Build system instruction with conversation history injected
    const teachingSettings = useTeachingStore.getState().getSettings();
    const baseInstruction = buildSystemInstruction(teachingSettings);
    const messages = get().messages;
    const tutorName = teachingSettings.persona === 'emma' ? 'Emma' : 'Teacher Ivan';

    const conversationTurns = messages
      .map((m) => ({
        role: m.role,
        content: cleanTranscript(m.content || '').trim(),
      }))
      .filter(
        (m) =>
          (m.role === 'user' || m.role === 'assistant') &&
          m.content.length > 0 &&
          !m.content.startsWith('[')
      )
      .map((m) => `${m.role === 'user' ? 'Student' : tutorName}: ${m.content}`);

    const contextInstruction =
      conversationTurns.length > 0
        ? `${baseInstruction}\n\nCONVERSATION SO FAR:\n${conversationTurns.join('\n')}\n\nPlease resume naturally from where the conversation left off.`
        : baseInstruction;

    const activePersona = teachingSettings.persona || 'teacher-ivan';
    const voiceName = getPersonaVoiceName(activePersona);

    const reconnectCallbacks = createTurnEventCallbacks(get, set, { isReconnect: true });
    // 4. Re-connect WebSocket
    await voiceSessionClient.connect(
      tokenData.token,
      tokenData.model,
      contextInstruction,
      {
        ...reconnectCallbacks,
        onSetupComplete: async () => {
          debugLog('websocket', 'success', 'Auto-reconnect setup complete! Resuming audio streaming.');
          set({
            status: 'connected',
            isReconnecting: false,
            isThinking: false,
            errorMessage: null,
          });
          isReconnectingInProgress = false;
          reconnectAttempts = 0;

          audioManager.setOnFirstChunkPlayed(() => {
            latencyTracker.markFirstChunkPlayed();
            const stages = latencyTracker.getLastStageMetrics();
            set({ lastTurnStages: stages });
            if (stages) {
              debugLog('websocket', 'info', 'Voice turn completed timing breakdown (ms)', stages);
            }
          });

          // Resume audio capture and send to Voice Simulator
          try {
            if (voiceSessionClient.isBridge) {
              await audioManager.startRecording(undefined, (pcmBuffer) => {
                voiceSessionClient.sendRealtimeAudioBuffer(pcmBuffer);
              });
            } else {
              await audioManager.startRecording((base64Pcm16) => {
                voiceSessionClient.sendRealtimeAudio(base64Pcm16);
              });
            }
          } catch (micErr) {
            get().stopSession({ skipGlobalReport: true });
            set({ status: 'error', errorMessage: voiceError(micErr, true) });
          }
        },
      },
      voiceName,
      activePersona
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[Auto-reconnect error]:', msg);
    if (err instanceof Error && (err.name === 'VOICE_BUDGET_REACHED' || err.name === 'VOICE_SERVER_BUSY')) {
      get().stopSession();
      set({ status: 'error', errorMessage: voiceError(err) });
      return;
    }
    isReconnectingInProgress = false;
    if (!voiceSessionClient.isBridge) {
      debugLog('general', 'info', `Turn-End Watchdog (${TURN_END_WATCHDOG_MS}ms silence) triggered automatic turn completion.`);
    }
    if (!userInitiatedStop) {
      setTimeout(() => {
        attemptAutoReconnect(get, set);
      }, getReconnectDelayMs(Math.max(1, reconnectAttempts)));
    }
  }
}

export const useConversationStore = create<ConversationState>((set, get) => {
  // Subscribe to latency metrics updates
  latencyTracker.subscribe((stats) => {
    set({ latencyStats: stats });
  });

  return {
    status: 'idle',
    tokenInfo: null,
    errorMessage: null,
    sessionStartTime: null,
    messages: [],
    micLevel: 0,
    isTutorSpeaking: false,
    isUserSpeaking: false,
    isThinking: false,
    isFinishingDiagnostic: false,
    isMuted: false,
    isReconnecting: false,
    latencyStats: latencyTracker.getStats(),
    lastTurnStages: null,

    startSession: async (model?: string, options?: StartSessionOptions) => {
      if (!useAiConsent.getState().accepted && !await useAiConsent.getState().request()) return;
      const currentStatus = get().status;
      if (currentStatus === 'requesting_token' || currentStatus === 'connecting' || currentStatus === 'connected') {
        debugLog('general', 'warn', `startSession ignored: already in ${currentStatus} state.`);
        return;
      }

      reconnectAttempts = 0;
      userInitiatedStop = false;
      isReconnectingInProgress = false;
      activeSessionPreserveReport = Boolean(options?.preserveReport);

      // Clean up any lingering connections & stale transcript buffers
      stopKeepAliveLoop();
      stopVisibilityGuard();
      cancelTurnEndWatchdog();
      cancelProcessingTimeout();
      cancelDiagnosticFinishTimers();
      personaVoicePlayer.disconnect();
      audioManager.close();
      voiceSessionClient.disconnect();
      latencyTracker.reset();
      if (!options?.preserveReport) {
        useReportStore.getState().dismissReport();
      }
      set({
        isUserSpeaking: false,
        isTutorSpeaking: false,
        isThinking: false,
        isFinishingDiagnostic: false,
        messages: options?.preserveReport
          ? []
          : get().messages.map((m) => (m.isInterim ? { ...m, isInterim: false } : m)),
      });

      // Pre-initialize and resume playback AudioContext within the synchronous user click event
      audioManager.preparePlaybackContext().catch((err) => {
        console.warn('[startSession] preparePlaybackContext warning:', err);
      });

      // 1. Transition to requesting token
      set({
        status: 'requesting_token',
        isReconnecting: false,
        errorMessage: null,
      });

      try {
        debugLog('token', 'info', 'Requesting fresh single-use ephemeral token from backend /api/token...');
        // 2. Fetch short-lived ephemeral token from backend
        const tokenData = await requestEphemeralToken(
          model,
          options?.tokenPurpose || 'conversation'
        );
        if (userInitiatedStop) return;

        debugLog('token', 'success', `Ephemeral token minted successfully! Model scope: ${tokenData.model}`, {
          expireTime: tokenData.expireTime,
          connectWindow: tokenData.newSessionExpireTime,
        });

        set({
          status: 'connecting',
          tokenInfo: tokenData,
        });

        // 3. Build personalized tutor system instruction based on level, mode, and scenario, then lock settings
        const teachingSettings = useTeachingStore.getState().getSettings();
        const systemInstruction = options?.customInstruction || buildSystemInstruction(teachingSettings);
        useTeachingStore.getState().lockSettings(systemInstruction);

        const activePersona = teachingSettings.persona || 'teacher-ivan';
        const voiceName = getPersonaVoiceName(activePersona);
        const tutorName = activePersona === 'emma' ? 'Emma' : 'Teacher Ivan';

        // 4. Initialize audio playback pipeline
        await audioManager.initialize();

        const primaryCallbacks = createTurnEventCallbacks(get, set, { isReconnect: false });
        // 5. Connect to Gemini Live API WebSocket using ephemeral token
        await voiceSessionClient.connect(
          tokenData.token,
          tokenData.model,
          systemInstruction,
          {
            ...primaryCallbacks,
            onSetupComplete: async () => {
              const startTimestamp = Date.now();
              const initialMessage: ConversationMessage = {
                id: `sys-${startTimestamp}`,
                role: 'system',
                content: useLanguageStore.getState().lang === 'es'
                  ? 'Iniciaste una práctica con ' + tutorName + '.'
                  : 'You started a practice session with ' + tutorName + '.',
                timestamp: new Date().toLocaleTimeString(),
              };

              set({
                status: 'connected',
                sessionStartTime: startTimestamp,
                messages: [...get().messages, initialMessage],
                errorMessage: null,
                isReconnecting: false,
                isThinking: false,
              });

              // Start audio context & wake lock keep-alive loop
              startKeepAliveLoop();
              startVisibilityGuard(get);

              // Hook first audio chunk playback into latency tracker
              audioManager.setOnFirstChunkPlayed(() => {
                latencyTracker.markFirstChunkPlayed();
                const stages = latencyTracker.getLastStageMetrics();
                set({ lastTurnStages: stages });
                if (stages) {
                  debugLog('websocket', 'info', 'Voice turn completed timing breakdown (ms)', stages);
                }
              });

              // Start capturing microphone audio via AudioWorklet and stream to Voice Simulator
              try {
                if (voiceSessionClient.isBridge) {
                  await audioManager.startRecording(undefined, (pcmBuffer) => {
                    voiceSessionClient.sendRealtimeAudioBuffer(pcmBuffer);
                  });
                } else {
                  await audioManager.startRecording((base64Pcm16) => {
                    voiceSessionClient.sendRealtimeAudio(base64Pcm16);
                  });
                }
              } catch (micErr: unknown) {
                if (micErr instanceof Error && ['NotAllowedError', 'SecurityError'].includes(micErr.name)) {
                  trackEvent('voice_mic_denied', { reason: micErr.name });
                }
                get().stopSession({ skipGlobalReport: true });
                set({ status: 'error', errorMessage: voiceError(micErr, true) });
                return;
              }

              // Sync audio manager metrics with Zustand store
              if (cleanupAudioStats) cleanupAudioStats();
              cleanupAudioStats = audioManager.onStatsUpdate((stats) => {
                set({
                  micLevel: stats.micLevel,
                  isTutorSpeaking: stats.isPlaying,
                  isMuted: stats.isMuted,
                  ...(stats.isPlaying ? { isThinking: false } : {}),
                });

                // Turn-End Watchdog: Deepgram bridge uses server-side endpointing; only run 2.6s client fallback for direct Live socket
                if (!voiceSessionClient.isBridge && !stats.isMuted && stats.micLevel > 8 && !stats.isPlaying) {
                  if (!get().isUserSpeaking) {
                    set({ isUserSpeaking: true, isThinking: false });
                  }
                  resetTurnEndWatchdog(() => {
                    debugLog('general', 'info', `Turn-End Watchdog (${TURN_END_WATCHDOG_MS}ms silence) triggered automatic turn completion.`);
                    get().forceTurnComplete();
                  });
                } else if (voiceSessionClient.isBridge && !stats.isMuted && stats.micLevel > 8 && !stats.isPlaying) {
                  if (!get().isUserSpeaking) {
                    set({ isUserSpeaking: true, isThinking: false });
                  }
                }
              });
            },
          },
          voiceName,
          activePersona
        );
      } catch (err: unknown) {
        if (userInitiatedStop) return;
        userInitiatedStop = true;
        const msg = err instanceof Error ? err.message : 'Failed to connect to Live session';
        console.error('[startSession Error]:', msg);
        audioManager.close();
        voiceSessionClient.disconnect();
        useTeachingStore.getState().unlockSettings();
        set({
          status: 'error',
          errorMessage: voiceError(err),
        });
      }
    },

    finishDiagnosticGracefully: () => {
      const current = get();
      if (current.status !== 'connected' || current.isFinishingDiagnostic) return;

      if (!shouldDeferDiagnosticStop(current) && !current.isTutorSpeaking) {
        get().stopSession();
        return;
      }

      set({ isFinishingDiagnostic: true });
      cancelDiagnosticFinishTimers();
      let settledChecks = 0;

      // Wait for the learner's in-progress answer and active turn processing to complete
      // so the diagnostic timer never truncates or drops the final answer.
      diagnosticFinishInterval = setInterval(() => {
        const s = get();
        if (s.status !== 'connected') {
          cancelDiagnosticFinishTimers();
          return;
        }
        const pendingTurn = shouldDeferDiagnosticStop(s);
        if (!pendingTurn && !s.isTutorSpeaking) {
          settledChecks++;
          if (settledChecks >= 2) {
            cancelDiagnosticFinishTimers();
            get().stopSession();
          }
        } else {
          settledChecks = 0;
        }
      }, 250);

      diagnosticFinishTimeout = setTimeout(() => {
        cancelDiagnosticFinishTimers();
        if (get().status === 'connected') {
          get().stopSession();
        }
      }, 12_000);
    },

    stopSession: (options?: { skipGlobalReport?: boolean }) => {
      userInitiatedStop = true;
      isReconnectingInProgress = false;
      const preserveReportMode = activeSessionPreserveReport;
      activeSessionPreserveReport = false;
      stopKeepAliveLoop();
      stopVisibilityGuard();
      cancelTurnEndWatchdog();
      cancelProcessingTimeout();
      cancelDiagnosticFinishTimers();
      const { sessionStartTime, messages } = get();

      if (cleanupAudioStats) {
        cleanupAudioStats();
        cleanupAudioStats = null;
      }

      // Stop audio capture & playback
      audioManager.close();
      // Disconnect Live WebSocket
      voiceSessionClient.disconnect();
      useTeachingStore.getState().unlockSettings();

      const durationSec = sessionStartTime ? Math.round((Date.now() - sessionStartTime) / 1000) : 0;
      const stopMessage: ConversationMessage = {
        id: `sys-stop-${Date.now()}`,
        role: 'system',
        content: `Session ended. Total duration: ${durationSec}s. Microphone closed & audio player cleared.`,
        timestamp: new Date().toLocaleTimeString(),
      };

      const finalizedMessages = messages.map((m) => (m.isInterim ? { ...m, isInterim: false } : m));

      set({
        status: 'stopped',
        isReconnecting: false,
        sessionStartTime: null,
        micLevel: 0,
        isTutorSpeaking: false,
        isUserSpeaking: false,
        isThinking: false,
        isFinishingDiagnostic: false,
        messages: [...finalizedMessages, stopMessage],
      });

      // Trigger end-of-session pedagogical report generation if enabled (skip during single-answer retry)
      const reportStore = useReportStore.getState();
      if (!options?.skipGlobalReport && !preserveReportMode && reportStore.reportsEnabled) {
        const turns = finalizedMessages
          .filter(
            (m) =>
              (m.role === 'user' || m.role === 'assistant') &&
              m.content &&
              m.content.trim().length > 0
          )
          .map((m) => ({
            role: m.role as 'user' | 'assistant',
            content: m.content.trim(),
          }));

        const teachingSettings = useTeachingStore.getState().getSettings();
        reportStore.generateReport({
          turns,
          level: teachingSettings.level,
          correctionMode: teachingSettings.correctionMode,
          scenario: {
            title: teachingSettings.scenario.title,
            category: teachingSettings.scenario.category,
            description: teachingSettings.scenario.description,
            targetVocabulary: teachingSettings.scenario.targetVocabulary,
            targetGrammar: teachingSettings.scenario.targetGrammar,
          },
          durationSeconds: durationSec,
          feedbackLanguage: useLanguageStore.getState().lang,
          isDiagnostic: teachingSettings.scenario.id === 'diagnostic-placement',
        });
      }
    },

    resetSession: () => {
      userInitiatedStop = true;
      isReconnectingInProgress = false;
      activeSessionPreserveReport = false;
      stopKeepAliveLoop();
      cancelTurnEndWatchdog();
      cancelProcessingTimeout();
      cancelDiagnosticFinishTimers();
      if (cleanupAudioStats) {
        cleanupAudioStats();
        cleanupAudioStats = null;
      }
      audioManager.close();
      voiceSessionClient.disconnect();
      useTeachingStore.getState().unlockSettings();
      latencyTracker.reset();
      set({
        status: 'idle',
        tokenInfo: null,
        errorMessage: null,
        sessionStartTime: null,
        messages: [],
        micLevel: 0,
        isTutorSpeaking: false,
        isUserSpeaking: false,
        isMuted: false,
        isThinking: false,
        isFinishingDiagnostic: false,
        isReconnecting: false,
        latencyStats: latencyTracker.getStats(),
        lastTurnStages: null,
      });
    },

    toggleMute: () => {
      const newMuted = audioManager.toggleMute();
      set({ isMuted: newMuted });
    },

    addMessage: (role: 'user' | 'assistant' | 'system', content: string) => {
      const msg: ConversationMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        role,
        content,
        timestamp: new Date().toLocaleTimeString(),
        isInterim: false,
      };
      set((state) => ({
        messages: [...state.messages, msg],
      }));
    },

    appendInterimText: (role: 'user' | 'assistant', textChunk: string) => {
      const sanitizedChunk = cleanTranscript(textChunk);
      if (!sanitizedChunk || !sanitizedChunk.trim()) return;

      if (role === 'user') {
        set({ isUserSpeaking: true });
        if (!voiceSessionClient.isBridge) {
          resetTurnEndWatchdog(() => {
            debugLog('general', 'info', `Turn-End Watchdog (${TURN_END_WATCHDOG_MS}ms silence) triggered automatic turn completion.`);
            get().forceTurnComplete();
          });
        }
      }

      set((state) => {
        const messages = [...state.messages];
        const lastMsg = messages[messages.length - 1];

        // If the last message matches the role and is marked interim, merge & sanitize text chunks
        if (lastMsg && lastMsg.role === role && lastMsg.isInterim) {
          const merged = mergeTranscriptionChunks(lastMsg.content, sanitizedChunk);
          lastMsg.content = cleanTranscript(merged);
          return { messages };
        }

        // If there was an interim message from another role, finalize it first
        if (lastMsg && lastMsg.isInterim) {
          lastMsg.isInterim = false;
        }

        // Create new interim message
        const newMsg: ConversationMessage = {
          id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          role,
          content: sanitizedChunk,
          timestamp: new Date().toLocaleTimeString(),
          isInterim: true,
        };

        return { messages: [...messages, newMsg] };
      });
    },

    finalizeTurn: (role?: 'user' | 'assistant') => {
      if (!role || role === 'user') {
        cancelTurnEndWatchdog();
        set({ isUserSpeaking: false });
      }

      set((state) => {
        const messages = state.messages
          .map((m) => {
            if (m.isInterim && (!role || m.role === role)) {
              const finalContent = cleanTranscript(m.content).trim();
              return { ...m, content: finalContent, isInterim: false };
            }
            return m;
          })
          .filter((m) => m.role === 'system' || m.content.trim().length > 0);
        return { messages };
      });
    },

    forceTurnComplete: () => {
      cancelTurnEndWatchdog();
      const { status, isTutorSpeaking } = get();
      if (status !== 'connected' || isTutorSpeaking) return;

      debugLog(
        'general',
        'info',
        'forceTurnComplete triggered (watchdog or manual Done Speaking button). Sending 400ms digital silence via realtimeInput.'
      );
      if (!voiceSessionClient.isBridge) get().finalizeTurn('user');
      audioManager.markNextTurnReady();
      latencyTracker.markEndOfSpeech();
      set({ isUserSpeaking: false, isThinking: true, errorMessage: null });
      startProcessingTimeout(get, set);
      // Send 400ms of pure digital silence via realtimeInput to complete turn safely without clientContent frame conflicts
      voiceSessionClient.sendDigitalSilence(400);
    },

    handleInterruption: (_turnId?: number) => {
      set((state) => {
        const messages = [...state.messages];
        let marked = false;

        // Find the most recent assistant message (interim or newly finalized by user barge-in)
        for (let i = messages.length - 1; i >= 0; i--) {
          if (messages[i].role === 'assistant') {
            messages[i] = {
              ...messages[i],
              isInterim: false,
              isInterrupted: true,
              content: messages[i].content.trim() || '[Speech interrupted]',
            };
            marked = true;
            break;
          }
        }

        // If tutor was cut off before any transcript text arrived
        if (!marked) {
          messages.push({
            id: `msg-${Date.now()}-interrupted`,
            role: 'assistant',
            content: '[Speech interrupted]',
            timestamp: new Date().toLocaleTimeString(),
            isInterim: false,
            isInterrupted: true,
          });
        }

        return {
          messages,
          isTutorSpeaking: false,
          isThinking: false,
        };
      });
    },

    sendUserTextMessage: (text: string) => {
      if (!text || text.trim() === '') return;

      cancelTurnEndWatchdog();
      const trimmed = cleanTranscript(text.trim());
      if (!trimmed) return;
      const sent = voiceSessionClient.sendTextMessage(trimmed);
      if (!sent) {
        debugLog('websocket', 'warn', 'Text turn dropped: voice WebSocket is not open.');
        set({ isUserSpeaking: false, isThinking: false });
        if (!userInitiatedStop && !isReconnectingInProgress) {
          attemptAutoReconnect(get, set);
        } else {
          set({ errorMessage: voiceError() });
        }
        return;
      }
      audioManager.markNextTurnReady();
      latencyTracker.markEndOfSpeech();
      // Add user message to transcript
      get().addMessage('user', trimmed);
      set({ isUserSpeaking: false, isThinking: true, errorMessage: null });
      startProcessingTimeout(get, set);
    },

    clearMessages: () => {
      set({ messages: [] });
    },

    clearError: () => {
      set({ errorMessage: null });
    },
  };
});

// Synchronize global voice session watchdog flag for cache-busting auto-update guards
if (typeof window !== 'undefined') {
  useConversationStore.subscribe((state) => {
    window.__TI_VOICE_SESSION_ACTIVE__ =
      state.status === 'connected' ||
      state.status === 'connecting' ||
      state.status === 'requesting_token';
  });
}

