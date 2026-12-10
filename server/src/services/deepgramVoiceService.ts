import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import WebSocket, { RawData } from 'ws';
import { reserveVoiceUsage, readVoiceBudget, voiceMonth, VoiceBudgetExceeded } from './voiceBudget.js';

export type Turn = { role: 'user' | 'model'; parts: { text: string }[] };
const AUDIO_BYTES_PER_SECOND = 32_000;
const MAX_QUEUE_BYTES = AUDIO_BYTES_PER_SECOND * 5;
const TURN_TIMEOUT_MS = 18_000;
const HEDGE_DELAY_MS = 1_500;
const TTS_FETCH_TIMEOUT_MS = 8_000;
const MAX_VOICE_INSTRUCTION_CHARS = 1_800;
const MAX_VOICE_HISTORY_TURNS = 8;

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
      if (clause.length >= 20 && wordCount >= 4) {
        sentences.push(clause);
        start = end;
        break;
      }
    }
  }
  return [sentences, pending.slice(start)];
}

/**
 * Compacts verbose persona/scenario instructions for faster LLM prefill while
 * preserving key pedagogical directives within `maxChars`.
 */
export function compactVoiceInstruction(raw: string, maxChars = MAX_VOICE_INSTRUCTION_CHARS): string {
  if (!raw) return '';
  const compacted = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
  if (compacted.length <= maxChars) return compacted;
  return compacted.slice(0, maxChars).trimEnd();
}

/**
 * Normalizes conversation history into a valid Gemini `contents` sequence:
 * merges adjacent turns of the same role, starts on `user`, and ends on `user`.
 */
export function buildValidContents(history: Turn[]): Turn[] {
  const merged: Turn[] = [];
  for (const turn of history) {
    const text = (turn.parts || [])
      .map((p) => (p?.text || '').trim())
      .filter(Boolean)
      .join(' ')
      .trim();
    if (!text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      const prevText = prev.parts[0]?.text || '';
      prev.parts = [{ text: `${prevText} ${text}`.trim() }];
    } else {
      merged.push({ role: turn.role, parts: [{ text }] });
    }
  }
  while (merged.length > 0 && merged[0].role !== 'user') {
    merged.shift();
  }
  while (merged.length > 0 && merged[merged.length - 1].role !== 'user') {
    merged.pop();
  }
  return merged;
}

function asBuffer(data: RawData): Buffer {
  return Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
}

