import { GoogleGenAI } from '@google/genai';
import WebSocket, { RawData } from 'ws';
import { reserveVoiceUsage, voiceMonth, VoiceBudgetExceeded } from './voiceBudget.js';

type Turn = { role: 'user' | 'model'; parts: { text: string }[] };
const AUDIO_BYTES_PER_SECOND = 32_000;
const MAX_QUEUE_BYTES = AUDIO_BYTES_PER_SECOND * 5;

export function splitVoiceSentences(pending: string): [string[], string] {
  const sentences: string[] = [];
  const boundary = /[.!?]["')”’]*\s+/g;
  let start = 0;
  for (const match of pending.matchAll(boundary)) {
    const end = match.index + match[0].length;
    const sentence = pending.slice(start, end).trim();
    if (sentence) sentences.push(sentence);
    start = end;
  }
  return [sentences, pending.slice(start)];
}

function asBuffer(data: RawData): Buffer {
  return Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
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
  const settings = new URLSearchParams({
    model: sttModel,
    encoding: 'linear16', sample_rate: '16000', channels: '1', language: 'en-US',
    interim_results: 'true', endpointing: '350', utterance_end_ms: '1100', vad_events: 'true',
    smart_format: 'true',
  });
  let upstream: WebSocket | undefined;
  let opening: Promise<void> | undefined;
  let instruction = '';
  let voice = 'teacher-ivan';
  let segments: string[] = [];
  let interim = '';
  let turnId = 0;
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

  async function synthesize(sentence: string, id: number, signal: AbortSignal) {
    const emma = voice === 'emma';
    const model = emma ? process.env.DEEPGRAM_TTS_MODEL_EMMA || 'aura-2-thalia-en'
      : process.env.DEEPGRAM_TTS_MODEL_IVAN || 'aura-2-apollo-en';
    const fallback = emma ? 'aura-asteria-en' : 'aura-orion-en';
    let response: Response | undefined;
    for (const selected of new Set([model, fallback])) {
      signal.throwIfAborted();
      await reserve(0, Array.from(sentence).length);
      signal.throwIfAborted();
      const params = new URLSearchParams({ model: selected, encoding: 'linear16', sample_rate: '24000', container: 'none' });
      response = await fetch(`https://api.deepgram.com/v1/speak?${params}`, {
        method: 'POST', signal,
        headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sentence }),
      });
      if (response.ok || ![400, 403, 404, 422].includes(response.status)) break;
      await response.body?.cancel();
    }
    if (!response?.ok || !response.body) throw new Error('Voice synthesis unavailable');
    send({ type: 'assistant', text: sentence });
    playing = true;
    const reader = response.body.getReader();
    let remainder = Buffer.alloc(0);
    try {
      while (!signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) break;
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
    if (!generation && !playing) return;
    generation?.abort();
    generation = undefined;
    playing = false;
    send({ type: 'interrupt', turnId: ++turnId });
  }

  async function respond(text: string, typed = false) {
    interrupt();
    const id = ++turnId;
    const controller = new AbortController();
    generation = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(35_000)]);
    if (!typed) send({ type: 'user-final', text });
    history.push({ role: 'user', parts: [{ text }] });
    if (history.length > 16) history.splice(0, history.length - 16);
    let reply = '';
    try {
      const stream = await ai.models.generateContentStream({
        model: process.env.VOICE_COACH_MODEL || 'gemini-3.1-flash-lite',
        contents: [...history],
        config: {
          systemInstruction: `You are an English coach. Give a brief natural correction and one follow-up question. Use at most three short sentences. Never ask for personal information. Redirect harmful material to a safe English exercise.\n${instruction}`,
          maxOutputTokens: 256, abortSignal: signal,
        },
      });
      let pending = '';
      for await (const chunk of stream) {
        signal.throwIfAborted();
        pending += chunk.text ?? '';
        const [sentences, rest] = splitVoiceSentences(pending);
        pending = rest;
        for (const sentence of sentences) {
          await synthesize(sentence, id, signal);
          reply += ` ${sentence}`;
        }
      }
      if (pending.trim()) {
        await synthesize(pending.trim(), id, signal);
        reply += ` ${pending.trim()}`;
      }
      if (reply.trim()) history.push({ role: 'model', parts: [{ text: reply.trim() }] });
      if (!controller.signal.aborted) send({ type: 'turn-complete' });
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    } finally {
      if (generation === controller) generation = undefined;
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
      if (event.type === 'SpeechStarted') interrupt();
      if (event.type === 'UtteranceEnd') {
        finishTurn();
        return;
      }
      if (event.type !== 'Results') return;
      const text = event.channel?.alternatives?.[0]?.transcript?.trim() || '';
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
