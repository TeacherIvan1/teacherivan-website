import { randomBytes } from 'node:crypto';
import { Server } from 'node:http';
import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { WebSocketServer } from 'ws';
import { AuthenticatedRequest, optionalAuth, requireAdmin } from '../middleware/auth.js';
import { userStore } from '../services/userStore.js';
import { startDeepgramVoiceSession, getVoiceRuntimeMetrics } from '../services/deepgramVoiceService.js';
import { readVoiceBudget } from '../services/voiceBudget.js';

const router = Router();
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

router.post('/session', optionalAuth, voiceSessionLimiter, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'no-store');
  if (!process.env.DEEPGRAM_API_KEY?.trim() || !req.user) { res.sendStatus(204); return; }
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
    const budget = await readVoiceBudget();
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

router.get('/usage', requireAdmin, async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const budget = await readVoiceBudget();
    res.json({ ...budget, capacity: getVoiceCapacityStats() });
  }
  catch { res.status(503).json({ code: 'VOICE_UNAVAILABLE' }); }
});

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