function linkTimeoutController(parent: AbortSignal, timeoutMs: number): {
  controller: AbortController;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;
  const onParentAbort = () => controller.abort(parent.reason);
  if (parent.aborted) {
    controller.abort(parent.reason);
  } else {
    parent.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Timed out after ${timeoutMs}ms`));
  }, timeoutMs);
  return {
    controller,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      parent.removeEventListener('abort', onParentAbort);
    },
  };
}

function isInvalidThinkingArgError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /400|INVALID_ARGUMENT|thinking/i.test(msg);
}

type TtsFetchResult =
  | { ok: true; res: Response }
  | { ok: false; err: unknown };

type StreamChunk = { text?: string };

interface OpenedModelStream {
  modelUsed: string;
  firstText: string;
  iterator: AsyncIterator<StreamChunk>;
  controller: AbortController;
}

export function startDeepgramVoiceSession(client: WebSocket, history: Turn[]): void {
  const key = process.env.DEEPGRAM_API_KEY!.trim();
  const coachingKey = process.env.GEMINI_API_KEY;
  const sttModel = process.env.DEEPGRAM_STT_MODEL || 'nova-3';
  if (!coachingKey || sttModel !== 'nova-3') {
    client.close(1011, 'VOICE_UNAVAILABLE');
    return;
  }
  const ai = new GoogleGenAI({ apiKey: coachingKey });
  const configuredCoachModel =
    process.env.GEMINI_TUTOR_MODEL?.trim() ||
    process.env.VOICE_COACH_MODEL?.trim() ||
    process.env.GEMINI_MODEL?.trim();
  const coachModels = Array.from(
    new Set(
      [
        configuredCoachModel,
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-3.8-flash',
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
  let utteranceStartAt: number | null = null;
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

  async function fetchTtsStream(sentence: string, parentSignal: AbortSignal): Promise<Response> {
    const emma = voice === 'emma';
    const model = emma ? process.env.DEEPGRAM_TTS_MODEL_EMMA || 'aura-2-thalia-en'
      : process.env.DEEPGRAM_TTS_MODEL_IVAN || 'aura-2-apollo-en';
    const fallback = emma ? 'aura-asteria-en' : 'aura-orion-en';
    const ttsTimeout = linkTimeoutController(parentSignal, TTS_FETCH_TIMEOUT_MS);
    try {
      let response: Response | undefined;
      for (const selected of new Set([model, fallback])) {
        ttsTimeout.controller.signal.throwIfAborted();
        await reserve(0, Array.from(sentence).length);
        ttsTimeout.controller.signal.throwIfAborted();
        const params = new URLSearchParams({ model: selected, encoding: 'linear16', sample_rate: '24000', container: 'none' });
        response = await fetch(`https://api.deepgram.com/v1/speak?${params}`, {
          method: 'POST',
          signal: ttsTimeout.controller.signal,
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
    } finally {
      ttsTimeout.cleanup();
    }
  }

  async function streamTtsResponse(
    sentence: string,
    responsePromise: Promise<TtsFetchResult>,
    id: number,
    signal: AbortSignal,
    turnStartAt: number,
    onStageChange: (stage: 'tts_fetch' | 'tts_stream') => void,
    onFirstAudioByte?: (ttsFirstByteMs: number) => void,
  ) {
    onStageChange('tts_fetch');
    const result = await responsePromise;
    signal.throwIfAborted();
    if (!result.ok) throw result.err;
    const response = result.res;
    if (!response.body) throw new Error('Voice synthesis unavailable');
    onStageChange('tts_stream');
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

  async function openModelUntilFirstToken(
    candidateModel: string,
    contents: Turn[],
    systemInstruction: string,
    parentSignal: AbortSignal,
    attemptController: AbortController = new AbortController()
  ): Promise<OpenedModelStream> {
    const onAbort = () => attemptController.abort(parentSignal.reason);
    if (parentSignal.aborted) {
      attemptController.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onAbort, { once: true });
    }

    const requestStream = async (disableThinking: boolean): Promise<AsyncIterable<StreamChunk>> => {
      const thinkingConfig = !disableThinking
        ? undefined
        : candidateModel.startsWith('gemini-3')
        ? { thinkingLevel: ThinkingLevel.MINIMAL }
        : candidateModel.startsWith('gemini-2.5')
        ? { thinkingBudget: 0 }
        : undefined;
      return ai.models.generateContentStream({
        model: candidateModel,
        contents,
        config: {
          systemInstruction,
          maxOutputTokens: 140,
          abortSignal: attemptController.signal,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });
    };

    try {
      let stream: AsyncIterable<StreamChunk>;
      try {
        stream = await requestStream(true);
      } catch (err) {
        if (!attemptController.signal.aborted && isInvalidThinkingArgError(err)) {
          stream = await requestStream(false);
        } else {
          throw err;
        }
      }
      const iterator = stream[Symbol.asyncIterator]();
      while (true) {
        attemptController.signal.throwIfAborted();
        const next = await iterator.next();
        if (next.done) {
          throw new Error(`Model "${candidateModel}" finished stream with empty output`);
        }
        const text = next.value?.text ?? '';
        if (text.trim().length > 0) {
          return {
            modelUsed: candidateModel,
            firstText: text,
            iterator,
            controller: attemptController,
          };
        }
      }
    } finally {
      parentSignal.removeEventListener('abort', onAbort);
    }
  }

  async function racePrimaryAndHedge(
    primaryModel: string,
    secondaryModel: string | undefined,
    contents: Turn[],
    systemInstruction: string,
    parentSignal: AbortSignal,
    turnIdValue: number,
    turnStartAt: number
  ): Promise<{ stream: OpenedModelStream; hedged: boolean }> {
    const primaryController = new AbortController();
    const secondaryController = new AbortController();
    const primaryPromise = openModelUntilFirstToken(
      primaryModel,
      contents,
      systemInstruction,
      parentSignal,
      primaryController
    );

    if (!secondaryModel) {
      return { stream: await primaryPromise, hedged: false };
    }

    return new Promise<{ stream: OpenedModelStream; hedged: boolean }>((resolve, reject) => {
      let settled = false;
      let hedged = false;
      let secondaryStarted = false;
      let primaryErr: unknown = null;
      let secondaryErr: unknown = null;
      let primaryFinished = false;
      let secondaryFinished = false;
      let hedgeTimer: NodeJS.Timeout | undefined;
      let primaryOpened: OpenedModelStream | undefined;

      const abortAllAttempts = () => {
        primaryController.abort();
        secondaryController.abort();
      };

      const finishWin = (winner: OpenedModelStream, wasHedged: boolean) => {
        if (settled) {
          winner.controller.abort();
          return;
        }
        settled = true;
        if (hedgeTimer) clearTimeout(hedgeTimer);
        if (winner.controller !== primaryController) primaryController.abort();
        if (winner.controller !== secondaryController) secondaryController.abort();
        resolve({ stream: winner, hedged: wasHedged });
      };

      const startSecondary = (reason: string) => {
        if (settled || secondaryStarted || parentSignal.aborted) return;
        secondaryStarted = true;
        hedged = true;
        console.warn('[DeepgramVoice] hedge fallback launched:', {
          turnId: turnIdValue,
          primaryModel,
          secondaryModel,
          elapsedMs: Date.now() - turnStartAt,
          reason,
        });
        openModelUntilFirstToken(
          secondaryModel,
          contents,
          systemInstruction,
          parentSignal,
          secondaryController
        ).then(
          (opened) => {
            if (!settled && primaryOpened) {
              opened.controller.abort();
              return;
            }
            finishWin(opened, true);
          },
          (err) => {
            secondaryFinished = true;
            secondaryErr = err;
            if (!settled && primaryFinished) {
              settled = true;
              if (hedgeTimer) clearTimeout(hedgeTimer);
              abortAllAttempts();
              reject(secondaryErr || primaryErr);
            }
          }
        );
      };

      hedgeTimer = setTimeout(() => {
        startSecondary(`primary > ${HEDGE_DELAY_MS}ms without first token`);
      }, HEDGE_DELAY_MS);

      primaryPromise.then(
        (opened) => {
          primaryOpened = opened;
          if (!settled) {
            finishWin(opened, hedged);
          } else {
            opened.controller.abort();
          }
        },
        (err) => {
          primaryFinished = true;
          primaryErr = err;
          if (settled || parentSignal.aborted) {
            if (!settled) {
              settled = true;
              if (hedgeTimer) clearTimeout(hedgeTimer);
              abortAllAttempts();
              reject(err);
            }
            return;
          }
          if (!secondaryStarted) {
            if (hedgeTimer) clearTimeout(hedgeTimer);
            startSecondary(err instanceof Error ? err.message : String(err));
          } else if (secondaryFinished) {
            settled = true;
            if (hedgeTimer) clearTimeout(hedgeTimer);
            abortAllAttempts();
            reject(secondaryErr || primaryErr);
          }
        }
      );
    });
  }

  function interrupt() {
    if (!playing && !generation) return;
    generation?.abort();
    generation = undefined;
    playing = false;
    send({ type: 'interrupt', turnId: ++turnId });
  }

  async function respond(text: string, typed = false, sttFinalMs = 0) {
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
    let hedged = false;
    let stage: 'llm_connect' | 'llm_stream' | 'tts_fetch' | 'tts_stream' = 'llm_connect';

    const controller = new AbortController();
    generation = controller;
    let turnTimedOut = false;
    const turnTimer = setTimeout(() => {
      turnTimedOut = true;
      controller.abort(new Error(`Turn timed out after ${TURN_TIMEOUT_MS}ms`));
    }, TURN_TIMEOUT_MS);
    const signal = controller.signal;
    if (!typed) send({ type: 'user-final', text });

    const lastEntry = history[history.length - 1];
    let pushedHistory = false;
    if (lastEntry?.role === 'user') {
      lastEntry.parts = [{ text }];
    } else {
      history.push({ role: 'user', parts: [{ text }] });
      pushedHistory = true;
    }
    if (history.length > MAX_VOICE_HISTORY_TURNS) {
      history.splice(0, history.length - MAX_VOICE_HISTORY_TURNS);
    }
    const contents = buildValidContents(history);
    const systemInstruction = `You are an English coach. Give a brief natural correction and one follow-up question. Use at most two short spoken sentences. Never ask for personal information. Redirect harmful material to a safe English exercise.\n${instruction}`;

    let reply = '';
    let sentAudioChunk = false;
    let firstClauseFlushed = false;
    let winningController: AbortController | undefined;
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
          streamTtsResponse(
            sentence,
            responsePromise,
            id,
            signal,
            turnStartAt,
            (nextStage) => {
              stage = nextStage;
            },
            (ms) => {
              sentAudioChunk = true;
              if (ttsFirstByteMs === null) {
                ttsFirstByteMs = ms;
                firstAudioSendMs = Date.now() - turnStartAt;
                send({
                  type: 'metrics',
                  turnId: id,
                  modelUsed,
                  hedged,
                  sttFinalMs,
                  llmFirstTokenMs,
                  ttsFirstByteMs,
                  firstAudioSendMs,
                });
              }
            }
          )
        );
      };

      const processTextChunk = (chunkText: string) => {
        if (!chunkText) return;
        if (llmFirstTokenMs === null && chunkText.trim().length > 0) {
          llmFirstTokenMs = Date.now() - turnStartAt;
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
      };

      let opened: OpenedModelStream;
      try {
        const raced = await racePrimaryAndHedge(
          coachModels[0],
          coachModels[1],
          contents,
          systemInstruction,
          signal,
          id,
          turnStartAt
        );
        opened = raced.stream;
        hedged = raced.hedged;
      } catch (raceErr) {
        if (signal.aborted || !coachModels[2]) {
          throw raceErr;
        }
        console.warn('[DeepgramVoice] fallback to tertiary model:', {
          turnId: id,
          modelUsed: coachModels[2],
          elapsedMs: Date.now() - turnStartAt,
          reason: raceErr instanceof Error ? raceErr.message : String(raceErr),
        });
        opened = await openModelUntilFirstToken(coachModels[2], contents, systemInstruction, signal);
        hedged = true;
      }

      modelUsed = opened.modelUsed;
      winningController = opened.controller;
      stage = 'llm_stream';
      processTextChunk(opened.firstText);

      while (true) {
        signal.throwIfAborted();
        const next = await opened.iterator.next();
        if (next.done) break;
        processTextChunk(next.value?.text ?? '');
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
        hedged,
        sttFinalMs,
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
      if (controller.signal.aborted && !turnTimedOut) {
        return;
      }
      if (error instanceof VoiceBudgetExceeded) {
        fail(error);
        return;
      }
      const errMsg = error instanceof Error ? error.message : String(error);
      console.error('[DeepgramVoice] turn error:', {
        turnId: id,
        modelUsed,
        hedged,
        stage,
        sttFinalMs,
        timedOut: turnTimedOut,
        elapsedMs: Date.now() - turnStartAt,
        message: errMsg,
      });
      if (!closed) {
        send({
          type: 'turn-error',
          turnId: id,
          code: turnTimedOut ? 'TURN_TIMEOUT' : 'TURN_FAILED',
          stage,
          modelUsed,
          message: errMsg,
        });
        send({ type: 'turn-complete', turnId: id });
      }
    } finally {
      clearTimeout(turnTimer);
      winningController?.abort();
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
    const sttFinalMs = utteranceStartAt !== null ? Math.max(0, Date.now() - utteranceStartAt) : 0;
    segments = [];
    interim = '';
    utteranceStartAt = null;
    if (text) void respond(text, false, sttFinalMs);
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
        if (utteranceStartAt === null) utteranceStartAt = Date.now();
        if (playing) interrupt();
        return;
      }
      if (event.type === 'UtteranceEnd') {
        finishTurn();
        return;
      }
      if (event.type !== 'Results') return;
      const text = event.channel?.alternatives?.[0]?.transcript?.trim() || '';
      if (text && utteranceStartAt === null) utteranceStartAt = Date.now();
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
        instruction = compactVoiceInstruction(message.instruction);
        voice = message.voice === 'Aoede' ? 'emma' : 'teacher-ivan';
        configured = true;
        // Pre-warm Deepgram STT WebSocket & production voice budget cache in parallel on setup
        void readVoiceBudget().catch(() => {});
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
        if (text) void respond(text, true, 0);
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
