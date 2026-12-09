import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { googleDbService } from './googleDbService.js';

export type VoiceUsage = { month: string; sttSeconds: number; ttsCharacters: number; costMicros: number };
const defaultFile = fileURLToPath(new URL('../../data/voice-usage.json', import.meta.url));
const localFile = () => process.env.VOICE_USAGE_PATH || defaultFile;
const empty = (month: string): VoiceUsage => ({ month, sttSeconds: 0, ttsCharacters: 0, costMicros: 0 });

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

export function reserveVoiceUsage(seconds: number, chars: number): Promise<VoiceUsage> {
  const operation = pending.then(async () => {
    if (![seconds, chars].every((n) => Number.isSafeInteger(n) && n >= 0)) throw new Error('Invalid voice reservation');
    const month = voiceMonth();
    const charge = voiceCharge(seconds, chars);
    const cap = budgetMicros();
    if (charge > cap) throw new VoiceBudgetExceeded();
    let total: VoiceUsage;
    if (process.env.NODE_ENV === 'production') {
      const previous = await googleDbService.readVoiceUsageRows();
      if (fromRows(month, previous).costMicros + charge > cap) throw new VoiceBudgetExceeded();
      const rows = await googleDbService.appendVoiceUsageRow([month, seconds, chars, charge]);
      total = fromRows(month, rows);
      if (total.costMicros > cap) throw new VoiceBudgetExceeded();
      // Sheets is authoritative in Render. The local file mirrors it when writable.
      try { writeLocal({ ...readLocal(), [month]: total }); } catch { /* optional mirror */ }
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
    ? fromRows(month, await googleDbService.readVoiceUsageRows())
    : readLocal()[month] ?? empty(month);
  const monthlyBudgetUsd = budgetMicros() / 1_000_000;
  const estimatedUsd = usage.costMicros / 1_000_000;
  return { ...usage, estimatedUsd, monthlyBudgetUsd, warning: estimatedUsd >= monthlyBudgetUsd * 0.8 };
}
