import { getLiveWebSocketUrl } from '../../config/api';
import { useAiConsent } from '../conversation/aiConsent';
import { requestEphemeralToken } from '../auth/tokenService';
import type { TutorPersona } from '../teaching/types';
import { base64ToFloat32Array, QueuedAudioPlayer } from './queuedAudioPlayer';

export const PERSONA_VOICE_CONFIG: Record<
  TutorPersona,
  {
    voiceName: 'Puck' | 'Aoede';
    displayName: string;
    shortName: string;
    roleEs: string;
    roleEn: string;
  }
> = {
  'teacher-ivan': {
    voiceName: 'Puck',
    displayName: 'Teacher Ivan',
    shortName: 'Ivan',
    roleEs: 'Voz natural de Ivan',
    roleEn: "Ivan's natural voice",
  },
  emma: {
    voiceName: 'Aoede',
    displayName: 'Emma',
    shortName: 'Emma',
    roleEs: 'Voz natural de Emma',
    roleEn: "Emma's natural voice",
  },
};

export function getPersonaVoiceName(persona: TutorPersona = 'teacher-ivan'): 'Puck' | 'Aoede' {
  return PERSONA_VOICE_CONFIG[persona]?.voiceName || 'Puck';
}

export type PersonaPlaybackStatus = 'idle' | 'loading' | 'speaking' | 'error';

export interface PersonaVoiceState {
  status: PersonaPlaybackStatus;
  activeText: string | null;
  activePersona: TutorPersona;
  errorMessageEs: string | null;
  errorMessageEn: string | null;
}

const MAX_CACHE_ENTRIES = 250;
const IDLE_DISCONNECT_MS = 3 * 60 * 1000;
const TURN_TIMEOUT_MS = 14000;
const RETRY_BACKOFF_MS = 220;

