import { getLiveWebSocketUrl } from '../../config/api';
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

const MAX_CACHE_ENTRIES = 100;
const IDLE_DISCONNECT_MS = 3 * 60 * 1000;
const TURN_TIMEOUT_MS = 14000;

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

  public stop(): void {
    this.requestSeq++;
    this.clearTurnTimer();
    if (this.pendingTurnResolve) {
      // Interrupt live turn cleanly by closing warm socket so old stream does not leak into next request
      this.closeSocketOnly();
    }
    if (this.audioPlayer) {
      try {
        this.audioPlayer.interrupt();
      } catch {}
    }
    this.setState({
      status: 'idle',
      activeText: null,
      errorMessageEs: null,
      errorMessageEn: null,
    });
  }

  public disconnect(): void {
    this.requestSeq++;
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
    if (this.errorClearTimer) {
      clearTimeout(this.errorClearTimer);
      this.errorClearTimer = null;
    }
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
                  if (this.state.status !== 'speaking') {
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
              if (this.audioPlayer && !this.audioPlayer.getIsPlaying()) {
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

  /**
   * Speaks the provided English phrase/sentence using strictly Teacher Ivan ('Puck')
   * or Emma ('Aoede') via Gemini Live API native audio. Never falls back to robotic
   * browser SpeechSynthesis.
   */
  public async speak(
    text: string,
    persona: TutorPersona = 'teacher-ivan',
    options?: { slow?: boolean }
  ): Promise<boolean> {
    const cleanText = text.trim();
    if (!cleanText) return false;

    const slow = Boolean(options?.slow);
    const cacheKey = `${persona}:${slow ? 'slow' : 'normal'}:${cleanText.toLowerCase()}`;

    // Interrupt any prior playback immediately
    this.stop();
    const mySeq = this.requestSeq;

    try {
      const player = this.getPlayer();
      player.initialize();
      await player.resume();

      this.setState({
        status: 'loading',
        activeText: cleanText,
        activePersona: persona,
        errorMessageEs: null,
        errorMessageEn: null,
      });

      const cached = this.cache.get(cacheKey);
      if (cached) {
        this.turnCounter++;
        const turnId = this.turnCounter;
        this.setState({ status: 'speaking', activeText: cleanText, activePersona: persona });
        const played = await player.playFloat32Buffer(cached, turnId);
        if (!played && this.state.status === 'speaking') {
          this.setState({ status: 'idle', activeText: null });
        }
        return played;
      }

      const socket = await this.ensureWarmSocket(persona, mySeq);
      if (mySeq !== this.requestSeq) {
        return false;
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
        socket.send(
          JSON.stringify({
            clientContent: {
              turns: [{ role: 'user', parts: [{ text: promptText }] }],
              turnComplete: true,
            },
          })
        );
      });

      if (mySeq !== this.requestSeq) {
        return false;
      }

      if (!spokenOk) {
        this.showUnavailableError(persona);
        return false;
      }

      return true;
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
