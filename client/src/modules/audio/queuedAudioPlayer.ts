/**
 * Queued Audio Player for Gemini Live API
 * -------------------------------------------------------------
 * Plays returned 24kHz 16-bit linear PCM little-endian mono audio chunks
 * received from the Gemini Live API or Deepgram bridge via WebSockets.
 *
 * Uses precise Web Audio API timeline scheduling (AudioContext.currentTime)
 * with serialized FIFO ordering, odd-byte PCM carry-over, adaptive jitter
 * buffering, gentle peak limiting, and de-clicked cancellation (barge-in).
 *
 * Interruption Guarantees:
 * 1. Halts currently playing audio immediately (with 6ms de-click ramp on real hardware).
 * 2. Flushes all queued future audio chunks.
 * 3. Generation tracking (currentTurnId) rejects late/stale chunks from old turns.
 */

export interface DecodedPcm16Result {
  samples: Float32Array;
  remainderByte: number | null;
}

export interface QueuedAudioDiagnostics {
  underrunCount: number;
  scheduledChunks: number;
  droppedStaleChunks: number;
  oddBytesCarried: number;
  contextSampleRate: number | null;
}

const INITIAL_LEAD_SEC = 0.025;
const RECOVERY_BASE_LEAD_SEC = 0.16;
const RECOVERY_STEP_LEAD_SEC = 0.10;
const RECOVERY_MAX_LEAD_SEC = 0.45;
const FADE_IN_SEC = 0.004;
const FADE_OUT_SEC = 0.006;
const QUIET_TAIL_DEBOUNCE_MS = 450;
const MASTER_HEADROOM_GAIN = 0.88; // ~ -1.1 dB headroom before limiter

/**
 * Decodes base64-encoded 16-bit little-endian PCM while safely carrying over
 * any trailing odd byte across chunk boundaries.
 */
export function decodePcm16Base64(
  base64: string,
  pendingOddByte: number | null = null
): DecodedPcm16Result {
  const binaryString = atob(base64);
  const incomingLen = binaryString.length;
  const hasCarry = pendingOddByte !== null && pendingOddByte !== undefined;
  const totalLen = incomingLen + (hasCarry ? 1 : 0);

  if (totalLen === 0) {
    return { samples: new Float32Array(0), remainderByte: null };
  }

  const bytes = new Uint8Array(totalLen);
  let offset = 0;
  if (hasCarry) {
    bytes[0] = pendingOddByte & 0xff;
    offset = 1;
  }
  for (let i = 0; i < incomingLen; i++) {
    bytes[offset + i] = binaryString.charCodeAt(i);
  }

  const numSamples = Math.floor(totalLen / 2);
  const remainderByte = totalLen % 2 === 1 ? bytes[totalLen - 1] : null;
  const dataView = new DataView(bytes.buffer, 0, numSamples * 2);
  const float32 = new Float32Array(numSamples);

  for (let i = 0; i < numSamples; i++) {
    const int16 = dataView.getInt16(i * 2, true);
    float32[i] = int16 < 0 ? int16 / 32768 : int16 / 32767;
  }

  return { samples: float32, remainderByte };
}

export function base64ToFloat32Array(base64: string): Float32Array {
  return decodePcm16Base64(base64, null).samples;
}

export class QueuedAudioPlayer {
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private turnGainNode: GainNode | null = null;
  private scheduledEndTime: number = 0;
  private activeSources: AudioBufferSourceNode[] = [];
  private isPlaying: boolean = false;
  private readonly sampleRate: number = 24000;

  // Turn ID generation counter to invalidate stale / late-arriving chunks
  private currentTurnId: number = 0;
  private playedFirstChunkForTurn: Set<number> = new Set();
  private pendingTimeouts: number[] = [];
  private quietTailTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingOddByte: number | null = null;
  private hasScheduledInTurn: boolean = false;
  private underrunCountInTurn: number = 0;
  private turnEndedFlag: boolean = false;
  private scheduleChain: Promise<unknown> = Promise.resolve();

  // Lightweight non-PII runtime diagnostics
  private totalUnderrunCount: number = 0;
  private totalScheduledChunks: number = 0;
  private totalDroppedStaleChunks: number = 0;
  private totalOddBytesCarried: number = 0;

  public onPlaybackStateChange?: (isPlaying: boolean) => void;
  public onFirstChunkPlayed?: (turnId: number) => void;

