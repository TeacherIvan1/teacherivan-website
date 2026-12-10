import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { UserStore, hashPassword, isScryptHash, verifyPassword } from './userStore.js';

test('UserStore - registration, upsert and retrieval', (t) => {
  const tmpPath = path.join(process.cwd(), `test_users_${Date.now()}.json`);
  const store = new UserStore(tmpPath);

  t.after(() => {
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
  });

  // 1. Initial state (Admin auto-seeded)
  assert.equal(store.getAllUsers().length, 1);
  const admin = store.getAllUsers()[0];
  assert.equal(admin.role, 'admin');
  assert.equal(admin.profileCompleted, true);

  // Verify Admin credentials
  assert.equal(store.verifyAdminCredentials('ivan@teacherivan.com', 'IvanAdmin2026!'), true);
  assert.equal(store.verifyAdminCredentials('ivan@teacherivan.com', 'wrongpassword'), false);
  assert.equal(store.verifyAdminCredentials('student@example.com', 'IvanAdmin2026!'), false);

  // 2. Upsert new email user
  const user1 = store.upsertUser({
    fullName: 'Maria Rodriguez',
    email: 'maria@example.com',
    dateOfBirth: '1998-05-14',
    country: 'Bolivia',
    authProvider: 'email',
  });

  assert.ok(user1.id.startsWith('usr_'));
  assert.equal(user1.fullName, 'Maria Rodriguez');
  assert.equal(user1.email, 'maria@example.com');
  assert.equal(user1.country, 'Bolivia');
  assert.equal(user1.dateOfBirth, '1998-05-14');
  assert.equal(user1.role, 'student');
  assert.equal(user1.profileCompleted, false);

  // 3. Find by email
  const found = store.findByEmail('MARIA@example.com');
  assert.ok(found);
  assert.equal(found?.id, user1.id);

  // 4. Update Profile & Learning Goals
  const updatedProfile = store.updateUserProfile(
    { email: 'maria@example.com' },
    {
      learningGoals: {
        targetLevel: 'B2',
        primaryGoal: 'Tech & Job Interviews',
        focusSkill: 'Speaking Fluency & Pronunciation',
        personalObjective: 'Ace senior software engineer interview in English',
      },
      cefrLevel: 'B2',
    }
  );
  assert.ok(updatedProfile);
  assert.equal(updatedProfile?.profileCompleted, true);
  assert.equal(updatedProfile?.learningGoals?.primaryGoal, 'Tech & Job Interviews');

  // 5. Upsert existing user (update CEFR level and score)
  const updated = store.upsertUser({
    fullName: 'Maria Rodriguez Updated',
    email: 'maria@example.com',
    cefrLevel: 'B2',
    lastScore: 82,
  });

  assert.equal(updated.id, user1.id);
  assert.equal(updated.fullName, 'Maria Rodriguez Updated');
  assert.equal(updated.cefrLevel, 'B2');
  assert.equal(updated.lastScore, 82);
  assert.equal(updated.country, 'Bolivia'); // Preserved

  // 6. Google user with incomplete profile
  const googleUser = store.upsertUser({
    fullName: 'Carlos Google',
    email: 'carlos@gmail.com',
    authProvider: 'google',
  });
  assert.equal(googleUser.authProvider, 'google');
  assert.equal(googleUser.dateOfBirth, '');
  assert.equal(googleUser.country, '');

  // 7. Complete Google user profile
  const completedGoogleUser = store.upsertUser({
    fullName: 'Carlos Gomez',
    email: 'carlos@gmail.com',
    dateOfBirth: '1995-10-20',
    country: 'Mexico',
  });
  assert.equal(completedGoogleUser.id, googleUser.id);
  assert.equal(completedGoogleUser.country, 'Mexico');
  assert.equal(completedGoogleUser.dateOfBirth, '1995-10-20');

  // 8. Verify session token creation and verification
  const token = store.createSessionToken(user1.id);
  assert.ok(typeof token === 'string' && token.length > 20);
  const tokenPayload = store.verifySessionToken(token);
  assert.equal(tokenPayload?.userId, user1.id);
  assert.equal(tokenPayload?.role, 'student');

  // 9. Verify total users (Admin + Maria + Carlos = 3)
  assert.equal(store.getAllUsers().length, 3);

  // 10. Default plan for new student is 'free' with 5 sessions/day and 0 classes/week
  assert.equal(user1.plan, 'free');
  assert.equal(user1.maxDailySessions, 5);
  assert.equal(user1.maxWeeklyClasses, 0);

  // 11. Admin updates student plan to 'essential' (0 class/wk, 10 sessions/day)
  const updatedToEssential = store.updateUserPlan(user1.id, 'essential');
  assert.ok(updatedToEssential);
  assert.equal(updatedToEssential?.plan, 'essential');
  assert.equal(updatedToEssential?.maxWeeklyClasses, 0);
  assert.equal(updatedToEssential?.maxDailySessions, 10);

  // 12. Quota check & increment
  const q1 = store.checkAndIncrementDailyQuota(user1.id);
  assert.equal(q1.allowed, true);
  assert.equal(q1.quota.used, 1);
  assert.equal(q1.quota.max, 10);

  // 13. Update to 'pro' (unlimited simulator: max -1, 3 classes/wk)
  const updatedToPro = store.updateUserPlan(user1.id, 'pro');
  assert.equal(updatedToPro?.plan, 'pro');
  assert.equal(updatedToPro?.maxDailySessions, -1);
  assert.equal(updatedToPro?.maxWeeklyClasses, 3);

  // 14. Username and Password Authentication Tests
  assert.equal(admin.username, 'ivan');
  const foundAdminByUsername = store.findByUsername('ivan');
  assert.equal(foundAdminByUsername?.email, 'ivan@teacherivan.com');
  const foundAdminByAlias = store.findByUsername('teacherivan');
  assert.equal(foundAdminByAlias?.email, 'ivan@teacherivan.com');

  // Admin login via username
  const adminAuth = store.verifyUserCredentials('ivan', 'IvanAdmin2026!');
  assert.equal(adminAuth.success, true);
  assert.equal(adminAuth.user?.role, 'admin');

  // Student username assignment and login
  const studentUser = store.upsertUser({
    fullName: 'David Smith',
    username: 'davidsmith',
    password: 'DavidPassword123!',
    email: 'david@example.com',
    phoneNumber: '+591 70001122',
    dateOfBirth: '1996-03-22',
    country: 'Bolivia',
  });
  assert.equal(studentUser.username, 'davidsmith');

  const davidAuth = store.verifyUserCredentials('davidsmith', 'DavidPassword123!');
  assert.equal(davidAuth.success, true);
  assert.equal(davidAuth.user?.id, studentUser.id);

  const davidWrongAuth = store.verifyUserCredentials('davidsmith', 'WrongPass!');
  assert.equal(davidWrongAuth.success, false);

  // Reject duplicate username
  assert.throws(() => {
    store.upsertUser({
      fullName: 'David Impostor',
      username: 'davidsmith',
      email: 'impostor@example.com',
    });
  }, /already taken/);

  // Password Recovery Flow
  // 1. Fail if verification contact does not match
  const badRecovery = store.recoverPassword('davidsmith', 'wrongcontact@example.com', 'NewPassword999!');
  assert.equal(badRecovery.success, false);

  // 2. Succeed when email matches
  const goodEmailRecovery = store.recoverPassword('davidsmith', 'david@example.com', 'NewPassword999!');
  assert.equal(goodEmailRecovery.success, true);

  // Verify new password works
  const davidNewAuth = store.verifyUserCredentials('davidsmith', 'NewPassword999!');
  assert.equal(davidNewAuth.success, true);

  // 3. Succeed when phone number matches
  const goodPhoneRecovery = store.recoverPassword('davidsmith', '+591 70001122', 'FinalSecretPass888!');
  assert.equal(goodPhoneRecovery.success, true);

  const davidFinalAuth = store.verifyUserCredentials('davidsmith', 'FinalSecretPass888!');
  assert.equal(davidFinalAuth.success, true);
});

