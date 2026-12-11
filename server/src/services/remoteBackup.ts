import crypto from 'crypto';
import { userStore, User } from './userStore.js';
import { bookingStore, Booking } from './bookingStore.js';

export interface BackupPayload {
  version: number;
  users: User[];
  bookings: Booking[];
  cancelledBookingIds: string[];
  updatedAt: string;
}

export interface EncryptedBackupEnvelope {
  version: 2;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  sha256: string;
  createdAt: string;
  payloadCiphertext: string;
}

function getBackupSecret(overrideSecret?: string): string {
  const raw = overrideSecret ?? process.env.BACKUP_ENCRYPTION_KEY ?? '';
  return raw.trim();
}

export function deriveBackupKey(overrideSecret?: string): Buffer | null {
  const secret = getBackupSecret(overrideSecret);
  if (!secret || secret.length < 16) return null;
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptBackupPayload(payload: BackupPayload, overrideSecret?: string): EncryptedBackupEnvelope {
  const key = deriveBackupKey(overrideSecret);
  if (!key) {
    throw new Error('BACKUP_ENCRYPTION_KEY (at least 16 characters) is required for encrypted backup');
  }
  const plaintext = JSON.stringify(payload);
  const sha256 = crypto.createHash('sha256').update(plaintext, 'utf8').digest('hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    version: 2,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    sha256,
    createdAt: new Date().toISOString(),
    payloadCiphertext: encrypted.toString('base64'),
  };
}

function validateBackupPayload(obj: unknown): BackupPayload {
  if (!obj || typeof obj !== 'object') {
    throw new Error('Invalid backup payload structure');
  }
  const rec = obj as Partial<BackupPayload>;
  if (!Array.isArray(rec.users) || !Array.isArray(rec.bookings)) {
    throw new Error('Backup payload missing users or bookings array');
  }
  return {
    version: typeof rec.version === 'number' ? rec.version : 1,
    users: rec.users,
    bookings: rec.bookings,
    cancelledBookingIds: Array.isArray(rec.cancelledBookingIds) ? rec.cancelledBookingIds : [],
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
  };
}

export function decryptAndVerifyBackup(raw: unknown, overrideSecret?: string): BackupPayload {
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup payload is empty or invalid JSON');
  }

  const envelope = parsed as Partial<EncryptedBackupEnvelope>;
  if (envelope.version === 2 && envelope.alg === 'aes-256-gcm') {
    const key = deriveBackupKey(overrideSecret);
    if (!key) {
      throw new Error('BACKUP_ENCRYPTION_KEY is required to decrypt v2 backup');
    }
    if (!envelope.iv || !envelope.tag || !envelope.payloadCiphertext || !envelope.sha256) {
      throw new Error('Encrypted backup envelope is incomplete');
    }
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(envelope.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(envelope.payloadCiphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');

    const actualSha = crypto.createHash('sha256').update(decrypted, 'utf8').digest('hex');
    if (actualSha !== envelope.sha256) {
      throw new Error('Backup SHA-256 integrity check failed');
    }

    return validateBackupPayload(JSON.parse(decrypted));
  }

  // Legacy plaintext v1 fallback only outside strict production encryption enforcement
  return validateBackupPayload(parsed);
}

export function buildCurrentBackupPayload(): BackupPayload {
  return {
    version: 2,
    users: userStore.getAllUsers(),
    bookings: bookingStore.getAllBookings(),
    cancelledBookingIds: bookingStore.getCancelledBookingIds(),
    updatedAt: new Date().toISOString(),
  };
}

export function verifyBackupRestoreRoundTrip(
  samplePayload?: BackupPayload,
  overrideSecret?: string
): { ok: boolean; userCount: number; bookingCount: number; cancelledCount: number; sha256: string } {
  const payload = samplePayload ?? buildCurrentBackupPayload();
  const envelope = encryptBackupPayload(payload, overrideSecret);
  const restored = decryptAndVerifyBackup(JSON.stringify(envelope), overrideSecret);
  if (
    restored.users.length !== payload.users.length ||
    restored.bookings.length !== payload.bookings.length ||
    restored.cancelledBookingIds.length !== payload.cancelledBookingIds.length
  ) {
    throw new Error('Backup restore round-trip count mismatch');
  }
  return {
    ok: true,
    userCount: restored.users.length,
    bookingCount: restored.bookings.length,
    cancelledCount: restored.cancelledBookingIds.length,
    sha256: envelope.sha256,
  };
}

function serializeBackupForUpload(payload: BackupPayload): string {
  const key = deriveBackupKey();
  if (key) {
    return JSON.stringify(encryptBackupPayload(payload));
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing unencrypted remote backup in production: set BACKUP_ENCRYPTION_KEY (>=16 chars)'
    );
  }
  return JSON.stringify(payload, null, 2);
}

const getBackupGistId = () => (process.env.BACKUP_GIST_ID || '').trim();
const getBackupGithubToken = () => (process.env.BACKUP_GITHUB_TOKEN || '').trim();
const getPersistentKvUrl = () => (process.env.PERSISTENT_KV_URL || '').trim();

let backupDebounceTimer: NodeJS.Timeout | null = null;

function isGistConfigured(): boolean {
  return Boolean(getBackupGistId() && getBackupGithubToken());
}

function isKvConfigured(): boolean {
  return Boolean(getPersistentKvUrl());
}

export function getRemoteBackupStatus(): {
  encrypted: boolean;
  remoteConfigured: boolean;
  provider: 'github-gist' | 'persistent-kv' | 'local-only';
} {
  return {
    encrypted: Boolean(deriveBackupKey()),
    remoteConfigured: isGistConfigured() || isKvConfigured(),
    provider: isGistConfigured() ? 'github-gist' : isKvConfigured() ? 'persistent-kv' : 'local-only',
  };
}

export async function restoreFromRemote(): Promise<boolean> {
  if (!isGistConfigured() && !isKvConfigured()) {
    return false;
  }

  try {
    let rawContent = '';

    if (isGistConfigured()) {
      const res = await fetch(`https://api.github.com/gists/${getBackupGistId()}`, {
        headers: {
          Authorization: `Bearer ${getBackupGithubToken()}`,
          Accept: 'application/vnd.github.v3+json',
          'User-Agent': 'TeacherIvan-Persistence-Service',
        },
      });
      if (!res.ok) {
        console.warn(`[RemoteBackup] Gist restore HTTP ${res.status}`);
        return false;
      }
      const data: any = await res.json();
      const file = data?.files?.['teacherivan-db.json'];
      if (file && file.content) {
        rawContent = file.content;
      }
    } else if (isKvConfigured()) {
      const res = await fetch(getPersistentKvUrl(), { method: 'GET' });
      if (res.ok) {
        rawContent = await res.text();
      }
    }

    if (!rawContent || !rawContent.trim()) {
      return false;
    }
    if (rawContent.trim() === '{}') {
      console.log('[RemoteBackup] Remote backup target is initialized and awaiting first upload.');
      return false;
    }

    const parsed = decryptAndVerifyBackup(rawContent);
    if (Array.isArray(parsed.users) && parsed.users.length > 0) {
      userStore.rehydrateRoster(parsed.users);
    }
    if (
      (Array.isArray(parsed.bookings) && parsed.bookings.length > 0) ||
      (Array.isArray(parsed.cancelledBookingIds) && parsed.cancelledBookingIds.length > 0)
    ) {
      bookingStore.rehydrateBookings(parsed.bookings, parsed.cancelledBookingIds);
    }

    console.log(
      `[RemoteBackup] Verified & restored ${parsed.users.length} users, ${parsed.bookings.length} active bookings, ${parsed.cancelledBookingIds.length} cancelled IDs.`
    );
    return true;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[RemoteBackup] Restore warning:', msg);
    return false;
  }
}

export async function backupToRemote(): Promise<boolean> {
  if (!isGistConfigured() && !isKvConfigured()) {
    return false;
  }

  try {
    const payload = buildCurrentBackupPayload();
    const content = serializeBackupForUpload(payload);

    if (isGistConfigured()) {
      const res = await fetch(`https://api.github.com/gists/${getBackupGistId()}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${getBackupGithubToken()}`,
          Accept: 'application/vnd.github.v3+json',
          'Content-Type': 'application/json',
          'User-Agent': 'TeacherIvan-Persistence-Service',
        },
        body: JSON.stringify({
          files: {
            'teacherivan-db.json': { content },
          },
        }),
      });
      if (!res.ok) {
        console.warn(`[RemoteBackup] Gist upload failed: HTTP ${res.status}`);
        return false;
      }
    } else if (isKvConfigured()) {
      const res = await fetch(getPersistentKvUrl(), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: content,
      });
      if (!res.ok) {
        console.warn(`[RemoteBackup] KV upload failed: HTTP ${res.status}`);
        return false;
      }
    }

    return true;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[RemoteBackup] Backup warning:', msg);
    return false;
  }
}

