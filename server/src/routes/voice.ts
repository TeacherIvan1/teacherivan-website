import { randomBytes } from 'node:crypto';
import { Server } from 'node:http';
import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { WebSocketServer } from 'ws';
import { AuthenticatedRequest, optionalAuth, requireAdmin } from '../middleware/auth.js';
import { userStore } from '../services/userStore.js';
import {
  startDeepgramVoiceSession,
  synthesizeDeepgramSegment,
  getVoiceRuntimeMetrics,
} from '../services/deepgramVoiceService.js';
import { readVoiceBudget, VoiceBudgetExceeded } from '../services/voiceBudget.js';
import { normalizeSpokenLanguage, normalizeTutorPersona } from '../config/voiceModels.js';

const MAX_SPEAK_SEGMENTS = 12;
const MAX_SPEAK_SEGMENT_CHARS = 600;
const MAX_SPEAK_TOTAL_CHARS = 2_500;

export interface VoiceRouterDeps {
  readBudget?: typeof readVoiceBudget;
  synthesizeSegment?: typeof synthesizeDeepgramSegment;
  hasApiKey?: () => boolean;
}
const path = '/api/voice/stream';
const randomId = () => randomBytes(24).toString('base64url');
const ticketLifetime = 30_000;
type History = Parameters<typeof startDeepgramVoiceSession>[1];
type Session = { id: string; userId: string; active: boolean; expires: number; history: History };
const sessions = new Map<string, Session>();
const tickets = new Map<string, { origin: string; session: Session; expires: number }>();

export function getMaxConcurrentVoiceSessions(): number {
  const parsed = Number(process.env.MAX_CONCURRENT_VOICE_SESSIONS ?? '35');
  if (!Number.isFinite(parsed) || parsed < 1) return 35;
  return Math.min(200, Math.floor(parsed));
}

export function getActiveVoiceSessionCount(): number {
  let count = 0;
  for (const session of sessions.values()) {
    if (session.active) count++;
  }
  return count;
}

export function getVoiceCapacityStats() {
  const runtime = getVoiceRuntimeMetrics();
  return {
    activeSessions: Math.max(getActiveVoiceSessionCount(), runtime.activeSessions),
    maxConcurrentSessions: getMaxConcurrentVoiceSessions(),
    activeLlmStreams: runtime.activeLlmStreams,
    activeTtsFetches: runtime.activeTtsFetches,
    maxConcurrentTts: runtime.maxConcurrentTts,
    ttsQueueDepth: runtime.ttsQueueDepth,
    recentTurnErrors: runtime.recentTurnErrors,
    recentFirstAudioP50Ms: runtime.recentFirstAudioP50Ms,
    recentFirstAudioP95Ms: runtime.recentFirstAudioP95Ms,
  };
}

function pruneExpiredVoiceEntries(now = Date.now()): void {
  for (const [id, ticket] of tickets) if (ticket.expires <= now) tickets.delete(id);
  for (const [id, session] of sessions) if (!session.active && session.expires <= now) sessions.delete(id);
}

const sweepTimer = setInterval(() => pruneExpiredVoiceEntries(), 60_000);
sweepTimer.unref?.();

const voiceSessionLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const user = (req as AuthenticatedRequest).user;
    if (user?.id) return `user:${user.id}`;
    return req.ip ? ipKeyGenerator(req.ip) : 'unknown';
  },
});

