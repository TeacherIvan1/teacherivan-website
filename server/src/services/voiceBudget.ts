import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { googleDbService } from './googleDbService.js';

export type VoiceUsage = { month: string; sttSeconds: number; ttsCharacters: number; costMicros: number };
const defaultFile = fileURLToPath(new URL('../../data/voice-usage.json', import.meta.url));
const localFile = () => process.env.VOICE_USAGE_PATH || defaultFile;
const empty = (month: string): VoiceUsage => ({ month, sttSeconds: 0, ttsCharacters: 0, costMicros: 0 });
const SHEETS_TIMEOUT_MS = 8000;
const PROD_CACHE_TTL_MS = 60_000;
const PROD_FLUSH_DELAY_MS = 5000;

export function voiceMonth(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}

function budgetMicros(): number {
  const budget = Number(process.env.VOICE_MONTHLY_BUDGET_USD ?? '10');
  if (!Number.isFinite(budget) || budget < 0 || budget > 10000) throw new Error('Invalid voice budget');
  return Math.floor(budget * 1_000_000);
}

export function voiceCharge(seconds: number, chars: number): number {
  // Conservative Nova-3 English list tariff ($0.0077/min) and Aura-2 ($0.030/1k).
  return Math.ceil(seconds * 7700 / 60) + chars * 30;
}