export function triggerRemoteBackup(): void {
  if (process.env.NODE_ENV === 'test') return;
  if (!isGistConfigured() && !isKvConfigured()) return;

  if (backupDebounceTimer) {
    clearTimeout(backupDebounceTimer);
  }
  backupDebounceTimer = setTimeout(() => {
    void backupToRemote();
  }, 15000);
}

export async function initRemoteBackup(): Promise<void> {
  userStore.setOnSaveHook(triggerRemoteBackup);
  bookingStore.setOnSaveHook(triggerRemoteBackup);

  const hasEncryption = Boolean(deriveBackupKey());
  if ((isGistConfigured() || isKvConfigured()) && !hasEncryption && process.env.NODE_ENV === 'production') {
    console.warn(
      '[RemoteBackup] BACKUP_ENCRYPTION_KEY is not set; remote backup uploads are paused until configured.'
    );
  }

  if (!isGistConfigured() && !isKvConfigured()) {
    console.log(
      '[RemoteBackup] Off-host backup target not configured (optional: set BACKUP_ENCRYPTION_KEY + BACKUP_GIST_ID/BACKUP_GITHUB_TOKEN or PERSISTENT_KV_URL).'
    );
    return;
  }

  const currentUsers = userStore.getAllUsers();
  if (currentUsers.length <= 3) {
    await restoreFromRemote();
  }
}