test('UserStore - Plan approval notification, server-authoritative sync protection, and roster rehydration', (t) => {
  const tmpPath = path.join(process.cwd(), `test_users_plan_${Date.now()}.json`);
  const store = new UserStore(tmpPath);

  t.after(() => {
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
  });

  // 1. Create a student with initial free plan
  const student = store.upsertUser({
    fullName: 'Laura Ledezma',
    username: 'laura',
    email: 'laura@example.com',
    phoneNumber: '+591 71234567',
    dateOfBirth: '1995-04-10',
    country: 'Bolivia',
    plan: 'free',
  });
  assert.equal(student.plan, 'free');
  assert.equal(student.planNotificationPending, false);

  // 2. Teacher Ivan approves student plan to 'pro'
  const approved = store.updateUserPlan(student.id, 'pro');
  assert.ok(approved);
  assert.equal(approved.plan, 'pro');
  assert.equal(approved.planNotificationPending, true);
  assert.ok(approved.planUpdatedAt);

  // 3. Server-authoritative sync protection on /api/auth/sync:
  // When student sends their cached localStorage user object with plan: 'free',
  // server must NEVER overwrite their approved 'pro' plan!
  const synced = store.syncClientUser({
    id: student.id,
    email: 'laura@example.com',
    fullName: 'Laura Ledezma Updated',
    plan: 'free', // Stale cached client plan
  });
  assert.equal(synced.plan, 'pro');
  assert.equal(synced.planNotificationPending, true);
  assert.equal(synced.fullName, 'Laura Ledezma Updated');

  // 4. Student acknowledges notification pop-up
  const acked = store.ackPlanNotification(student.id);
  assert.ok(acked);
  assert.equal(acked.planNotificationPending, false);

  // 5. Ephemeral-safe Self-Healing:
  // Simulate returning student when user is missing from server (e.g. Render restart)
  const missingEmail = 'newreturning@example.com';
  const selfHealed = store.syncClientUser({
    id: 'usr_returning_123',
    email: missingEmail,
    username: 'returningstudent',
    fullName: 'Returning Student',
    phoneNumber: '+591 79998888',
    dateOfBirth: '1999-09-09',
    country: 'Bolivia',
    plan: 'essential',
    planUpdatedAt: '2026-10-22T10:00:00.000Z',
    planNotificationPending: false,
    learningGoals: {
      targetLevel: 'B1',
      primaryGoal: 'Tech & Job Interviews',
      focusSkill: 'Speaking Fluency & Pronunciation',
      personalObjective: 'Self heal test',
    },
  });
  assert.equal(selfHealed.id, 'usr_returning_123');
  assert.equal(selfHealed.plan, 'essential');
  assert.equal(store.findByEmail(missingEmail)?.fullName, 'Returning Student');

  // 6. Admin Roster Vault Rehydration
  const vaultedUsers = [
    {
      id: 'usr_vault_1',
      username: 'vaultedstudent',
      fullName: 'Vaulted Student',
      email: 'vaulted@example.com',
      dateOfBirth: '1992-01-01',
      country: 'Bolivia',
      authProvider: 'email' as const,
      plan: 'pro' as const,
      planUpdatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    },
  ];
  const rehydrated = store.rehydrateRoster(vaultedUsers);
  assert.ok(rehydrated.some((u) => u.email === 'vaulted@example.com'));
  const foundVaulted = store.findByEmail('vaulted@example.com');
  assert.equal(foundVaulted?.plan, 'pro');
});

