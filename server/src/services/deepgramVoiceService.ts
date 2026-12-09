import { GoogleGenAI } from '@google/genai';
import WebSocket, { RawData } from 'ws';
import { reserveVoiceUsage, voiceMonth, VoiceBudgetExceeded } from './voiceBudget.js';

type Turn = { role: 'user' | 'model'; parts: { text: string }[] };
const AUDIO_BYTES_PER_SECOND = 32_000;
const MAX_QUEUE_BYTES = AUDIO_BYTES_PER_SECOND * 5;
const TURN_TIMEOUT_MS = 18_000;
const TTS_FETCH_TIMEOUT_MS = 8_000;

export function splitVoiceSentences(pending: string, flushFirstClause = false): [string[], string] {
  const sentences: string[] = [];
  const boundary = /[.!?]["')”’]*\s+/g;
  let start = 0;
  for (const match of pending.matchAll(boundary)) {
    const end = match.index + match[0].length;
    const sentence = pending.slice(start, end).trim();
    if (sentence) sentences.push(sentence);
    start = end;
  }
  if (flushFirstClause && sentences.length === 0) {
    const clauseBoundary = /[,;:—–]\s+|\s+-\s+/g;
    for (const match of pending.matchAll(clauseBoundary)) {
      const end = match.index + match[0].length;
      const clause = pending.slice(0, end).trim();
      const wordCount = clause.split(/\s+/).filter(Boolean).length;
      if (clause.length >= 28 && wordCount >= 4) {
        sentences.push(clause);
        start = end;
        break;
      }
    }
  }
  return [sentences, pending.slice(start)];
}

function asBuffer(data: RawData): Buffer {
  return Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
}

type TtsFetchResult =
  | { ok: true; res: Response }
  | { ok: false; err: unknown };

export function startDeepgramVoiceSession(client: WebSocket, history: Turn[]): void {
  const key = process.env.DEEPGRAM_API_KEY!.trim();
  const coachingKey = process.env.GEMINI_API_KEY;
  const sttModel = process.env.DEEPGRAM_STT_MODEL || 'nova-3';
  if (!coachingKey || sttModel !== 'nova-3') {
    client.close(1011, 'VOICE_UNAVAILABLE');
    return;
  }
  const ai = new GoogleGenAI({ apiKey: coachingKey });
  const coachModels = Array.from(
    new Set(
      [
        process.env.VOICE_COACH_MODEL?.trim(),
        'gemini-3.1-flash-lite',
        'gemini-2.5-flash-lite',
        'gemini-2.5-flash',
      ].filter((m): m is string => Boolean(m))
    )
  );
  const settings = new URLSearchParams({
    model: sttModel,
    encoding: 'linear16', sample_rate: '16000', channels: '1', language: 'en-US',
    interim_results: 'true', endpointing: '300', utterance_end_ms: '1000', vad_events: 'true',
    smart_format: 'true',
  });
  let upstream: WebSocket | undefined;
  let opening: Promise<void> | undefined;
  let instruction = '';
  let voice = 'teacher-ivan';
  let segments: string[] = [];
  let interim = '';
  let turnId = 0;
  let activeTurnId = 0;
  let generation: AbortController | undefined;
  let playing = false;
  let closed = false;
  let configured = false;
  let warned = false;
  let credit = 0;
  let reservationMonth = '';
  let queuedBytes = 0;
  let sends: Promise<void> = Promise.resolve();

  function send(event: object) {
    if (client.readyState === WebSocket.OPEN && client.bufferedAmount < 1_000_000) client.send(JSON.stringify(event));
  }

  function fail(error: unknown) {
    if (closed) return;
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[DeepgramVoice] fatal session error:', msg);
    const code = error instanceof VoiceBudgetExceeded ? 'VOICE_BUDGET_REACHED' : 'VOICE_UNAVAILABLE';
    send({ type: 'error', code });
    client.close(code === 'VOICE_BUDGET_REACHED' ? 4008 : 1011, code);
  }

  async function reserve(seconds: number, chars: number) {
    const usage = await reserveVoiceUsage(seconds, chars);
    if (!warned && usage.costMicros) {
      const budget = Number(process.env.VOICE_MONTHLY_BUDGET_USD ?? '10');
      if (usage.costMicros >= budget * 800_000) {
        warned = true;
        send({ type: 'budget-warning' });
      }
    }
    return usage.month;
  }

  async function fetchTtsStream(sentence: string, signal: AbortSignal): Promise<Response> {
    const emma = voice === 'emma';
    const model = emma ? process.env.DEEPGRAM_TTS_MODEL_EMMA || 'aura-2-thalia-en'
      : process.env.DEEPGRAM_TTS_MODEL_IVAN || 'aura-2-apollo-en';
    const fallback = emma ? 'aura-asteria-en' : 'aura-orion-en';
    const fetchSignal = AbortSignal.any([signal, AbortSignal.timeout(TTS_FETCH_TIMEOUT_MS)]);
    let response: Response | undefined;
    for (const selected of new Set([model, fallback])) {
      fetchSignal.throwIfAborted();
      await reserve(0, Array.from(sentence).length);
      fetchSignal.throwIfAborted();
      const params = new URLSearchParams({ model: selected, encoding: 'linear16', sample_rate: '24000', container: 'none' });
      response = await fetch(`https://api.deepgram.com/v1/speak?${params}`, {
        method: 'POST', signal: fetchSignal,
        headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sentence }),
      });
      if (response.ok || ![400, 403, 404, 422].includes(response.status)) break;
      await response.body?.cancel().catch(() => {});
    }
    if (!response?.ok || !response.body) {
      throw new Error(`Voice synthesis unavailable (${response?.status ?? 'no-body'})`);
    }
    return response;
  }

  async function streamTtsResponse(
    sentence: string,
    responsePromise: Promise<TtsFetchResult>,
    id: number,
    signal: AbortSignal,
    turnStartAt: number,
    onFirstAudioByte?: (ttsFirstByteMs: number) => void,
  ) {
    const result = await responsePromise;
    signal.throwIfAborted();
    if (!result.ok) throw result.err;
    const response = result.res;
    if (!response.body) throw new Error('Voice synthesis unavailable');
    send({ type: 'assistant', text: sentence });
    playing = true;
    const reader = response.body.getReader();
    let remainder = Buffer.alloc(0);
    let sentFirstByte = false;
    try {
      while (!signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (!sentFirstByte && chunk.value?.length) {
          sentFirstByte = true;
          onFirstAudioByte?.(Date.now() - turnStartAt);
        }
        const pcm = Buffer.concat([remainder, Buffer.from(chunk.value)]);
        const even = pcm.length - pcm.length % 2;
        if (even) send({ type: 'audio', text: pcm.subarray(0, even).toString('base64'), turnId: id });
        remainder = pcm.subarray(even);
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  function interrupt() {
    if (!playing && !generation) return;
    generation?.abort();
    generation = undefined;
    playing = false;
    send({ type: 'interrupt', turnId: ++turnId });
  }

  async function respond(text: string, typed = false) {
    if (playing || generation) {
      interrupt();
    }
    const id = ++turnId;
    activeTurnId = id;
    const turnStartAt = Date.now();
    let llmFirstTokenMs: number | null = null;
    let ttsFirstByteMs: number | null = null;
    let firstAudioSendMs: number | null = null;
    let modelUsed = coachModels[0];
    const controller = new AbortController();
    generation = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TURN_TIMEOUT_MS)]);
    if (!typed) send({ type: 'user-final', text });

    const lastEntry = history[history.length - 1];
    let pushedHistory = false;
    if (lastEntry?.role === 'user') {
      lastEntry.parts = [{ text }];
    } else {
      history.push({ role: 'user', parts: [{ text }] });
      pushedHistory = true;
    }
    if (history.length > 16) history.splice(0, history.length - 16);

    let reply = '';
    let sentAudioChunk = false;
    let firstClauseFlushed = false;
    try {
      let pending = '';
      // Pipeline Deepgram TTS fetches concurrently with LLM streaming while emitting audio in strict FIFO order
      let emitChain: Promise<void> = Promise.resolve();
      const enqueueSentence = (sentence: string) => {
        if (!sentence.trim()) return;
        reply += ` ${sentence}`;
        const responsePromise: Promise<TtsFetchResult> = fetchTtsStream(sentence, signal).then(
          (res) => ({ ok: true as const, res }),
          (err) => ({ ok: false as const, err })
        );
        emitChain = emitChain.then(() =>
          streamTtsResponse(sentence, responsePromise, id, signal, turnStartAt, (ms) => {
            sentAudioChunk = true;
            if (ttsFirstByteMs === null) {
              ttsFirstByteMs = ms;
              firstAudioSendMs = Date.now() - turnStartAt;
              send({
                type: 'metrics',
                turnId: id,
                modelUsed,
                llmFirstTokenMs,
                ttsFirstByteMs,
                firstAudioSendMs,
              });
            }
          })
        );
      };

      let streamSucceeded = false;
      let lastModelErr: unknown = null;
      for (const candidateModel of coachModels) {
        signal.throwIfAborted();
        modelUsed = candidateModel;
        let yieldedAnyText = false;
        try {
          const stream = await ai.models.generateContentStream({
            model: candidateModel,
            contents: [...history],
            config: {
              systemInstruction: `You are an English coach. Give a brief natural correction and one follow-up question. Use at most two short spoken sentences. Never ask for personal information. Redirect harmful material to a safe English exercise.\n${instruction}`,
              maxOutputTokens: 180,
              abortSignal: signal,
            },
          });
          for await (const chunk of stream) {
            signal.throwIfAborted();
            const chunkText = chunk.text ?? '';
            if (chunkText.trim().length > 0) {
              yieldedAnyText = true;
              if (llmFirstTokenMs === null) {
                llmFirstTokenMs = Date.now() - turnStartAt;
              }
            }
            pending += chunkText;
            const [sentences, rest] = splitVoiceSentences(pending, !firstClauseFlushed);
            pending = rest;
            if (sentences.length > 0) {
              firstClauseFlushed = true;
              for (const sentence of sentences) {
                enqueueSentence(sentence);
              }
            }
          }
          streamSucceeded = true;
          break;
        } catch (modelErr) {
          lastModelErr = modelErr;
          if (controller.signal.aborted || signal.aborted || yieldedAnyText) {
            throw modelErr;
          }
          console.warn(`[DeepgramVoice] model fallback after "${candidateModel}" failed:`, modelErr instanceof Error ? modelErr.message : String(modelErr));
        }
      }
      if (!streamSucceeded && lastModelErr) {
        throw lastModelErr;
      }

      if (pending.trim()) {
        enqueueSentence(pending.trim());
      }
      await emitChain;

      if (!reply.trim() || !sentAudioChunk) {
        throw new Error(reply.trim() ? 'Voice turn produced no playable audio' : 'Coach produced an empty reply');
      }

      history.push({ role: 'model', parts: [{ text: reply.trim() }] });
      console.log('[DeepgramVoice] turn completed:', {
        turnId: id,
        modelUsed,
        llmFirstTokenMs,
        ttsFirstByteMs,
        firstAudioSendMs,
        totalMs: Date.now() - turnStartAt,
      });
      if (activeTurnId === id) {
        playing = false;
      }
      if (!controller.signal.aborted && !closed) {
        send({ type: 'turn-complete', turnId: id });
      }
    } catch (error) {
      if (pushedHistory && !reply.trim() && history[history.length - 1]?.role === 'user') {
        history.pop();
      }
      if (controller.signal.aborted) {
        return;
      }
      if (error instanceof VoiceBudgetExceeded) {
        fail(error);
        return;
      }
      const timedOut = signal.aborted && !controller.signal.aborted;
      const errMsg = error instanceof Error ? error.message : String(error);
      console.error('[DeepgramVoice] turn error:', {
        turnId: id,
        modelUsed,
        timedOut,
        elapsedMs: Date.now() - turnStartAt,
        message: errMsg,
      });
      if (!closed) {
        send({
          type: 'turn-error',
          turnId: id,
          code: timedOut ? 'TURN_TIMEOUT' : 'TURN_FAILED',
          message: errMsg,
        });
        send({ type: 'turn-complete', turnId: id });
      }
    } finally {
      if (activeTurnId === id) {
        playing = false;
      }
      if (generation === controller) {
        generation = undefined;
      }
    }
  }

  function finishTurn() {
    const text = segments.join(' ').trim().slice(0, 3000);
    segments = [];
    interim = '';
    if (text) void respond(text);
  }

  function openUpstream(): Promise<void> {
    if (opening) return opening;
    const provider = new WebSocket(`wss://api.deepgram.com/v1/listen?${settings}`, {
      headers: { Authorization: `Token ${key}` }, handshakeTimeout: 8000,
    });
    upstream = provider;
    opening = new Promise((resolve, reject) => {
      provider.once('open', resolve);
      provider.once('error', reject);
      provider.once('close', () => {
        reject(new Error('Transcription unavailable'));
        if (!closed && client.readyState === WebSocket.OPEN) client.close(1012, 'VOICE_RECONNECT');
      });
    });
    provider.on('message', (data) => {
      let event;
      try { event = JSON.parse(asBuffer(data).toString('utf8')); } catch { return; }
      if (event.type === 'SpeechStarted') {
        if (playing) interrupt();
        return;
      }
      if (event.type === 'UtteranceEnd') {
        finishTurn();
        return;
      }
      if (event.type !== 'Results') return;
      const text = event.channel?.alternatives?.[0]?.transcript?.trim() || '';
      if (playing && text.split(/\s+/).filter(Boolean).length >= 2) {
        interrupt();
      }
      if (event.is_final) {
        if (text) segments.push(text);
        interim = '';
      } else {
        interim = text;
      }
      const caption = [...segments, interim].join(' ').trim();
      if (caption) send({ type: 'interim', text: caption });
      if (event.speech_final || event.from_finalize) finishTurn();
    });
    return opening;
  }

  const keepAlive = setInterval(() => {
    if (upstream?.readyState === WebSocket.OPEN) upstream.send('{"type":"KeepAlive"}');
  }, 3500);
  const connectTimeout = setTimeout(() => { if (!configured) fail(new Error('No voice setup')); }, 8000);
  const lifetime = setTimeout(() => fail(new Error('Voice session expired')), 15 * 60_000);
  client.on('error', () => client.close());
  client.on('close', () => {
    closed = true;
    generation?.abort();
    clearInterval(keepAlive);
    clearTimeout(connectTimeout);
    clearTimeout(lifetime);
    if (upstream?.readyState === WebSocket.OPEN) upstream.send('{"type":"CloseStream"}');
    upstream?.close();
  });
  client.on('message', (data, binary) => {
    if (closed || client.readyState !== WebSocket.OPEN) return;
    const bytes = asBuffer(data);
    if (!binary) {
      let message;
      try { message = JSON.parse(bytes.toString('utf8')); } catch { client.close(1003); return; }
      if (!configured && message?.type === 'setup' && typeof message.instruction === 'string') {
        instruction = message.instruction.slice(0, 12_000);
        voice = message.voice === 'Aoede' ? 'emma' : 'teacher-ivan';
        configured = true;
        // Pre-warm Deepgram STT WebSocket immediately on setup to eliminate cold-start handshake latency on first speech
        void openUpstream().catch((err) => {
          if (!closed) {
            console.warn('[DeepgramVoice] upstream prewarm error:', err instanceof Error ? err.message : String(err));
            fail(err);
          }
        });
        send({ type: 'ready' });
      } else if (configured && message?.type === 'finalize') {
        sends = sends.then(() => { if (!closed && upstream?.readyState === WebSocket.OPEN) upstream.send('{"type":"Finalize"}'); }).catch(fail);
      } else if (configured && message?.type === 'text' && typeof message.text === 'string') {
        const text = message.text.trim().slice(0, 1000);
        if (text) void respond(text, true);
      }
      return;
    }
    if (!configured || !bytes.length || bytes.length > 3200 || bytes.length % 2) return;
    queuedBytes += bytes.length;
    if (queuedBytes > MAX_QUEUE_BYTES) { fail(new Error('Voice input backlog')); return; }
    sends = sends.then(async () => {
      if (closed || client.readyState !== WebSocket.OPEN) return;
      if (reservationMonth !== voiceMonth()) credit = 0;
      if (credit < bytes.length) {
        reservationMonth = await reserve(10, 0);
        credit = AUDIO_BYTES_PER_SECOND * 10;
      }
      if (!closed && client.readyState === WebSocket.OPEN) await openUpstream();
      if (client.readyState === WebSocket.OPEN && upstream?.readyState === WebSocket.OPEN) {
        credit -= bytes.length;
        upstream.send(bytes);
      }
    }).catch(fail).finally(() => { queuedBytes -= bytes.length; });
  });
}
