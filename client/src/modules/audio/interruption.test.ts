import test, { describe, it } from 'node:test';
import assert from 'node:assert';
import { decodePcm16Base64, QueuedAudioPlayer } from './queuedAudioPlayer';

interface MockSource {
  buffer: unknown;
  startTime?: number;
  stopped: boolean;
  stopTime?: number;
  disconnected: boolean;
  onended: (() => void) | null;
  start: (time: number) => void;
  stop: (time: number) => void;
  disconnect: () => void;
  connect: (dest: unknown) => void;
}

function createMockAudioContext() {
  const sources: MockSource[] = [];
  let currentTime = 1.0;

  const mockCtx = {
    state: 'running',
    currentTime,
    destination: {},
    resume: async () => {
      mockCtx.state = 'running';
    },
    close: async () => {
      mockCtx.state = 'closed';
    },
    createGain: () => ({
      gain: { value: 1.0 },
      connect: () => {},
    }),
    createBuffer: (_channels: number, length: number, sampleRate: number) => ({
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    }),
    createBufferSource: (): MockSource => {
      const source: MockSource = {
        buffer: null,
        stopped: false,
        disconnected: false,
        onended: null,
        start(time: number) {
          this.startTime = time;
        },
        stop(time: number) {
          this.stopped = true;
          this.stopTime = time;
        },
        disconnect() {
          this.disconnected = true;
        },
        connect() {},
      };
      sources.push(source);
      return source;
    },
  };

  return {
    context: mockCtx as unknown as AudioContext,
    sources,
    advanceTime: (delta: number) => {
      currentTime += delta;
      mockCtx.currentTime = currentTime;
    },
  };
}

// 4 bytes of base64 representing two 16-bit linear PCM mono samples (zero amplitude)
const SAMPLE_PCM_BASE64 = 'AAAAAA==';