export function createVoiceRouter(deps: VoiceRouterDeps = {}): Router {
  const router = Router();
  const readBudgetFn = deps.readBudget ?? readVoiceBudget;
  const synthesizeFn = deps.synthesizeSegment ?? synthesizeDeepgramSegment;
  const hasApiKeyFn = deps.hasApiKey ?? (() => Boolean(process.env.DEEPGRAM_API_KEY?.trim()));

  router.post('/session', optionalAuth, voiceSessionLimiter, async (req: AuthenticatedRequest, res) => {
    res.set('Cache-Control', 'no-store');
    if (!hasApiKeyFn() || !req.user) { res.sendStatus(204); return; }
    const origin = req.get('Origin');
    if (!origin || req.get('X-AI-Consent') !== 'teacher-ivan-ai-v2') { res.sendStatus(403); return; }
    const now = Date.now();
    pruneExpiredVoiceEntries(now);
    const user = req.user;
    const maxSessions = getMaxConcurrentVoiceSessions();
    const activeSessions = getActiveVoiceSessionCount();
    if (activeSessions >= maxSessions) {
      res.status(503).json({ code: 'VOICE_SERVER_BUSY', activeSessions, maxSessions });
      return;
    }
    try {
      const budget = await readBudgetFn();
      if (budget.estimatedUsd >= budget.monthlyBudgetUsd) {
        res.status(429).json({ code: 'VOICE_BUDGET_REACHED' });
        return;
      }
    } catch {
      res.status(503).json({ code: 'VOICE_UNAVAILABLE' });
      return;
    }

    let session = sessions.get(user.id);
    if (session?.active) { res.status(409).json({ code: 'VOICE_ALREADY_ACTIVE' }); return; }
    if (!session || session.id !== req.body?.resume || session.expires <= now) {
      const quota = userStore.checkAndIncrementDailyQuota(user.id);
      if (!quota.allowed) { res.status(403).json({ code: 'DAILY_QUOTA_REACHED' }); return; }
      session = { id: randomId(), userId: user.id, active: false, expires: now + ticketLifetime, history: [] };
      sessions.set(user.id, session);
    }
    for (const [id, ticket] of tickets) if (ticket.session.userId === user.id) tickets.delete(id);
    const token = randomId();
    const expires = now + ticketLifetime;
    tickets.set(token, { origin, session, expires });
    res.json({ token, resume: session.id, expires: new Date(expires).toISOString() });
  });

  router.post('/speak', optionalAuth, voiceSessionLimiter, async (req: AuthenticatedRequest, res) => {
    res.set('Cache-Control', 'no-store');
    if (!hasApiKeyFn()) { res.sendStatus(204); return; }
    if (req.get('X-AI-Consent') !== 'teacher-ivan-ai-v2') { res.sendStatus(403); return; }

    const persona = normalizeTutorPersona(
      typeof req.body?.persona === 'string' ? req.body.persona : undefined,
    );
    const useAuditionAlternative = req.body?.useAuditionAlternative === true;
    const rawSegments = Array.isArray(req.body?.segments)
      ? req.body.segments
      : (typeof req.body?.text === 'string'
        ? [{ text: req.body.text, language: req.body.language }]
        : []);

    const normalizedSegments: Array<{ text: string; language: 'en' | 'es' }> = [];
    let totalChars = 0;
    for (const entry of rawSegments) {
      if (!entry || typeof entry !== 'object') continue;
      const text = typeof entry.text === 'string' ? entry.text.trim() : '';
      if (!text) continue;
      if (text.length > MAX_SPEAK_SEGMENT_CHARS) {
        res.status(400).json({ code: 'INVALID_SPEECH_REQUEST', error: 'Segment exceeds character limit.' });
        return;
      }
      totalChars += text.length;
      normalizedSegments.push({
        text,
        language: normalizeSpokenLanguage(typeof entry.language === 'string' ? entry.language : 'en'),
      });
    }

    if (
      normalizedSegments.length === 0 ||
      normalizedSegments.length > MAX_SPEAK_SEGMENTS ||
      totalChars > MAX_SPEAK_TOTAL_CHARS
    ) {
      res.status(400).json({ code: 'INVALID_SPEECH_REQUEST' });
      return;
    }

    try {
      const budget = await readBudgetFn();
      if (budget.estimatedUsd >= budget.monthlyBudgetUsd) {
        res.status(429).json({ code: 'VOICE_BUDGET_REACHED' });
        return;
      }
    } catch {
      res.status(503).json({ code: 'VOICE_UNAVAILABLE' });
      return;
    }

    const abortController = new AbortController();
    const onClose = () => abortController.abort(new Error('Client closed request'));
    req.on('close', onClose);

    try {
      const rendered: Array<{ language: 'en' | 'es'; model: string; audioBase64: string }> = [];
      for (const segment of normalizedSegments) {
        abortController.signal.throwIfAborted();
        const result = await synthesizeFn({
          text: segment.text,
          persona,
          language: segment.language,
          useAuditionAlternative,
          signal: abortController.signal,
        });
        rendered.push({
          language: result.language,
          model: result.model,
          audioBase64: result.audio.toString('base64'),
        });
      }
      res.json({
        persona,
        sampleRate: 24000,
        encoding: 'linear16',
        segments: rendered,
      });
    } catch (err) {
      if (abortController.signal.aborted) {
        return;
      }
      if (err instanceof VoiceBudgetExceeded) {
        res.status(429).json({ code: 'VOICE_BUDGET_REACHED' });
        return;
      }
      console.error('[voice/speak] synthesis failed:', err instanceof Error ? err.message : String(err));
      res.status(503).json({ code: 'VOICE_UNAVAILABLE' });
    } finally {
      req.off('close', onClose);
    }
  });

  router.get('/usage', requireAdmin, async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const budget = await readBudgetFn();
      res.json({ ...budget, capacity: getVoiceCapacityStats() });
    }
    catch { res.status(503).json({ code: 'VOICE_UNAVAILABLE' }); }
  });

  return router;
}

const router = createVoiceRouter();

export function attachVoiceStream(server: Server, allowedOrigins: string[]): void {
  const bridge = new WebSocketServer({ noServer: true, maxPayload: 16_384 });
  server.on('upgrade', (request, socket, head) => {
    if (request.url !== path) { socket.destroy(); return; }
    const origin = request.headers.origin;
    const protocol = request.headers['sec-websocket-protocol'];
    const token = protocol?.match(/^ti-voice\.([\w-]{32})$/)?.[1];
    const ticket = token ? tickets.get(token) : undefined;
    if (!origin || !allowedOrigins.includes(origin) || !ticket || ticket.origin !== origin ||
      ticket.expires <= Date.now() || ticket.session.active || !userStore.findById(ticket.session.userId)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    if (getActiveVoiceSessionCount() >= getMaxConcurrentVoiceSessions()) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    tickets.delete(token!);
    const { session } = ticket;
    session.active = true;
    bridge.handleUpgrade(request, socket, head, (connection) => {
      connection.once('close', () => {
        session.active = false;
        session.expires = Date.now() + 60_000;
      });
      startDeepgramVoiceSession(connection, session.history);
    });
  });
}

export default router;
