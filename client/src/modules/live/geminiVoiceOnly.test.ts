import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { requestEphemeralToken } from '../auth/tokenService';
import {
  GeminiLiveClient,
  GEMINI_LIVE_THINKING_LEVEL,
  GEMINI_LIVE_VAD_CONFIG,
} from './geminiLiveClient';

interface SentFrame {
  [key: string]: unknown;
}

class MockWebSocket {
  public static OPEN = 1;
  public static CONNECTING = 0;
  public static CLOSED = 3;
  public readyState = MockWebSocket.CONNECTING;
  public binaryType = 'arraybuffer';
  public sent: string[] = [];
  public closedWith: { code?: number; reason?: string } | null = null;
  public onopen: (() => void) | null = null;
  public onmessage: ((ev: { data: unknown }) => void) | null = null;
  public onerror: ((ev: unknown) => void) | null = null;
  public onclose: ((ev: { code: number; reason: string }) => void) | null = null;

  constructor(public readonly url: string) {}

  send(data: string) {
    this.sent.push(data);
  }

  close(code?: number, reason?: string) {
    this.readyState = MockWebSocket.CLOSED;
    this.closedWith = { code, reason };
    this.onclose?.({ code: code ?? 1000, reason: reason ?? '' });
  }

  triggerOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  triggerMessage(payload: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe('Gemini-only voice transport & interruption handling', () => {
  it('requestEphemeralToken calls only /api/token and surfaces recoverable error with no fallback', async () => {
    const calledUrls: string[] = [];
    const payload = await requestEphemeralToken('conversation', async (url, init) => {
      calledUrls.push(String(url));
      const body = JSON.parse(String(init.body || '{}')) as Record<string, unknown>;
      assert.strictEqual(body.purpose, 'conversation');
      assert.strictEqual('model' in body, false, 'Client must not override backend-centralized model');
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            token: 'auth_tokens/test-ephemeral-123',
            expireTime: '2026-12-22T20:00:00.000Z',
            newSessionExpireTime: '2026-12-22T19:32:00.000Z',
            model: 'gemini-live-1',
            provider: 'gemini-live',
            mintedAt: '2026-12-22T19:30:00.000Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    assert.strictEqual(calledUrls.length, 1);
    assert.ok(calledUrls[0].endsWith('/api/token'));
    assert.strictEqual(calledUrls.some((u) => u.includes('/api/voice/')), false);
    assert.strictEqual(payload.model, 'gemini-live-1');
    assert.strictEqual(payload.provider, 'gemini-live');

    let failCalls = 0;
    await assert.rejects(
      () =>
        requestEphemeralToken('conversation', async () => {
          failCalls++;
          return new Response(JSON.stringify({ success: false, error: 'Provider down' }), { status: 503 });
        }),
      (err: Error) => {
        assert.strictEqual(err.name, 'TokenRequestError');
        assert.match(err.message, /Provider down/);
        return true;
      }
    );
    assert.strictEqual(failCalls, 1, 'Must fail cleanly with zero fallback requests');
  });

  it('GeminiLiveClient configures gemini-live-1 with thinkingLevel, pause-tolerant VAD, audio chunks, and barge-in', async () => {
    let socket!: MockWebSocket;
    const client = new GeminiLiveClient((url) => {
      socket = new MockWebSocket(url);
      return socket as unknown as WebSocket;
    });

    const interruptedTurns: Array<number | undefined> = [];
    const chunksReceived: Array<{ data: string; turnId?: number }> = [];
    const connectPromise = client.connect(
      'auth_tokens/test-1',
      'gemini-live-1',
      'You are Teacher Ivan.',
      {
        onInterrupted: (turnId) => interruptedTurns.push(turnId),
        onAudioChunk: (data, turnId) => chunksReceived.push({ data, turnId }),
      },
      'Achird'
    );

    assert.ok(socket.url.includes('BidiGenerateContentConstrained'));
    assert.ok(socket.url.includes('access_token=auth_tokens/test-1'));

    socket.triggerOpen();
    assert.strictEqual(socket.sent.length, 1);
    const setupFrame = JSON.parse(socket.sent[0]) as {
      setup: {
        model: string;
        generationConfig: {
          thinkingConfig?: { thinkingLevel?: string; thinkingBudget?: number };
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } };
        };
        realtimeInputConfig: {
          automaticActivityDetection: { silenceDurationMs: number; endOfSpeechSensitivity: string };
          activityHandling: string;
        };
      };
    };

    assert.strictEqual(setupFrame.setup.model, 'models/gemini-live-1');
    assert.strictEqual(setupFrame.setup.generationConfig.thinkingConfig?.thinkingLevel, GEMINI_LIVE_THINKING_LEVEL);
    assert.strictEqual(setupFrame.setup.generationConfig.thinkingConfig?.thinkingBudget, undefined);
    assert.strictEqual(setupFrame.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Achird');
    assert.ok(setupFrame.setup.realtimeInputConfig.automaticActivityDetection.silenceDurationMs >= 1500);
    assert.strictEqual(
      setupFrame.setup.realtimeInputConfig.automaticActivityDetection.silenceDurationMs,
      GEMINI_LIVE_VAD_CONFIG.silenceDurationMs
    );
    assert.strictEqual(setupFrame.setup.realtimeInputConfig.activityHandling, 'START_OF_ACTIVITY_INTERRUPTS');

    socket.triggerMessage({ setupComplete: {} });
    await connectPromise;

    client.sendRealtimeAudio('AAAA');
    const audioFrame = JSON.parse(socket.sent[1]) as SentFrame;
    assert.deepStrictEqual(audioFrame, {
      realtimeInput: {
        audio: {
          mimeType: 'audio/pcm;rate=16000',
          data: 'AAAA',
        },
      },
    });

    // Interruption invalidates late chunks from the interrupted turn
    socket.triggerMessage({ serverContent: { interrupted: true } });
    socket.triggerMessage({
      serverContent: { modelTurn: { parts: [{ inlineData: { data: 'STALE' } }] } },
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.strictEqual(interruptedTurns.length, 1);
    assert.strictEqual(chunksReceived.length, 0);

    // Next turn plays normally
    socket.triggerMessage({ serverContent: { turnComplete: true } });
    socket.triggerMessage({
      serverContent: { modelTurn: { parts: [{ inlineData: { data: 'FRESH' } }] } },
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.strictEqual(chunksReceived.length, 1);
    assert.strictEqual(chunksReceived[0].data, 'FRESH');

    client.disconnect();
  });
});
