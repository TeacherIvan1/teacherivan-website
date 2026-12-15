import { getApiUrl } from '../../config/api';
import { arrayBufferToBase64 } from '../audio/audioWorkletProcessorCode';
import type { TutorPersona } from '../teaching/types';
import { geminiLiveClient, GeminiLiveCallbacks } from './geminiLiveClient';

type BridgeCallbacks = GeminiLiveCallbacks & {
  onInputSnapshot?: (text: string, final: boolean) => void;
  onBudgetWarning?: () => void;
  onTurnError?: (event: { turnId?: number; code?: string; message?: string }) => void;
  onStageMetrics?: (metrics: {
    turnId?: number;
    sttFinalMs?: number | null;
    llmFirstTokenMs: number | null;
    ttsFirstByteMs: number | null;
    firstAudioSendMs: number | null;
    modelUsed?: string;
    hedged?: boolean;
  }) => void;
};

class VoiceSessionClient {
  private socket: WebSocket | null = null;
  private bridge = false;
  private cancelConnect?: () => void;

  public get isBridge() { return this.bridge; }

  public async connect(
    token: string,
    model: string,
    instruction: string,
    callbacks: BridgeCallbacks,
    voice: string,
    persona?: TutorPersona
  ) {
    this.disconnect();
    this.bridge = token.startsWith('bridge:');
    if (!this.bridge) return geminiLiveClient.connect(token, model, instruction, callbacks, voice);

    const url = new URL(getApiUrl('/api/voice/stream'), window.location.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url, `ti-voice.${token.slice(7)}`);
    this.socket = socket;
    return new Promise<void>((resolve, reject) => {
      let ready = false;
      let terminal = false;
      const timeout = window.setTimeout(() => {
        reject(new Error('Voice setup timed out'));
        socket.close();
      }, 12_000);
      this.cancelConnect = () => {
        window.clearTimeout(timeout);
        reject(new Error('Voice setup canceled'));
      };
      socket.onopen = () => {
        if (this.socket === socket) socket.send(JSON.stringify({ type: 'setup', instruction, voice, persona }));
      };
      socket.onmessage = (message) => {
        if (this.socket !== socket || terminal) return;
        let event: any;
        try {
          event = JSON.parse(message.data);
        } catch {
          return;
        }
        switch (event.type) {
          case 'ready':
            if (ready) break;
            ready = true;
            this.cancelConnect = undefined;
            window.clearTimeout(timeout);
            resolve();
            callbacks.onSetupComplete?.();
            break;
          case 'interim': callbacks.onInputSnapshot?.(event.text, false); break;
          case 'user-final': callbacks.onInputSnapshot?.(event.text, true); break;
          case 'assistant': callbacks.onOutputTranscription?.(event.text); break;
          case 'audio': callbacks.onAudioChunk?.(event.text, event.turnId); break;
          case 'interrupt': callbacks.onInterrupted?.(event.turnId); break;
          case 'turn-complete': callbacks.onTurnComplete?.(); break;
          case 'turn-error': callbacks.onTurnError?.(event); break;
          case 'metrics': callbacks.onStageMetrics?.(event); break;
          case 'budget-warning': callbacks.onBudgetWarning?.(); break;
          case 'error': {
            terminal = true;
            const error = new Error(event.code);
            error.name = event.code;
            if (ready) callbacks.onError?.(error);
            else reject(error);
            break;
          }
        }
      };
      socket.onclose = (event) => {
        window.clearTimeout(timeout);
        if (this.socket !== socket) return;
        this.socket = null;
        if (!ready) reject(new Error('Voice connection closed'));
        else if (!terminal) callbacks.onClose?.(event.code, event.reason);
      };
      socket.onerror = () => { if (!ready) reject(new Error('Voice connection unavailable')); };
    });
  }

  public sendRealtimeAudio(base64: string): void {
    if (!this.bridge) { geminiLiveClient.sendRealtimeAudio(base64); return; }
    if (this.socket?.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 320_000) return;
    this.socket.send(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
  }

  public sendRealtimeAudioBuffer(buffer: ArrayBuffer): void {
    if (!this.bridge) { geminiLiveClient.sendRealtimeAudio(arrayBufferToBase64(buffer)); return; }
    if (this.socket?.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 320_000) return;
    this.socket.send(new Uint8Array(buffer));
  }

  public sendDigitalSilence(ms: number): void {
    if (!this.bridge) { geminiLiveClient.sendDigitalSilence(ms); return; }
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send('{"type":"finalize"}');
  }

  public sendTextMessage(text: string): boolean {
    if (!this.bridge) { return geminiLiveClient.sendTextMessage(text); }
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify({ type: 'text', text }));
    return true;
  }

  public disconnect(): void {
    this.cancelConnect?.();
    this.cancelConnect = undefined;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    geminiLiveClient.disconnect();
  }
}

export const voiceSessionClient = new VoiceSessionClient();