export class VoiceBudgetExceeded extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function readLocal(): Record<string, VoiceUsage> {
  const file = localFile();
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeLocal(rows: Record<string, VoiceUsage>): void {
  const file = localFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(rows, null, 2), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

function fromRows(month: string, rows: unknown[][]): VoiceUsage {
  return rows.reduce<VoiceUsage>((total, row) => {
    if (row[0] !== month) return total;
    const amounts = row.slice(1, 4).map(Number);
    if (amounts.length !== 3 || amounts.some((n) => !Number.isSafeInteger(n) || n < 0) ||
      amounts[2] !== voiceCharge(amounts[0], amounts[1])) {
      throw new Error('Invalid voice usage ledger');
    }
    total.sttSeconds += amounts[0];
    total.ttsCharacters += amounts[1];
    total.costMicros += amounts[2];
    return total;
  }, empty(month));
}

let pending: Promise<unknown> = Promise.resolve();
let prodCache: { month: string; usage: VoiceUsage; hydratedAt: number } | null = null;
let unflushedSeconds = 0;
let unflushedChars = 0;
let unflushedMonth = '';
let flushTimer: NodeJS.Timeout | null = null;

async function hydrateProdUsage(month: string, force = false): Promise<VoiceUsage> {
  if (prodCache && prodCache.month !== month) {
    prodCache = null;
  }
  if (!force && prodCache && Date.now() - prodCache.hydratedAt < PROD_CACHE_TTL_MS) {
    return prodCache.usage;
  }
  try {
    const rows = await withTimeout(googleDbService.readVoiceUsageRows(), SHEETS_TIMEOUT_MS, 'readVoiceUsageRows');
    const persisted = fromRows(month, rows);
    const pendingSec = unflushedMonth === month ? unflushedSeconds : 0;
    const pendingChars = unflushedMonth === month ? unflushedChars : 0;
    const usage: VoiceUsage = {
      month,
      sttSeconds: persisted.sttSeconds + pendingSec,
      ttsCharacters: persisted.ttsCharacters + pendingChars,
      costMicros: persisted.costMicros + voiceCharge(pendingSec, pendingChars),
    };
    prodCache = { month, usage, hydratedAt: Date.now() };
    return usage;
  } catch (err) {
    if (prodCache && prodCache.month === month) {
      console.warn('[VoiceBudget] Sheets read warning (using cached ledger):', err instanceof Error ? err.message : String(err));
      return prodCache.usage;
    }
    throw err;
  }
}

async function mirrorLocalAsync(month: string, total: VoiceUsage): Promise<void> {
  try {
    const file = localFile();
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    let rows: Record<string, VoiceUsage> = {};
    try {
      rows = JSON.parse(await fs.promises.readFile(file, 'utf8'));
    } catch {
      rows = {};
    }
    const tmp = `${file}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify({ ...rows, [month]: total }, null, 2), { mode: 0o600 });
    await fs.promises.rename(tmp, file);
  } catch {
    /* optional local mirror */
  }
}

async function flushProdVoiceUsage(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (unflushedSeconds === 0 && unflushedChars === 0) return;

  const sec = unflushedSeconds;
  const chars = unflushedChars;
  const month = unflushedMonth || voiceMonth();
  unflushedSeconds = 0;
  unflushedChars = 0;

  try {
    const charge = voiceCharge(sec, chars);
    const rows = await withTimeout(
      googleDbService.appendVoiceUsageRow([month, sec, chars, charge]),
      SHEETS_TIMEOUT_MS,
      'appendVoiceUsageRow'
    );
    const persisted = fromRows(month, rows);
    const extraSec = unflushedMonth === month ? unflushedSeconds : 0;
    const extraChars = unflushedMonth === month ? unflushedChars : 0;
    prodCache = {
      month,
      usage: {
        month,
        sttSeconds: persisted.sttSeconds + extraSec,
        ttsCharacters: persisted.ttsCharacters + extraChars,
        costMicros: persisted.costMicros + voiceCharge(extraSec, extraChars),
      },
      hydratedAt: Date.now(),
    };
    void mirrorLocalAsync(month, prodCache.usage);
  } catch (err) {
    unflushedSeconds += sec;
    unflushedChars += chars;
    unflushedMonth = month;
    console.warn('[VoiceBudget] Sheets flush warning:', err instanceof Error ? err.message : String(err));
  }
}

function scheduleProdFlush(delayMs: number): void {
  if (delayMs <= 0) {
    void flushProdVoiceUsage();
    return;
  }
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushProdVoiceUsage();
  }, delayMs);
  flushTimer.unref?.();
}

export function reserveVoiceUsage(seconds: number, chars: number): Promise<VoiceUsage> {
  const operation = pending.then(async () => {
    if (![seconds, chars].every((n) => Number.isSafeInteger(n) && n >= 0)) throw new Error('Invalid voice reservation');
    const month = voiceMonth();
    const charge = voiceCharge(seconds, chars);
    const cap = budgetMicros();
    if (charge > cap) throw new VoiceBudgetExceeded();
    let total: VoiceUsage;
    if (process.env.NODE_ENV === 'production') {
      const current = await hydrateProdUsage(month);
      if (current.costMicros + charge > cap) throw new VoiceBudgetExceeded();
      total = {
        month,
        sttSeconds: current.sttSeconds + seconds,
        ttsCharacters: current.ttsCharacters + chars,
        costMicros: current.costMicros + charge,
      };
      prodCache = { month, usage: total, hydratedAt: prodCache?.hydratedAt ?? Date.now() };
      if (unflushedMonth && unflushedMonth !== month) {
        await flushProdVoiceUsage();
      }
      unflushedMonth = month;
      unflushedSeconds += seconds;
      unflushedChars += chars;
      scheduleProdFlush(total.costMicros >= cap * 0.8 ? 0 : PROD_FLUSH_DELAY_MS);
    } else {
      const rows = readLocal();
      total = { ...empty(month), ...rows[month] };
      if (!Number.isSafeInteger(total.costMicros) || total.costMicros < 0) throw new Error('Invalid local voice ledger');
      if (total.costMicros + charge > cap) throw new VoiceBudgetExceeded();
      total.sttSeconds += seconds;
      total.ttsCharacters += chars;
      total.costMicros += charge;
      writeLocal({ ...rows, [month]: total });
    }
    return total;
  });
  pending = operation.catch(() => {});
  return operation;
}

export async function readVoiceBudget() {
  const month = voiceMonth();
  const usage = process.env.NODE_ENV === 'production'
    ? await hydrateProdUsage(month)
    : readLocal()[month] ?? empty(month);
  const monthlyBudgetUsd = budgetMicros() / 1_000_000;
  const estimatedUsd = usage.costMicros / 1_000_000;
  return { ...usage, estimatedUsd, monthlyBudgetUsd, warning: estimatedUsd >= monthlyBudgetUsd * 0.8 };
}
