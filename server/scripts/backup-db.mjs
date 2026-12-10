#!/usr/bin/env node
/**
 * Encrypted database backup and restore-verification CLI for Teacher Ivan.
 * Uses AES-256-GCM + SHA-256 integrity checks from server/src/services/remoteBackup.ts.
 *
 * Usage:
 *   npm run db:verify-backup               # Round-trip encrypt/decrypt integrity check
 *   npm run db:backup                      # Write encrypted backup to server/backups/ (gitignored)
 *   npm run db:backup -w server -- --upload # Also push encrypted backup to configured remote target
 */
import '../src/config/env.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  backupToRemote,
  buildCurrentBackupPayload,
  decryptAndVerifyBackup,
  deriveBackupKey,
  encryptBackupPayload,
  getRemoteBackupStatus,
  verifyBackupRestoreRoundTrip,
} from '../src/services/remoteBackup.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const verifyOnly = process.argv.includes('--verify-only');
const upload = process.argv.includes('--upload');

async function main() {
  const payload = buildCurrentBackupPayload();
  const hasConfiguredKey = Boolean(deriveBackupKey());
  const remoteStatus = getRemoteBackupStatus();

  if (verifyOnly) {
    const keyOverride = hasConfiguredKey ? undefined : crypto.randomBytes(24).toString('hex');
    const summary = verifyBackupRestoreRoundTrip(payload, keyOverride);
    console.log(
      `[db:verify-backup] PASSED (users=${summary.userCount}, bookings=${summary.bookingCount}, cancelled=${summary.cancelledCount}, sha256=${summary.sha256.slice(0, 12)}..., envKey=${hasConfiguredKey ? 'configured' : 'ephemeral-test'})`
    );
    return;
  }

  if (!hasConfiguredKey) {
    console.error('[db:backup] ERROR: Set BACKUP_ENCRYPTION_KEY (>= 16 characters) in server/.env or environment before writing a backup snapshot.');
    process.exit(1);
  }

  const envelope = encryptBackupPayload(payload);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupDir = path.resolve(__dirname, '../backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const targetFile = path.join(backupDir, `teacherivan-backup-${stamp}.enc.json`);
  const tmpFile = `${targetFile}.tmp`;

  fs.writeFileSync(tmpFile, JSON.stringify(envelope, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, targetFile);

  const restored = decryptAndVerifyBackup(fs.readFileSync(targetFile, 'utf8'));
  console.log(
    `[db:backup] Encrypted snapshot verified at ${targetFile} (users=${restored.users.length}, bookings=${restored.bookings.length}, sha256=${envelope.sha256.slice(0, 12)}...)`
  );

  if (upload) {
    if (!remoteStatus.remoteConfigured) {
      console.log('[db:backup] Remote upload skipped: set BACKUP_GIST_ID + BACKUP_GITHUB_TOKEN or PERSISTENT_KV_URL to enable off-host sync.');
      return;
    }
    const ok = await backupToRemote();
    if (!ok) {
      console.error(`[db:backup] Off-host backup upload failed (${remoteStatus.provider}).`);
      process.exit(1);
    }
    console.log(`[db:backup] Off-host encrypted backup synced (${remoteStatus.provider}).`);
  }
}

main().catch((err) => {
  console.error('[db:backup] Fatal error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