describe('QueuedAudioPlayer Interruption & Queue Flush', () => {
  it('enqueues multiple audio chunks and flushes all queued sources immediately on interrupt()', async () => {
    const { context, sources } = createMockAudioContext();
    const player = new QueuedAudioPlayer();
    player.initialize(context);

    // Play 3 chunks in the current turn
    const res1 = await player.playChunk(SAMPLE_PCM_BASE64, 1);
    const res2 = await player.playChunk(SAMPLE_PCM_BASE64, 1);
    const res3 = await player.playChunk(SAMPLE_PCM_BASE64, 1);

    assert.strictEqual(res1, true);
    assert.strictEqual(res2, true);
    assert.strictEqual(res3, true);

    assert.strictEqual(sources.length, 3);
    assert.strictEqual(player.getQueueLength(), 3);
    assert.strictEqual(player.getIsPlaying(), true);

    // Trigger barge-in / interruption
    player.interrupt();

    // 1. All active sources must be stopped with stop(0)
    for (const source of sources) {
      assert.strictEqual(source.stopped, true);
      assert.strictEqual(source.stopTime, 0);
      assert.strictEqual(source.disconnected, true);
    }

    // 2. Playback queue must be immediately empty
    assert.strictEqual(player.getQueueLength(), 0);

    // 3. Playback state must be false
    assert.strictEqual(player.getIsPlaying(), false);

    player.close();
  });

  it('rejects stale audio chunks from an old/interrupted turn', async () => {
    const { context, sources } = createMockAudioContext();
    const player = new QueuedAudioPlayer();
    player.initialize(context);

    // Initial turn 1: enqueue a chunk
    await player.playChunk(SAMPLE_PCM_BASE64, 1);
    assert.strictEqual(sources.length, 1);

    // User interrupts turn 1: advances turn generation to 2
    player.interrupt();
    assert.strictEqual(player.getCurrentTurnId(), 2);

    // A late chunk from turn 1 arrives in flight over the network buffer
    const lateChunkResult = await player.playChunk(SAMPLE_PCM_BASE64, 1);

    // Must be rejected
    assert.strictEqual(lateChunkResult, false);
    // No new source node should have been created for the stale chunk
    assert.strictEqual(sources.length, 1);
    assert.strictEqual(player.getQueueLength(), 0);

    // Even older chunk from turn 0
    const olderChunkResult = await player.playChunk(SAMPLE_PCM_BASE64, 0);
    assert.strictEqual(olderChunkResult, false);
    assert.strictEqual(sources.length, 1);

    player.close();
  });

  it('accepts fresh chunks for the current or new turn after interruption', async () => {
    const { context, sources } = createMockAudioContext();
    const player = new QueuedAudioPlayer();
    player.initialize(context);

    // Start at turn 1 and interrupt
    player.setTurnId(1);
    player.interrupt(); // turnId becomes 2

    // Chunks matching the active turnId (2) must play normally
    const turn2Result = await player.playChunk(SAMPLE_PCM_BASE64, 2);
    assert.strictEqual(turn2Result, true);
    assert.strictEqual(player.getQueueLength(), 1);
    assert.strictEqual(player.getIsPlaying(), true);

    // Next turn 3 begins and syncs player
    const turn3Result = await player.playChunk(SAMPLE_PCM_BASE64, 3);
    assert.strictEqual(turn3Result, true);
    assert.strictEqual(player.getCurrentTurnId(), 3);

    // A delayed chunk from turn 2 arrives after turn 3 has begun
    const delayedTurn2Result = await player.playChunk(SAMPLE_PCM_BASE64, 2);
    assert.strictEqual(delayedTurn2Result, false);

    player.close();
  });

  it('handles multi-session lifecycle: start, enqueue, stop, start, enqueue again, and schedules audio in second session', async () => {
    const player = new QueuedAudioPlayer();

    // --- SESSION 1 ---
    const session1 = createMockAudioContext();
    player.initialize(session1.context);

    // Enqueue chunks in session 1
    const s1Turn0Res = await player.playChunk(SAMPLE_PCM_BASE64, 0);
    const s1Turn1Res = await player.playChunk(SAMPLE_PCM_BASE64, 1);
    assert.strictEqual(s1Turn0Res, true, 'Session 1 Turn 0 chunk must be accepted');
    assert.strictEqual(s1Turn1Res, true, 'Session 1 Turn 1 chunk must be accepted');
    assert.strictEqual(session1.sources.length, 2);
    assert.strictEqual(player.getQueueLength(), 2);
    assert.strictEqual(player.getIsPlaying(), true);

    // End / stop session 1
    player.close();
    assert.strictEqual(player.getQueueLength(), 0);
    assert.strictEqual(player.getIsPlaying(), false);

    // --- SESSION 2 ---
    // Start session 2 with fresh context and turnId 0
    const session2 = createMockAudioContext();
    player.initialize(session2.context);

    // Turn ID must be reset to 0 for the fresh session
    assert.strictEqual(player.getCurrentTurnId(), 0, 'Turn ID must be reset to 0 in new session');

    // In session 2, the tutor's opening response starts at turn 0
    const s2Turn0Res = await player.playChunk(SAMPLE_PCM_BASE64, 0);
    assert.strictEqual(
      s2Turn0Res,
      true,
      'Session 2 Turn 0 chunk MUST NOT be dropped as a stale chunk from session 1'
    );

    // Verify audio is scheduled in the second session
    assert.strictEqual(session2.sources.length, 1, 'Audio source must be created in session 2 context');
    assert.strictEqual(player.getQueueLength(), 1, 'Queue must contain the scheduled chunk');
    assert.strictEqual(player.getIsPlaying(), true, 'Player must be marked as playing');

    // Enqueue second chunk in session 2
    const s2Turn1Res = await player.playChunk(SAMPLE_PCM_BASE64, 1);
    assert.strictEqual(s2Turn1Res, true, 'Session 2 subsequent turn chunk must be accepted');
    assert.strictEqual(session2.sources.length, 2);
    assert.strictEqual(player.getQueueLength(), 2);

    player.close();
  });

  it('re-arms onFirstChunkPlayed across consecutive turns without explicit turnId via markNextTurnReady()', async () => {
    const player = new QueuedAudioPlayer();
    const { context } = createMockAudioContext();
    player.initialize(context);

    let playEvents = 0;
    player.onFirstChunkPlayed = () => {
      playEvents++;
    };

    await player.playChunk(SAMPLE_PCM_BASE64);
    await new Promise((r) => setTimeout(r, 40));
    assert.strictEqual(playEvents, 1);

    // Same turn second chunk does not double-fire
    await player.playChunk(SAMPLE_PCM_BASE64);
    await new Promise((r) => setTimeout(r, 40));
    assert.strictEqual(playEvents, 1);

    // Marking next turn ready allows subsequent turn without turnId to fire playback metric again
    player.markNextTurnReady();
    await player.playChunk(SAMPLE_PCM_BASE64);
    await new Promise((r) => setTimeout(r, 40));
    assert.strictEqual(playEvents, 2);

    player.close();
  });

  it('carries odd-byte PCM remainders cleanly across chunk boundaries and resets remainder on interrupt()', async () => {
    // 3 bytes: sample0 = 0x1000 (4096 -> ~0.125), trailing byte = 0x00
    const chunk1 = Buffer.from([0x00, 0x10, 0x00]).toString('base64');
    // 1 byte completing sample1 = 0x2000 (8192 -> ~0.25)
    const chunk2 = Buffer.from([0x20]).toString('base64');

    const first = decodePcm16Base64(chunk1, null);
    assert.strictEqual(first.samples.length, 1);
    assert.strictEqual(first.remainderByte, 0x00);

    const second = decodePcm16Base64(chunk2, first.remainderByte);
    assert.strictEqual(second.samples.length, 1);
    assert.strictEqual(second.remainderByte, null);
    assert.ok(Math.abs(second.samples[0] - 8192 / 32767) < 0.001);

    // Player integration: odd byte triggers no drop; interrupt() discards stale remainder
    const { context, sources } = createMockAudioContext();
    const player = new QueuedAudioPlayer();
    player.initialize(context);

    await player.playChunk(Buffer.from([0x01]).toString('base64'), 1); // 1 byte held, 0 samples yet
    assert.strictEqual(sources.length, 0);
    await player.playChunk(Buffer.from([0x02]).toString('base64'), 1); // pairs with 0x01
    assert.strictEqual(sources.length, 1);

    await player.playChunk(Buffer.from([0x7f]).toString('base64'), 1); // held odd byte before interrupt
    player.interrupt();
    await player.playChunk(Buffer.from([0x00, 0x10]).toString('base64'), 2);
    assert.strictEqual(sources.length, 2);
    assert.strictEqual(player.getDiagnostics().oddBytesCarried, 2);
    player.close();
  });

  it('preserves strict FIFO ordering during async AudioContext.resume() and adapts to mid-turn underruns', async () => {
    let releaseResume!: () => void;
    let resumeCount = 0;
    const base = createMockAudioContext();
    const ctx = base.context as unknown as {
      state: string;
      currentTime: number;
      resume: () => Promise<void>;
    };
    ctx.state = 'suspended';
    ctx.resume = () => {
      resumeCount++;
      if (resumeCount === 1) {
        return new Promise<void>((resolve) => {
          releaseResume = () => {
            ctx.state = 'running';
            resolve();
          };
        });
      }
      ctx.state = 'running';
      return Promise.resolve();
    };

    const player = new QueuedAudioPlayer();
    player.initialize(base.context);

    // 48 samples = 2ms at 24kHz
    const b1 = Buffer.alloc(96, 1).toString('base64');
    const b2 = Buffer.alloc(96, 2).toString('base64');
    const p1 = player.playChunk(b1, 1);
    const p2 = player.playChunk(b2, 1);

    await new Promise((r) => setTimeout(r, 10));
    releaseResume();
    const [ok1, ok2] = await Promise.all([p1, p2]);
    assert.strictEqual(ok1, true);
    assert.strictEqual(ok2, true);
    assert.strictEqual(base.sources.length, 2);
    assert.ok((base.sources[1].startTime ?? 0) > (base.sources[0].startTime ?? 0));

    // Simulate a mid-turn network stall past scheduledEndTime -> increments adaptive underrun count
    base.advanceTime(0.5);
    await player.playChunk(b1, 1);
    assert.strictEqual(player.getDiagnostics().underrunCount, 1);
    assert.strictEqual(player.getIsPlaying(), true);

    // Interrupt immediately stops playing synchronously with zero residual state
    player.interrupt();
    assert.strictEqual(player.getIsPlaying(), false);
    assert.strictEqual(player.getQueueLength(), 0);
    player.close();
  });

  it('uses smooth de-click linearRampToValueAtTime on real AudioParam contexts without breaking instant stop', async () => {
    const ramps: Array<{ val: number; endTime: number }> = [];
    const base = createMockAudioContext();
    const mockGainFactory = () => ({
      gain: {
        value: 1.0,
        cancelScheduledValues: () => {},
        setValueAtTime: () => {},
        linearRampToValueAtTime: (val: number, endTime: number) => {
          ramps.push({ val, endTime });
        },
      },
      connect: () => {},
      disconnect: () => {},
    });
    (base.context as unknown as { createGain: unknown }).createGain = mockGainFactory;

    const player = new QueuedAudioPlayer();
    player.initialize(base.context);
    await player.playChunk(SAMPLE_PCM_BASE64, 1);
    assert.strictEqual(player.getIsPlaying(), true);

    player.interrupt();
    assert.strictEqual(ramps.length, 1);
    assert.strictEqual(ramps[0].val, 0.0001);
    assert.strictEqual(player.getIsPlaying(), false);
    assert.strictEqual(player.getQueueLength(), 0);
    await new Promise((r) => setTimeout(r, 35));
    assert.strictEqual(base.sources[0].disconnected, true);
    player.close();
  });
});