  /**
   * Initializes Web Audio playback context.
   * Real hardware contexts use native sample rate (AudioBuffer at 24kHz resamples cleanly in Web Audio);
   * accepts an optional custom AudioContext for deterministic unit tests.
   */
  public initialize(customContext?: AudioContext): void {
    if (!this.audioContext || this.audioContext.state === 'closed') {
      if (customContext) {
        this.audioContext = customContext;
      } else {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioContext = new AudioCtx();
      }

      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = MASTER_HEADROOM_GAIN;

      if (typeof this.audioContext.createDynamicsCompressor === 'function') {
        const limiter = this.audioContext.createDynamicsCompressor();
        limiter.threshold.value = -2.0;
        limiter.knee.value = 6;
        limiter.ratio.value = 6;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.12;
        this.masterGain.connect(limiter);
        limiter.connect(this.audioContext.destination);
        this.limiterNode = limiter;
      } else {
        this.masterGain.connect(this.audioContext.destination);
        this.limiterNode = null;
      }

      this.turnGainNode = this.audioContext.createGain();
      this.turnGainNode.gain.value = 1.0;
      this.turnGainNode.connect(this.masterGain);
    } else if (!this.turnGainNode && this.masterGain) {
      this.turnGainNode = this.audioContext.createGain();
      this.turnGainNode.gain.value = 1.0;
      this.turnGainNode.connect(this.masterGain);
    }

    // Always reset playback timeline and turn generator for a fresh session
    this.clearQuietTailTimer();
    this.scheduledEndTime = 0;
    this.currentTurnId = 0;
    this.playedFirstChunkForTurn.clear();
    this.pendingOddByte = null;
    this.hasScheduledInTurn = false;
    this.underrunCountInTurn = 0;
    this.turnEndedFlag = false;
    this.isPlaying = false;
  }

  private clearQuietTailTimer(): void {
    if (this.quietTailTimer !== null) {
      (globalThis.clearTimeout || clearTimeout)(this.quietTailTimer);
      this.quietTailTimer = null;
    }
  }

  /**
   * Resumes the AudioContext to ensure it is running (captures user gesture).
   */
  public async resume(): Promise<void> {
    if (this.audioContext && this.audioContext.state === 'suspended') {
      try {
        await this.audioContext.resume();
      } catch (err) {
        console.warn('[QueuedAudioPlayer] resume error:', err);
      }
    }
  }

  /**
   * Sets or updates the active turn generation ID.
   */
  public setTurnId(turnId: number): void {
    if (turnId !== this.currentTurnId) {
      this.pendingOddByte = null;
      this.hasScheduledInTurn = false;
      this.underrunCountInTurn = 0;
      this.turnEndedFlag = false;
    }
    this.currentTurnId = turnId;
  }

  public getCurrentTurnId(): number {
    return this.currentTurnId;
  }

  /**
   * Resets per-turn tracking when a new turn begins without an explicit server-supplied turnId
   * (e.g. direct Live API mode).
   */
  public markNextTurnReady(): void {
    this.playedFirstChunkForTurn.delete(this.currentTurnId);
    this.pendingOddByte = null;
    this.hasScheduledInTurn = false;
    this.underrunCountInTurn = 0;
    this.turnEndedFlag = false;
  }

  /**
   * Signals that all audio chunks for the current turn have been received.
   * Immediately flushes any quiet-tail debounce if the queue has already drained.
   */
  public markTurnComplete(): void {
    this.turnEndedFlag = true;
    this.pendingOddByte = null;
    if (this.activeSources.length === 0) {
      this.clearQuietTailTimer();
      if (this.isPlaying) {
        this.isPlaying = false;
        this.onPlaybackStateChange?.(false);
      }
    }
  }

  /**
   * Enqueues a base64-encoded 24kHz 16-bit PCM chunk for gapless playback.
   * Carries over odd-byte remainders within the same turn and drops stale turn chunks.
   */
  public async playChunk(base64Pcm: string, turnId?: number): Promise<boolean> {
    if (!base64Pcm || base64Pcm.length === 0) return false;

    if (turnId !== undefined && turnId < this.currentTurnId) {
      this.totalDroppedStaleChunks++;
      return false;
    }

    if (turnId !== undefined && turnId > this.currentTurnId) {
      this.currentTurnId = turnId;
      this.pendingOddByte = null;
      this.hasScheduledInTurn = false;
      this.underrunCountInTurn = 0;
      this.turnEndedFlag = false;
    }

    const hadCarryBefore = this.pendingOddByte !== null;
    const decoded = decodePcm16Base64(base64Pcm, this.pendingOddByte);
    this.pendingOddByte = decoded.remainderByte;
    if (decoded.remainderByte !== null && !hadCarryBefore) {
      this.totalOddBytesCarried++;
    }

    if (decoded.samples.length === 0) {
      return false;
    }

    return this.enqueueFloat32Buffer(decoded.samples, turnId !== undefined ? turnId : this.currentTurnId);
  }

