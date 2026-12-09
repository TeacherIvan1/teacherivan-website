import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encryptBackupPayload,
  decryptAndVerifyBackup,
  verifyBackupRestoreRoundTrip,
  type BackupPayload,
} from './remoteBackup.js';

const SAMPLE_PAYLOAD: BackupPayload = {
  version: 2,
  users: [
    {
      id: 'usr_test_1',
      username: 'elena',
      fullName: 'Elena Vargas',
      email: 'elena@example.com',
      dateOfBirth: '1997-04-11',
      country: 'Bolivia',
      authProvider: 'email',
      role: 'student',
      plan: 'pro',
      createdAt: '2026-12-01T10:00:00.000Z',
    },
  ],
  bookings: [],
  cancelledBookingIds: ['bk_cancelled_1'],
  updatedAt: '2026-12-09T12:00:00.000Z',
};

test('remoteBackup - AES-256-GCM encrypt, SHA-256 verify, and restore round-trip', () => {
  const secret = 'launch-backup-encryption-secret-32chars';
  const envelope = encryptBackupPayload(SAMPLE_PAYLOAD, secret);

  assert.equal(envelope.version, 2);
  assert.equal(envelope.alg, 'aes-256-gcm');
  assert.ok(envelope.payloadCiphertext.length > 20);
  assert.equal(envelope.payloadCiphertext.includes('elena@example.com'), false);

  const restored = decryptAndVerifyBackup(envelope, secret);
  assert.equal(restored.users.length, 1);
  assert.equal(restored.users[0].email, 'elena@example.com');
  assert.deepEqual(restored.cancelledBookingIds, ['bk_cancelled_1']);

  const roundTrip = verifyBackupRestoreRoundTrip(SAMPLE_PAYLOAD, secret);
  assert.equal(roundTrip.ok, true);
  assert.equal(roundTrip.userCount, 1);
  assert.equal(roundTrip.cancelledCount, 1);
});

test('remoteBackup - rejects tampered ciphertext or wrong decryption key', () => {
  const secret = 'launch-backup-encryption-secret-32chars';
  const envelope = encryptBackupPayload(SAMPLE_PAYLOAD, secret);

  // Wrong key fails GCM auth tag verification
  assert.throws(() => decryptAndVerifyBackup(envelope, 'wrong-key-1234567890'));

  // Tampered SHA-256 checksum fails verification
  assert.throws(() =>
    decryptAndVerifyBackup({ ...envelope, sha256: '0'.repeat(64) }, secret)
  );
});