test('UserStore - Password hash integrity across syncClientUser, rehydrateRoster, case-insensitive email, and no double-hashing', (t) => {
  const tmpPath = path.join(process.cwd(), `test_users_hash_${Date.now()}.json`);
  const store = new UserStore(tmpPath);

  t.after(() => {
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
  });

  // 1. Register user with custom password
  const created = store.upsertUser({
    fullName: 'Carlos Mendoza',
    username: 'carlosm',
    password: 'MyRealPassword99!',
    email: 'Carlos.Mendoza@Example.com',
    phoneNumber: '+591 71112233',
    dateOfBirth: '1994-07-20',
    country: 'Bolivia',
  });
  assert.ok(isScryptHash(created.password));

  // hashPassword must NEVER double-hash an already valid scrypt hash
  assert.equal(hashPassword(created.password!), created.password);

  // 2. Login via email (mixed case) and username works immediately
  assert.equal(store.verifyUserCredentials('CARLOS.MENDOZA@EXAMPLE.COM', 'MyRealPassword99!').success, true);
  assert.equal(store.verifyUserCredentials('carlosm', 'MyRealPassword99!').success, true);

  // 3. Sync without password (e.g. legacy 20-col row or profile refresh) MUST preserve real password hash
  store.syncClientUser({
    id: created.id,
    email: 'carlos.mendoza@example.com',
    fullName: 'Carlos M.',
    plan: 'pro',
  });
  assert.equal(store.verifyUserCredentials('carlos.mendoza@example.com', 'MyRealPassword99!').success, true);
  assert.equal(store.verifyUserCredentials('carlos.mendoza@example.com', 'Student2026!').success, false);

  // 4. Legacy plaintext password auto-upgrades to scrypt$ on successful login
  const legacyUser = store.upsertUser({
    fullName: 'Legacy User',
    username: 'legacyu',
    email: 'legacyu@example.com',
    phoneNumber: '+591 70009999',
    dateOfBirth: '1990-01-01',
    country: 'Bolivia',
  });
  legacyUser.password = 'PlainLegacyPass!';
  assert.equal(verifyPassword('PlainLegacyPass!', legacyUser.password).needsUpgrade, true);
  const loginRes = store.verifyUserCredentials('legacyu@example.com', 'PlainLegacyPass!');
  assert.equal(loginRes.success, true);
  assert.ok(isScryptHash(store.findByEmail('legacyu@example.com')?.password));
});