  /**
   * Plays a decoded 24kHz mono Float32Array PCM buffer through the same
   * serialized, interruptible Web Audio scheduling queue.
   */
  public async playFloat32Buffer(float32Data: Float32Array, turnId?: number): Promise<boolean> {
    if (!float32Data || float32Data.length === 0) return false;

    if (turnId !== undefined && turnId < this.currentTurnId) {
      this.totalDroppedStaleChunks++;
      return false;
    }

    if (turnId !== undefined && turnId > this.currentTurnId) {
      this.currentTurnId = turnId;
      this.pendingOddByte = null;
      this.hasScheduledInTurn = false;
      this.underrunCountInTurn = 0;
      this.turnEndedFlag = false;
    }

    const assignedTurnId = turnId !== undefined ? turnId : this.currentTurnId;
    return this.enqueueFloat32Buffer(float32Data, assignedTurnId);
  }

  private enqueueFloat32Buffer(float32Data: Float32Array, assignedTurnId: number): Promise<boolean> {
    const task = this.scheduleChain.then(() =>
      this.scheduleFloat32Internal(float32Data, assignedTurnId)
    );
    this.scheduleChain = task.catch(() => false);
    return task;
  }

  private async scheduleFloat32Internal(
    float32Data: Float32Array,
    assignedTurnId: number
  ): Promise<boolean> {
    if (assignedTurnId < this.currentTurnId) {
      this.totalDroppedStaleChunks++;
      return false;
    }

    if (!this.audioContext || this.audioContext.state === 'closed') {
      this.initialize();
    }

    if (this.audioContext!.state === 'suspended') {
      await this.audioContext!.resume();
    }

    // Check again after async resume in case interruption arrived while resuming
    if (assignedTurnId < this.currentTurnId || !this.audioContext || this.audioContext.state === 'closed') {
      if (assignedTurnId < this.currentTurnId) {
        this.totalDroppedStaleChunks++;
      }
      return false;
    }

    this.clearQuietTailTimer();
    this.turnEndedFlag = false;

    const audioBuffer = this.audioContext.createBuffer(1, float32Data.length, this.sampleRate);
    const channelData = audioBuffer.getChannelData(0);
    channelData.set(float32Data);

    const now = this.audioContext.currentTime;
    const isTurnStart = !this.hasScheduledInTurn;
    const isMidTurnUnderrun = this.hasScheduledInTurn && this.scheduledEndTime < now;

    if (isTurnStart) {
      if (this.scheduledEndTime < now) {
        this.scheduledEndTime = now + INITIAL_LEAD_SEC;
      }
    } else if (isMidTurnUnderrun) {
      this.underrunCountInTurn++;
      this.totalUnderrunCount++;
      const recoveryLead = Math.min(
        RECOVERY_MAX_LEAD_SEC,
        RECOVERY_BASE_LEAD_SEC + (this.underrunCountInTurn - 1) * RECOVERY_STEP_LEAD_SEC
      );
      this.scheduledEndTime = now + recoveryLead;
    }

    // Apply a subtle 4ms fade-in only when starting from silence or recovering after an underrun
    if (isTurnStart || isMidTurnUnderrun) {
      const fadeSamples = Math.min(channelData.length, Math.round(this.sampleRate * FADE_IN_SEC));
      for (let i = 0; i < fadeSamples; i++) {
        channelData[i] *= (i + 1) / fadeSamples;
      }
    }

    if (!this.turnGainNode && this.masterGain) {
      this.turnGainNode = this.audioContext.createGain();
      this.turnGainNode.gain.value = 1.0;
      this.turnGainNode.connect(this.masterGain);
    }

    const targetGain = this.turnGainNode ?? this.masterGain;
    const source = this.audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(targetGain!);

    const startTime = this.scheduledEndTime;
    source.start(startTime);
    this.scheduledEndTime += audioBuffer.duration;
    this.hasScheduledInTurn = true;
    this.totalScheduledChunks++;
    this.activeSources.push(source);

    // Track when the first chunk of this turn actually begins playback
    if (!this.playedFirstChunkForTurn.has(assignedTurnId)) {
      this.playedFirstChunkForTurn.add(assignedTurnId);
      const delayMs = Math.max(0, Math.round((startTime - now) * 1000));
      const timeoutId = (globalThis.setTimeout || setTimeout)(() => {
        if (assignedTurnId === this.currentTurnId) {
          this.onFirstChunkPlayed?.(assignedTurnId);
        }
      }, delayMs) as unknown as number;
      this.pendingTimeouts.push(timeoutId);
    }

    if (!this.isPlaying) {
      this.isPlaying = true;
      this.onPlaybackStateChange?.(true);
    }

    source.onended = () => {
      const index = this.activeSources.indexOf(source);
      if (index !== -1) {
        this.activeSources.splice(index, 1);
      }
      if (this.activeSources.length === 0) {
        if (this.turnEndedFlag) {
          this.clearQuietTailTimer();
          if (this.isPlaying) {
            this.isPlaying = false;
            this.onPlaybackStateChange?.(false);
          }
          return;
        }
        // Debounce brief jitter exhaustion so UI / barge-in never flickers false mid-sentence
        this.clearQuietTailTimer();
        this.quietTailTimer = (globalThis.setTimeout || setTimeout)(() => {
          this.quietTailTimer = null;
          if (this.activeSources.length === 0 && this.isPlaying) {
            this.isPlaying = false;
            this.onPlaybackStateChange?.(false);
          }
        }, QUIET_TAIL_DEBOUNCE_MS);
      }
    };

    return true;
  }

