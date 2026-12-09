import { randomBytes } from 'node:crypto';
import { Server } from 'node:http';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { WebSocketServer } from 'ws';
import { AuthenticatedRequest, optionalAuth, requireAdmin } from '../middleware/auth.js';
import { userStore } from '../services/userStore.js';
import { startDeepgramVoiceSession } from '../services/deepgramVoiceService.js';
import { readVoiceBudget } from '../services/voiceBudget.js';

const router = Router();
const path = '/api/voice/stream';
const randomId = () => randomBytes(24).toString('base64url');
const ticketLifetime = 30_000;
type History = Parameters<typeof startDeepgramVoiceSession>[1];
type Session = { id: string; userId: string; active: boolean; expires: number; history: History };
const sessions = new Map<string, Session>();
const tickets = new Map<string, { origin: string; session: Session; expires: number }>();

router.post('/session', rateLimit({ windowMs: 60_000, limit: 30 }), optionalAuth, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'no-store');
  if (!process.env.DEEPGRAM_API_KEY?.trim() || !req.user) { res.sendStatus(204); return; }
  const origin = req.get('Origin');
  if (!origin || req.get('X-AI-Consent') !== 'teacher-ivan-ai-v2') { res.sendStatus(403); return; }
  const now = Date.now();
  for (const [id, ticket] of tickets) if (ticket.expires <= now) tickets.delete(id);
  for (const [id, session] of sessions) if (!session.active && session.expires <= now) sessions.delete(id);
  const user = req.user;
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
  try { res.json(await readVoiceBudget()); }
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
