import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

export interface PasswordResetRecord {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  expiresAt: number;
  used: boolean;
  createdAt: string;
  usedAt?: string;
}

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export class PasswordResetService {
  private dataFilePath: string;
  private records: PasswordResetRecord[] = [];

  constructor(customPath?: string) {
    const isTestEnv =
      process.env.NODE_ENV === 'test' ||
      Boolean(process.env.VITEST) ||
      Boolean(process.env.JEST_WORKER_ID);

    if (customPath) {
      this.dataFilePath = customPath;
    } else if (process.env.USER_DATA_DIR) {
      const dataDir = path.resolve(process.env.USER_DATA_DIR);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.dataFilePath = path.join(dataDir, 'password-resets.json');
    } else if (isTestEnv) {
      const testDir = path.join(os.tmpdir(), 'teacherivan-test-data');
      if (!fs.existsSync(testDir)) {
        fs.mkdirSync(testDir, { recursive: true });
      }
      this.dataFilePath = path.join(testDir, `password-resets-${process.pid}.json`);
    } else {
      const dataDir = path.resolve(__dirname, '../../data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.dataFilePath = path.join(dataDir, 'password-resets.json');
    }

    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(this.dataFilePath)) {
        const raw = fs.readFileSync(this.dataFilePath, 'utf8');
        if (raw.trim()) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.records = parsed;
          }
        }
      }
    } catch (err) {
      console.error('[PasswordResetService] Failed loading reset records:', err);
      this.records = [];
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.dataFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      // Prune very old records (> 7 days) to keep disk tidy
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const compacted = this.records.filter((r) => r.expiresAt > cutoff);
      this.records = compacted;

      const tmpPath = `${this.dataFilePath}.${Date.now()}.${crypto.randomBytes(3).toString('hex')}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(compacted, null, 2), 'utf8');
      try {
        fs.renameSync(tmpPath, this.dataFilePath);
      } catch (renameErr: unknown) {
        const code = (renameErr as NodeJS.ErrnoException)?.code;
        if (code === 'EPERM' || code === 'EBUSY') {
          fs.copyFileSync(tmpPath, this.dataFilePath);
          try {
            fs.unlinkSync(tmpPath);
          } catch {}
        } else {
          throw renameErr;
        }
      }
    } catch (err) {
      console.error('[PasswordResetService] Failed saving reset records:', err);
    }
  }

  /**
   * Creates a cryptographically random, single-use, 1-hour reset token.
   * Only the SHA-256 hash is stored on disk. Prior unused tokens for this user are invalidated.
   */
  public createResetToken(
    userId: string,
    email: string,
    ttlMs: number = PASSWORD_RESET_TTL_MS
  ): { rawToken: string; expiresAt: number } {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const now = Date.now();
    const expiresAt = now + ttlMs;

    // Invalidate prior unused tokens for the same userId
    for (const rec of this.records) {
      if (rec.userId === userId && !rec.used) {
        rec.used = true;
        rec.usedAt = new Date(now).toISOString();
      }
    }

    this.records.push({
      id: `rst_${now}_${crypto.randomBytes(4).toString('hex')}`,
      userId,
      email: email.trim().toLowerCase(),
      tokenHash,
      expiresAt,
      used: false,
      createdAt: new Date(now).toISOString(),
    });

    this.saveToDisk();
    return { rawToken, expiresAt };
  }

  /**
   * Validates and consumes a raw reset token using constant-time hash comparison.
   */
  public consumeResetToken(rawToken: string): {
    valid: boolean;
    userId?: string;
    email?: string;
    error?: string;
  } {
    const cleanToken = (rawToken || '').trim();
    if (!cleanToken) {
      return { valid: false, error: 'Reset token is required.' };
    }

    const incomingHash = hashResetToken(cleanToken);
    const incomingBuf = Buffer.from(incomingHash, 'hex');

    const match = this.records.find((rec) => {
      if (!rec.tokenHash || rec.tokenHash.length !== incomingHash.length) return false;
      const storedBuf = Buffer.from(rec.tokenHash, 'hex');
      return storedBuf.length === incomingBuf.length && crypto.timingSafeEqual(storedBuf, incomingBuf);
    });

    if (!match) {
      return { valid: false, error: 'Invalid or unknown password reset token.' };
    }

    if (match.used) {
      return { valid: false, error: 'This password reset token has already been used.' };
    }

    if (Date.now() > match.expiresAt) {
      match.used = true;
      this.saveToDisk();
      return { valid: false, error: 'This password reset token has expired. Please request a new one.' };
    }

    match.used = true;
    match.usedAt = new Date().toISOString();
    this.saveToDisk();

    return {
      valid: true,
      userId: match.userId,
      email: match.email,
    };
  }
}

export const passwordResetService = new PasswordResetService();