  /**
   * Invoked on user barge-in / interruption:
   * 1. Increments currentTurnId so any in-flight chunks are dropped.
   * 2. Immediately stops all active and queued audio sources.
   * 3. Clears playback timeline and pending timeouts.
   */
  public interrupt(): void {
    this.currentTurnId++;
    this.stop();
  }

  /**
   * Immediately stops all currently playing and queued audio.
   * Uses a 6ms linear fade-out on real AudioContexts to prevent audible clicks.
   */
  public stop(): void {
    this.clearQuietTailTimer();
    this.pendingTimeouts.forEach((id) => (globalThis.clearTimeout || clearTimeout)(id));
    this.pendingTimeouts = [];

    const sourcesToStop = [...this.activeSources];
    this.activeSources = [];
    this.pendingOddByte = null;
    this.hasScheduledInTurn = false;
    this.underrunCountInTurn = 0;
    this.turnEndedFlag = false;

    const oldTurnGain = this.turnGainNode;
    const canRampGain = Boolean(
      this.audioContext &&
        oldTurnGain &&
        typeof oldTurnGain.gain?.linearRampToValueAtTime === 'function'
    );

    if (canRampGain && this.audioContext && oldTurnGain) {
      const now = this.audioContext.currentTime;
      try {
        oldTurnGain.gain.cancelScheduledValues?.(now);
        oldTurnGain.gain.setValueAtTime?.(oldTurnGain.gain.value || 1.0, now);
        oldTurnGain.gain.linearRampToValueAtTime(0.0001, now + FADE_OUT_SEC);
      } catch {}

      for (const source of sourcesToStop) {
        try {
          source.stop(now + FADE_OUT_SEC + 0.002);
        } catch {}
      }

      // Replace turnGainNode immediately so a subsequent turn starts cleanly at 1.0
      if (this.masterGain && this.audioContext.state !== 'closed') {
        const freshGain = this.audioContext.createGain();
        freshGain.gain.value = 1.0;
        freshGain.connect(this.masterGain);
        this.turnGainNode = freshGain;
      } else {
        this.turnGainNode = null;
      }

      (globalThis.setTimeout || setTimeout)(() => {
        for (const source of sourcesToStop) {
          try {
            source.disconnect();
          } catch {}
        }
        try {
          oldTurnGain.disconnect();
        } catch {}
      }, 25);
    } else {
      for (const source of sourcesToStop) {
        try {
          source.stop(0);
          source.disconnect();
        } catch {
          // Source might have already ended
        }
      }
    }

    if (this.audioContext) {
      this.scheduledEndTime = this.audioContext.currentTime;
    } else {
      this.scheduledEndTime = 0;
    }

    if (this.isPlaying) {
      this.isPlaying = false;
      this.onPlaybackStateChange?.(false);
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getQueueLength(): number {
    return this.activeSources.length;
  }

  public getDiagnostics(): QueuedAudioDiagnostics {
    return {
      underrunCount: this.totalUnderrunCount,
      scheduledChunks: this.totalScheduledChunks,
      droppedStaleChunks: this.totalDroppedStaleChunks,
      oddBytesCarried: this.totalOddBytesCarried,
      contextSampleRate: this.audioContext ? (this.audioContext.sampleRate ?? this.sampleRate) : null,
    };
  }

  /**
   * Resets all internal player state, flushes the queue, resets turnId to 0,
   * and cleanly closes and releases the audio context.
   */
  public reset(): void {
    this.stop();
    this.currentTurnId = 0;
    this.playedFirstChunkForTurn.clear();
    this.scheduledEndTime = 0;
    this.isPlaying = false;
    this.pendingOddByte = null;
    this.hasScheduledInTurn = false;
    this.underrunCountInTurn = 0;
    this.turnEndedFlag = false;
    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.audioContext.close().catch(() => {});
      } catch {}
    }
    this.audioContext = null;
    this.masterGain = null;
    this.limiterNode = null;
    this.turnGainNode = null;
  }

  public close(): void {
    this.reset();
  }
}