function concatFloat32Arrays(chunks: Float32Array[]): Float32Array {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function normalizeCacheText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildVoicePromptInstruction(persona: TutorPersona): string {
  const cfg = PERSONA_VOICE_CONFIG[persona] || PERSONA_VOICE_CONFIG['teacher-ivan'];
  return [
    `You are ${cfg.displayName}, an English pronunciation and speaking tutor.`,
    'You will receive a short English phrase or sentence wrapped in <speak>...</speak>.',
    'Pronounce ONLY the exact English text inside <speak>...</speak> once cleanly, warmly, and naturally.',
    'Do NOT add greetings, introductions, translations, feedback, or any extra words.',
    'If the prompt begins with [SLOW], articulate slightly slower and extra clearly for learner shadowing.',
  ].join('\n');
}

export class PersonaVoicePlayer {
  private audioPlayer: QueuedAudioPlayer | null = null;
  private ws: WebSocket | null = null;
  private wsPersona: TutorPersona | null = null;
  private wsSetupReady = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private errorClearTimer: ReturnType<typeof setTimeout> | null = null;
  private cache = new Map<string, Float32Array>();
  private listeners = new Set<(state: PersonaVoiceState) => void>();
  private requestSeq = 0;
  private turnCounter = 0;
  private pendingTurnResolve: ((ok: boolean) => void) | null = null;
  private pendingTurnChunks: Float32Array[] = [];
  private activeCacheKey: string | null = null;
  private activeTurnTimer: ReturnType<typeof setTimeout> | null = null;
  private activeInFlightKey: string | null = null;
  private activeInFlightPromise: Promise<boolean> | null = null;

  private state: PersonaVoiceState = {
    status: 'idle',
    activeText: null,
    activePersona: 'teacher-ivan',
    errorMessageEs: null,
    errorMessageEn: null,
  };

  public getState(): PersonaVoiceState {
    return this.state;
  }

  public subscribe(listener: (state: PersonaVoiceState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setState(patch: Partial<PersonaVoiceState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch {}
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private touchIdleTimer(): void {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      this.closeSocketOnly();
    }, IDLE_DISCONNECT_MS);
  }

  private clearTurnTimer(): void {
    if (this.activeTurnTimer) {
      clearTimeout(this.activeTurnTimer);
      this.activeTurnTimer = null;
    }
  }

  private clearErrorTimer(): void {
    if (this.errorClearTimer) {
      clearTimeout(this.errorClearTimer);
      this.errorClearTimer = null;
    }
  }

  private getPlayer(): QueuedAudioPlayer {
    if (!this.audioPlayer) {
      this.audioPlayer = new QueuedAudioPlayer();
      this.audioPlayer.onPlaybackStateChange = (isPlaying) => {
        if (!isPlaying && this.state.status === 'speaking' && !this.pendingTurnResolve) {
          this.setState({ status: 'idle', activeText: null });
        }
      };
    }
    return this.audioPlayer;
  }

  private setCacheEntry(key: string, buf: Float32Array): void {
    if (buf.length === 0) return;
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    this.cache.set(key, buf);
    while (this.cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      } else {
        break;
      }
    }
  }

  private closeSocketOnly(): void {
    this.clearIdleTimer();
    this.clearTurnTimer();
    this.wsSetupReady = false;
    this.wsPersona = null;
    if (this.pendingTurnResolve) {
      const resolve = this.pendingTurnResolve;
      this.pendingTurnResolve = null;
      this.pendingTurnChunks = [];
      this.activeCacheKey = null;
      resolve(false);
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close(1000, 'Persona voice session closed');
        }
      } catch {}
      this.ws = null;
    }
  }

  private interruptAudioOnly(): void {
    this.clearTurnTimer();
    this.clearErrorTimer();
    if (this.pendingTurnResolve) {
      // Interrupt live streaming turn cleanly so prior turn chunks cannot bleed into the new click
      this.closeSocketOnly();
    }
    if (this.audioPlayer) {
      try {
        this.audioPlayer.interrupt();
      } catch {}
    }
  }

  public stop(): void {
    this.requestSeq++;
    this.activeInFlightKey = null;
    this.activeInFlightPromise = null;
    this.interruptAudioOnly();
    this.setState({
      status: 'idle',
      activeText: null,
      errorMessageEs: null,
      errorMessageEn: null,
    });
  }

  public disconnect(): void {
    this.requestSeq++;
    this.activeInFlightKey = null;
    this.activeInFlightPromise = null;
    this.clearErrorTimer();
    this.closeSocketOnly();
    if (this.audioPlayer) {
      try {
        this.audioPlayer.stop();
      } catch {}
    }
    this.setState({
      status: 'idle',
      activeText: null,
      errorMessageEs: null,
      errorMessageEn: null,
    });
  }

  private showUnavailableError(persona: TutorPersona): void {
    this.clearErrorTimer();
    const shortName = PERSONA_VOICE_CONFIG[persona]?.shortName || 'Ivan';
    this.setState({
      status: 'error',
      activeText: null,
      activePersona: persona,
      errorMessageEs: `La voz de ${shortName} no está disponible temporalmente. Intenta de nuevo en unos segundos.`,
      errorMessageEn: `${shortName}'s voice is temporarily unavailable. Please try again in a few seconds.`,
    });
    this.errorClearTimer = setTimeout(() => {
      if (this.state.status === 'error') {
        this.setState({
          status: 'idle',
          errorMessageEs: null,
          errorMessageEn: null,
        });
      }
    }, 4500);
  }

  private async ensureWarmSocket(persona: TutorPersona, mySeq: number): Promise<WebSocket> {
    if (
      this.ws &&
      this.ws.readyState === WebSocket.OPEN &&
      this.wsSetupReady &&
      this.wsPersona === persona
    ) {
      this.touchIdleTimer();
      return this.ws;
    }

    // Close any stale/wrong-persona socket before opening a new one
    this.closeSocketOnly();

    if (typeof WebSocket === 'undefined') {
      throw new Error('WebSocket API is unavailable in this environment.');
    }

    const tokenData = await requestEphemeralToken(undefined, 'lesson_voice');
    if (mySeq !== this.requestSeq) {
      throw new Error('Cancelled');
    }

    const url = getLiveWebSocketUrl(tokenData.token);
    const modelId = tokenData.model.startsWith('models/')
      ? tokenData.model
      : `models/${tokenData.model}`;
    const voiceName = getPersonaVoiceName(persona);

    return new Promise<WebSocket>((resolve, reject) => {
      let settled = false;
      const socket = new WebSocket(url);
      socket.binaryType = 'arraybuffer';
      this.ws = socket;
      this.wsPersona = persona;
      this.wsSetupReady = false;

      const connectTimeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.closeSocketOnly();
        reject(new Error('Voice setup timed out'));
      }, 10000);

      socket.onopen = () => {
        if (mySeq !== this.requestSeq) {
          clearTimeout(connectTimeout);
          if (!settled) {
            settled = true;
            this.closeSocketOnly();
            reject(new Error('Cancelled'));
          }
          return;
        }

        const setupFrame = {
          setup: {
            model: modelId,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName,
                  },
                },
              },
              thinkingConfig: {
                thinkingBudget: 0,
              },
            },
            systemInstruction: {
              parts: [{ text: buildVoicePromptInstruction(persona) }],
            },
          },
        };
        socket.send(JSON.stringify(setupFrame));
      };

      socket.onmessage = async (event: MessageEvent) => {
        try {
          let rawData = '';
          if (typeof event.data === 'string') {
            rawData = event.data;
          } else if (event.data instanceof ArrayBuffer) {
            rawData = new TextDecoder('utf-8').decode(event.data);
          } else if (event.data instanceof Blob) {
            rawData = await event.data.text();
          } else {
            return;
          }

          if (!rawData.trim()) return;
          const payload = JSON.parse(rawData);

          if (payload.error) {
            const apiErr = new Error(payload.error.message || 'Voice API error');
            if (!settled) {
              settled = true;
              clearTimeout(connectTimeout);
              this.closeSocketOnly();
              reject(apiErr);
              return;
            }
            if (this.pendingTurnResolve) {
              const res = this.pendingTurnResolve;
              this.pendingTurnResolve = null;
              this.pendingTurnChunks = [];
              this.clearTurnTimer();
              res(false);
            }
            return;
          }

          if (payload.setupComplete) {
            this.wsSetupReady = true;
            this.touchIdleTimer();
            if (!settled) {
              settled = true;
              clearTimeout(connectTimeout);
              resolve(socket);
            }
            return;
          }

          if (payload.serverContent) {
            const sc = payload.serverContent;
            const currentTurnId = this.turnCounter;

            if (sc.modelTurn?.parts) {
              const player = this.getPlayer();
              for (const part of sc.modelTurn.parts) {
                if (part.inlineData?.data) {
                  const base64 = part.inlineData.data as string;
                  this.pendingTurnChunks.push(base64ToFloat32Array(base64));
                  if (mySeq === this.requestSeq && this.state.status !== 'speaking') {
                    this.setState({ status: 'speaking' });
                  }
                  player.playChunk(base64, currentTurnId).catch(() => {});
                }
              }
            }

            if (sc.turnComplete) {
              this.clearTurnTimer();
              if (this.activeCacheKey && this.pendingTurnChunks.length > 0) {
                const combined = concatFloat32Arrays(this.pendingTurnChunks);
                this.setCacheEntry(this.activeCacheKey, combined);
              }
              const hadAudio = this.pendingTurnChunks.length > 0;
              this.pendingTurnChunks = [];
              this.activeCacheKey = null;
              this.touchIdleTimer();

              const resolveTurn = this.pendingTurnResolve;
              this.pendingTurnResolve = null;
              if (mySeq === this.requestSeq && this.audioPlayer && !this.audioPlayer.getIsPlaying()) {
                this.setState({ status: 'idle', activeText: null });
              }
              resolveTurn?.(hadAudio);
            }
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      };

      socket.onerror = () => {
        clearTimeout(connectTimeout);
        this.wsSetupReady = false;
        if (!settled) {
          settled = true;
          reject(new Error('Voice WebSocket connection error'));
        } else if (this.pendingTurnResolve) {
          const resolveTurn = this.pendingTurnResolve;
          this.pendingTurnResolve = null;
          this.pendingTurnChunks = [];
          this.clearTurnTimer();
          resolveTurn(false);
        }
      };

      socket.onclose = () => {
        clearTimeout(connectTimeout);
        this.ws = null;
        this.wsSetupReady = false;
        this.wsPersona = null;
        if (!settled) {
          settled = true;
          reject(new Error('Voice WebSocket closed before ready'));
        } else if (this.pendingTurnResolve) {
          const resolveTurn = this.pendingTurnResolve;
          this.pendingTurnResolve = null;
          this.pendingTurnChunks = [];
          this.clearTurnTimer();
          resolveTurn(false);
        }
      };
    });
  }

  private async runLiveTurn(
    cleanText: string,
    cacheKey: string,
    persona: TutorPersona,
    slow: boolean,
    mySeq: number
  ): Promise<boolean> {
    const socket = await this.ensureWarmSocket(persona, mySeq);
    if (mySeq !== this.requestSeq) {
      throw new Error('Cancelled');
    }

    this.turnCounter++;
    this.pendingTurnChunks = [];
    this.activeCacheKey = cacheKey;

    const spokenOk = await new Promise<boolean>((resolve) => {
      this.pendingTurnResolve = resolve;
      this.clearTurnTimer();
      this.activeTurnTimer = setTimeout(() => {
        if (this.pendingTurnResolve === resolve) {
          this.pendingTurnResolve = null;
          this.pendingTurnChunks = [];
          this.activeCacheKey = null;
          this.closeSocketOnly();
          resolve(false);
        }
      }, TURN_TIMEOUT_MS);

      const promptText = `${slow ? '[SLOW] ' : ''}<speak>${cleanText}</speak>`;
      try {
        socket.send(
          JSON.stringify({
            clientContent: {
              turns: [{ role: 'user', parts: [{ text: promptText }] }],
              turnComplete: true,
            },
          })
        );
      } catch {
        if (this.pendingTurnResolve === resolve) {
          this.pendingTurnResolve = null;
          this.clearTurnTimer();
          this.closeSocketOnly();
          resolve(false);
        }
      }
    });

    if (mySeq !== this.requestSeq) {
      throw new Error('Cancelled');
    }
    return spokenOk;
  }

  /**
   * Speaks the provided English phrase/sentence using strictly Teacher Ivan ('Puck')
   * or Emma ('Aoede') via Gemini Live API native audio. Never falls back to robotic
   * browser SpeechSynthesis.
   *
   * - Deduplicates identical rapid clicks already in flight.
   * - Cancels superseded clicks silently without flashing spurious errors.
   * - Retries once automatically with a fresh socket if a live connection drops mid-turn.
   */
  public speak(
    text: string,
    persona: TutorPersona = 'teacher-ivan',
    options?: { slow?: boolean }
  ): Promise<boolean> {
    const cleanText = text.trim();
    if (!cleanText) return Promise.resolve(false);

    const slow = Boolean(options?.slow);
    const cacheKey = `${persona}:${slow ? 'slow' : 'normal'}:${normalizeCacheText(cleanText)}`;

    // Deduplicate rapid repeated clicks on the exact same phrase currently loading/playing
    if (this.activeInFlightKey === cacheKey && this.activeInFlightPromise) {
      return this.activeInFlightPromise;
    }

    // Supersede any prior playback cleanly without triggering an error banner
    this.requestSeq++;
    const mySeq = this.requestSeq;
    this.interruptAudioOnly();

    this.activeInFlightKey = cacheKey;
    const taskPromise = this.executeSpeakTask(cleanText, cacheKey, persona, slow, mySeq);
    this.activeInFlightPromise = taskPromise;
    void taskPromise.finally(() => {
      if (this.activeInFlightPromise === taskPromise) {
        this.activeInFlightKey = null;
        this.activeInFlightPromise = null;
      }
    });
    return taskPromise;
  }

  private async executeSpeakTask(
    cleanText: string,
    cacheKey: string,
    persona: TutorPersona,
    slow: boolean,
    mySeq: number
  ): Promise<boolean> {
    try {
      const player = this.getPlayer();
      player.initialize();
      await player.resume();

      if (mySeq !== this.requestSeq) {
        return false;
      }
      if (!useAiConsent.getState().accepted && !await useAiConsent.getState().request()) return false;
      if (mySeq !== this.requestSeq) return false;

      // Instant zero-latency playback for previously heard phrases
      const cached = this.cache.get(cacheKey);
      if (cached) {
        this.turnCounter++;
        const turnId = this.turnCounter;
        this.setState({
          status: 'speaking',
          activeText: cleanText,
          activePersona: persona,
          errorMessageEs: null,
          errorMessageEn: null,
        });
        const played = await player.playFloat32Buffer(cached, turnId);
        if (mySeq === this.requestSeq && !played && this.state.status === 'speaking') {
          this.setState({ status: 'idle', activeText: null });
        }
        return played;
      }

      this.setState({
        status: 'loading',
        activeText: cleanText,
        activePersona: persona,
        errorMessageEs: null,
        errorMessageEn: null,
      });

      // Two attempts: first on warm socket (or fresh), second silently reconnects if transient drop occurs
      const maxAttempts = typeof WebSocket === 'undefined' ? 1 : 2;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (mySeq !== this.requestSeq) {
          return false;
        }

        try {
          const spokenOk = await this.runLiveTurn(cleanText, cacheKey, persona, slow, mySeq);
          if (mySeq !== this.requestSeq) {
            return false;
          }
          if (spokenOk) {
            return true;
          }
        } catch (attemptErr) {
          if (mySeq !== this.requestSeq) {
            return false;
          }
          if (attemptErr instanceof Error && attemptErr.message === 'Cancelled') {
            return false;
          }
        }

        // Reset socket cleanly and back off briefly before silent retry
        if (attempt + 1 < maxAttempts && mySeq === this.requestSeq) {
          this.closeSocketOnly();
          await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
        }
      }

      if (mySeq !== this.requestSeq) {
        return false;
      }
      this.showUnavailableError(persona);
      return false;
    } catch (err) {
      if (mySeq !== this.requestSeq) {
        return false;
      }
      if (!(err instanceof Error && err.message === 'Cancelled')) {
        this.showUnavailableError(persona);
      }
      return false;
    }
  }
}

export const personaVoicePlayer = new PersonaVoicePlayer();