test('UserStore - admin login with configured password hash and role protection on sync', () => {
  const tmpFile = path.join(os.tmpdir(), `test-admin-${Date.now()}.json`);
  const prevHash = process.env.ADMIN_PASSWORD_HASH;
  const prevPass = process.env.ADMIN_PASSWORD;
  const adminSecret = 'StrongAdminLaunch2026!';
  process.env.ADMIN_PASSWORD_HASH = hashPassword(adminSecret);
  delete process.env.ADMIN_PASSWORD;

  try {
    const store = new UserStore(tmpFile);
    store.seedDefaultUsers(false);

    // 1. Admin can sign in via email, username 'ivan', or alias 'teacherivan' with trailing whitespace
    assert.equal(store.verifyUserCredentials('ivan@teacherivan.com', adminSecret).success, true);
    assert.equal(store.verifyUserCredentials('ivan', ` ${adminSecret} `).success, true);
    assert.equal(store.verifyUserCredentials('TeacherIvan', adminSecret).success, true);
    assert.equal(store.verifyAdminCredentials('ivan@teacherivan.com', adminSecret), true);

    // 2. Wrong password is still rejected
    assert.equal(store.verifyUserCredentials('ivan@teacherivan.com', 'WrongPass123').success, false);

    // 3. syncClientUser cannot escalate a non-admin email to admin
    const nonAdmin = store.syncClientUser({
      email: 'student.attacker@example.com',
      fullName: 'Normal Student',
      role: 'admin',
    });
    assert.equal(nonAdmin.role, 'student');

    // 4. syncClientUser cannot downgrade admin role or executive plan
    const syncedAdmin = store.syncClientUser({
      email: 'ivan@teacherivan.com',
      role: 'student',
      plan: 'free',
    });
    assert.equal(syncedAdmin.role, 'admin');
    assert.equal(syncedAdmin.plan, 'executive');

    // 5. syncClientUser and rehydrateRoster cannot overwrite configured ADMIN_PASSWORD_HASH
    const staleHash = hashPassword('OldLeakedPassword123!');
    store.syncClientUser({
      email: 'ivan@teacherivan.com',
      password: staleHash,
    });
    store.rehydrateRoster([
      {
        id: 'usr_admin_ivan',
        username: 'ivan',
        fullName: 'Teacher Ivan',
        email: 'ivan@teacherivan.com',
        password: staleHash,
        dateOfBirth: '1990-01-01',
        country: 'Bolivia',
        authProvider: 'email',
        createdAt: new Date().toISOString(),
      },
    ]);
    assert.equal(store.verifyUserCredentials('ivan@teacherivan.com', adminSecret).success, true);

    // 6. Shell-escaped \\$ inside ADMIN_PASSWORD_HASH is unescaped cleanly
    process.env.ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH!.replace(/\$/g, '\\$');
    assert.equal(store.verifyUserCredentials('ivan@teacherivan.com', adminSecret).success, true);
  } finally {
    if (prevHash === undefined) delete process.env.ADMIN_PASSWORD_HASH;
    else process.env.ADMIN_PASSWORD_HASH = prevHash;
    if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPass;
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});
