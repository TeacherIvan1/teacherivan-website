import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface LearningGoals {
  targetLevel: string; // 'A1' | 'A2' | 'B1' | 'B2' | 'C1 / IELTS'
  primaryGoal: string; // 'Tech & Job Interviews' | 'University Scholarship' | 'IELTS Exam Prep' | 'Business & Executive English' | 'Daily Conversational Fluency'
  focusSkill: string;  // 'Speaking Fluency & Pronunciation' | 'Grammar & Syntax Accuracy' | 'Professional Vocabulary & Collocations' | 'Listening Comprehension'
  personalObjective: string;
}

export type StudentPlan = 'free' | 'essential' | 'pro' | 'executive';

export interface PlanDefaults {
  maxWeeklyClasses: number;
  maxDailySessions: number; // -1 for unlimited
}

export function getPlanDefaults(plan: StudentPlan = 'free'): PlanDefaults {
  switch (plan) {
    case 'essential':
      return { maxWeeklyClasses: 0, maxDailySessions: 10 };
    case 'pro':
      return { maxWeeklyClasses: 3, maxDailySessions: -1 };
    case 'executive':
      return { maxWeeklyClasses: 5, maxDailySessions: -1 };
    case 'free':
    default:
      return { maxWeeklyClasses: 0, maxDailySessions: 5 };
  }
}

export interface StudentLearningStage {
  sectionNumber: number;
  sectionTitle: string;
  unitNumber: number;
  unitTitle: string;
  dayOfWeek?: string;
  dayLabelEn?: string;
  dayLabelEs?: string;
  lessonNumber: number;
  currentLessonId?: string;
  currentLessonTitle?: string;
  completedLessonsCount: number;
  totalLessonsCount: number;
  completedUnitsCount?: number;
  totalUnitsCount?: number;
  weeklyCompletionPct: number;
  currentFocus?: string;
  weakSpot?: string;
  updatedAt?: string;
}

export interface User {
  id: string;
  username: string; // unique, lowercased
  password?: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  dateOfBirth: string;
  country: string;
  authProvider: 'email' | 'google';
  role?: 'student' | 'admin';
  plan?: StudentPlan;
  planUpdatedAt?: string;
  planNotificationPending?: boolean;
  maxWeeklyClasses?: number;
  maxDailySessions?: number;
  dailySessionsUsed?: number;
  lastSessionDate?: string; // YYYY-MM-DD
  profileCompleted?: boolean;
  learningGoals?: LearningGoals;
  learningStage?: StudentLearningStage;
  cefrLevel?: string;
  lastScore?: number;
  createdAt: string;
}

function stripSurroundingQuotes(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getAdminEmail(): string {
  return (stripSurroundingQuotes(process.env.ADMIN_EMAIL) || 'ivan@teacherivan.com').toLowerCase();
}

export function getAdminPassword(): string {
  const configured = stripSurroundingQuotes(process.env.ADMIN_PASSWORD);
  if (configured) return configured;
  return process.env.NODE_ENV === 'production' ? '' : 'IvanAdmin2026!';
}

export function getAdminPasswordHash(): string {
  return stripSurroundingQuotes(process.env.ADMIN_PASSWORD_HASH).replace(/\\\$/g, '$');
}

export const ADMIN_EMAIL = getAdminEmail();
export const ADMIN_PASSWORD = getAdminPassword();
export const ADMIN_PASSWORD_HASH = getAdminPasswordHash();
const localSessionSecret = crypto.randomBytes(32).toString('hex');

function fallbackStudentPassword(): string {
  return process.env.NODE_ENV === 'production' ? '' : hashPassword('Student2026!');
}

export function isValeriaOrE2ESyntheticUser(user: {
  email?: string;
  username?: string;
  fullName?: string;
  dateOfBirth?: string;
}): boolean {
  const email = (user.email || '').trim().toLowerCase();
  const username = (user.username || '').trim().toLowerCase();
  const fullName = (user.fullName || '').trim().toLowerCase();
  const dob = (user.dateOfBirth || '').trim();

  if (/^valeria_\d+/i.test(email) || email.includes('valeria_')) return true;
  if (/^valeria_\d+/i.test(username) || username.startsWith('valeria_')) return true;
  if (/^student_\d+/i.test(email) || /^student_\d+/i.test(username)) return true;
  if (fullName === 'valeria mendoza' || fullName.includes('valeria mendoza')) return true;
  if (dob === '1999-05-14' && (fullName.includes('valeria') || email.includes('valeria') || email.endsWith('@example.com'))) {
    return true;
  }
  return false;
}

export function sanitizePhoneNumber(rawPhone?: string): string {
  if (!rawPhone) return '';
  let trimmed = String(rawPhone).trim();
  if (!trimmed || /^'?#(ERROR|NAME|VALUE|REF|N\/A|DIV\/0)[!?]?$/i.test(trimmed)) {
    return '';
  }
  if (trimmed.startsWith('=')) {
    trimmed = trimmed.slice(1).trim();
  }
  return trimmed;
}

export function isScryptHash(value?: string): boolean {
  if (!value) return false;
  return /^scrypt\$[a-f0-9]+\$[a-f0-9]+$/i.test(value.trim());
}

/**
 * Hashes a plaintext password using crypto.scryptSync with a cryptographically secure 16-byte salt.
 * Stored format: scrypt$<salt>$<derivedHash>
 * Guarded against double-hashing an already valid scrypt hash.
 */
export function hashPassword(password: string): string {
  if (isScryptHash(password)) {
    return password.trim();
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function checkScryptMatch(candidate: string, salt: string, originalHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(candidate, salt, 64).toString('hex');
    const bufA = Buffer.from(derived, 'hex');
    const bufB = Buffer.from(originalHashHex, 'hex');
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

/**
 * Verifies a password against a stored hash or legacy plaintext string.
 * Uses crypto.timingSafeEqual to prevent timing attacks.
 */
export function verifyPassword(
  password: string,
  storedHashOrPlain?: string
): { valid: boolean; needsUpgrade: boolean } {
  if (!password || !storedHashOrPlain) {
    return { valid: false, needsUpgrade: false };
  }

  const trimmedStored = storedHashOrPlain.trim();
  const trimmedCandidate = password.trim();

  // Modern scrypt salted hash
  if (trimmedStored.startsWith('scrypt$')) {
    const parts = trimmedStored.split('$');
    if (parts.length === 3) {
      const salt = parts[1];
      const originalHash = parts[2];
      if (checkScryptMatch(password, salt, originalHash)) {
        return { valid: true, needsUpgrade: false };
      }
      if (trimmedCandidate !== password && checkScryptMatch(trimmedCandidate, salt, originalHash)) {
        return { valid: true, needsUpgrade: false };
      }
    }
    return { valid: false, needsUpgrade: false };
  }

  // Legacy plaintext fallback for backwards compatibility; flags for auto-upgrade on login
  const candidates = trimmedCandidate !== password ? [password, trimmedCandidate] : [password];
  const storedBuf = Buffer.from(storedHashOrPlain, 'utf8');
  for (const cand of candidates) {
    const candBuf = Buffer.from(cand, 'utf8');
    if (candBuf.length === storedBuf.length && crypto.timingSafeEqual(candBuf, storedBuf)) {
      return { valid: true, needsUpgrade: true };
    }
  }

  return { valid: false, needsUpgrade: false };
}

export class UserStore {
  private dataFilePath: string;
  private users: Map<string, User> = new Map(); // key = normalized email
  private isLoaded: boolean = false;
  private onSaveHook?: () => void;

  public setOnSaveHook(hook: () => void): void {
    this.onSaveHook = hook;
  }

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
      this.dataFilePath = path.join(dataDir, 'users.json');
    } else if (isTestEnv) {
      const testDir = path.join(os.tmpdir(), 'teacherivan-test-data');
      if (!fs.existsSync(testDir)) {
        fs.mkdirSync(testDir, { recursive: true });
      }
      this.dataFilePath = path.join(testDir, `users-${process.pid}.json`);
    } else {
      const dataDir = path.resolve(__dirname, '../../data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.dataFilePath = path.join(dataDir, 'users.json');
    }
    this.loadFromDisk();
    this.seedDefaultUsers(!customPath && !isTestEnv);
  }

  public normalizeEmail(email: string): string {
    return email ? email.trim().toLowerCase() : '';
  }

  public normalizeUsername(username: string): string {
    if (!username) return '';
    return username.trim().toLowerCase().replace(/^@/, '');
  }

  public seedDefaultUsers(seedStudents = true): void {
    const todayIso = new Date().toISOString().split('T')[0];

    // 1. Seed Teacher Ivan Admin user strictly if not already present (or sync configured env password)
    const adminEmail = getAdminEmail();
    const normAdminEmail = this.normalizeEmail(adminEmail);
    const existingAdmin = this.users.get(normAdminEmail);

    const envAdminHash = getAdminPasswordHash();
    const envAdminPassword = getAdminPassword();
    const initialAdminPasswordHash = envAdminHash || (envAdminPassword ? hashPassword(envAdminPassword) : '');

    if (!existingAdmin) {
      const adminUser: User = {
        id: 'usr_admin_ivan',
        username: 'ivan',
        password: initialAdminPasswordHash,
        fullName: 'Teacher Ivan (Admin)',
        email: normAdminEmail,
        phoneNumber: '+591 72878330',
        dateOfBirth: '1990-01-01',
        country: 'Bolivia',
        authProvider: 'email',
        role: 'admin',
        plan: 'executive',
        planUpdatedAt: new Date().toISOString(),
        planNotificationPending: false,
        maxWeeklyClasses: 99,
        maxDailySessions: -1,
        dailySessionsUsed: 0,
        lastSessionDate: todayIso,
        profileCompleted: true,
        learningGoals: {
          targetLevel: 'C1 / IELTS',
          primaryGoal: 'Business & Executive English',
          focusSkill: 'Speaking Fluency & Pronunciation',
          personalObjective: 'Lead international English tutoring & AI immersion',
        },
        cefrLevel: 'C2',
        lastScore: 100,
        createdAt: new Date().toISOString(),
      };
      this.users.set(normAdminEmail, adminUser);
      this.saveToDisk();
    } else {
      let changed = false;
      if (existingAdmin.username !== 'ivan') {
        existingAdmin.username = 'ivan';
        changed = true;
      }
      if (existingAdmin.role !== 'admin') {
        existingAdmin.role = 'admin';
        changed = true;
      }
      if (envAdminHash && existingAdmin.password !== envAdminHash) {
        existingAdmin.password = envAdminHash;
        changed = true;
      } else if (
        stripSurroundingQuotes(process.env.ADMIN_PASSWORD) &&
        (!existingAdmin.password || !verifyPassword(envAdminPassword, existingAdmin.password).valid)
      ) {
        existingAdmin.password = hashPassword(envAdminPassword);
        changed = true;
      } else if (initialAdminPasswordHash && (!existingAdmin.password || !existingAdmin.password.startsWith('scrypt$'))) {
        existingAdmin.password = initialAdminPasswordHash;
        changed = true;
      }
      if (changed) {
        this.saveToDisk();
      }
    }

    // 2. Seed Default Demo Students strictly in non-production environments if their emails do NOT exist
    if (seedStudents && process.env.NODE_ENV !== 'production') {
      const defaultStudents: Partial<User>[] = [
        {
          id: 'usr_seed_sofia',
          username: 'sofia',
          password: hashPassword('Sofia2026!'),
          fullName: 'Sofia Rodriguez',
          email: 'sofia@example.com',
          phoneNumber: '+591 72878330',
          dateOfBirth: '1998-05-12',
          country: 'Bolivia',
          authProvider: 'email',
          role: 'student',
          plan: 'free',
          planUpdatedAt: new Date().toISOString(),
          planNotificationPending: false,
          maxWeeklyClasses: 0,
          maxDailySessions: 5,
          dailySessionsUsed: 0,
          lastSessionDate: todayIso,
          profileCompleted: false,
          cefrLevel: 'B1',
          createdAt: '2026-10-22T02:51:48.386Z',
        },
        {
          id: 'usr_seed_ana',
          username: 'ana',
          password: hashPassword('Student2026!'),
          fullName: 'Ana Morales',
          email: 'ana@example.com',
          phoneNumber: '+591 70000000',
          dateOfBirth: '2000-01-01',
          country: 'Bolivia',
          authProvider: 'email',
          role: 'student',
          plan: 'free',
          planUpdatedAt: new Date().toISOString(),
          planNotificationPending: false,
          maxWeeklyClasses: 0,
          maxDailySessions: 5,
          dailySessionsUsed: 0,
          lastSessionDate: todayIso,
          profileCompleted: false,
          cefrLevel: 'B2',
          lastScore: 88,
          createdAt: '2026-10-22T15:19:42.837Z',
        },
      ];

      let seedAdded = false;
      for (const s of defaultStudents) {
        if (s.email) {
          const norm = this.normalizeEmail(s.email);
          if (!this.users.has(norm)) {
            this.users.set(norm, s as User);
            seedAdded = true;
          }
        }
      }
      if (seedAdded) {
        this.saveToDisk();
      }
    }
  }

  public loadFromDisk(): void {
    try {
      if (fs.existsSync(this.dataFilePath)) {
        const raw = fs.readFileSync(this.dataFilePath, 'utf8');
        if (raw.trim()) {
          const list: User[] = JSON.parse(raw);
          this.users.clear();
          const usedUsernames = new Set<string>();

          const adminEmail = getAdminEmail();
          const adminPassword = getAdminPassword();
          const adminPasswordHash = getAdminPasswordHash();

          for (const u of list) {
            if (u && u.email && !isValeriaOrE2ESyntheticUser(u)) {
              const normEmail = this.normalizeEmail(u.email);
              const isAdmin = normEmail === adminEmail || u.role === 'admin';

              let assignedUsername = this.normalizeUsername(u.username);
              if (isAdmin) {
                assignedUsername = 'ivan';
              } else if (!assignedUsername) {
                const base = this.normalizeUsername(normEmail.split('@')[0]) || 'student';
                assignedUsername = base;
                let counter = 1;
                while (usedUsernames.has(assignedUsername) || assignedUsername === 'ivan' || assignedUsername === 'teacherivan') {
                  assignedUsername = `${base}${counter}`;
                  counter++;
                }
              }
              usedUsernames.add(assignedUsername);

              // Auto-hash plaintext password if loading legacy format
              let userPassword = u.password;
              if (isAdmin && adminPasswordHash) {
                userPassword = adminPasswordHash;
              } else if (userPassword && !isScryptHash(userPassword)) {
                userPassword = hashPassword(userPassword);
              } else if (!userPassword) {
                userPassword = isAdmin
                  ? (adminPasswordHash || (adminPassword ? hashPassword(adminPassword) : ''))
                  : hashPassword('Student2026!');
              }

              const migratedUser: User = {
                ...u,
                username: assignedUsername,
                password: userPassword,
                phoneNumber: sanitizePhoneNumber(u.phoneNumber),
              };
              this.users.set(normEmail, migratedUser);
            }
          }
        }
        this.saveToDisk();
      }
      this.isLoaded = true;
    } catch (err) {
      console.error('[UserStore] Error loading users from disk:', err);
      this.users = new Map();
      this.isLoaded = true;
    }
  }

  public saveToDisk(): void {
    try {
      const dir = path.dirname(this.dataFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const list = Array.from(this.users.values());
      const tmpPath = `${this.dataFilePath}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2), 'utf8');
      try {
        fs.renameSync(tmpPath, this.dataFilePath);
      } catch (renameErr: any) {
        if (renameErr.code === 'EPERM' || renameErr.code === 'EBUSY') {
          fs.copyFileSync(tmpPath, this.dataFilePath);
          try { fs.unlinkSync(tmpPath); } catch {}
        } else {
          throw renameErr;
        }
      }
      this.onSaveHook?.();
    } catch (err) {
      console.error('[UserStore] Error writing users to disk:', err);
    }
  }

  public findByEmail(email: string): User | undefined {
    return this.users.get(this.normalizeEmail(email));
  }

  public findById(id: string): User | undefined {
    for (const user of this.users.values()) {
      if (user.id === id) return user;
    }
    return undefined;
  }

  public findByUsername(username: string): User | undefined {
    const norm = this.normalizeUsername(username);
    if (!norm) return undefined;

    const adminEmail = getAdminEmail();
    // Aliases for admin
    if (norm === 'ivan' || norm === 'teacherivan' || norm === this.normalizeEmail(adminEmail)) {
      const admin = this.findByEmail(adminEmail);
      if (admin) return admin;
    }

    for (const user of this.users.values()) {
      if (this.normalizeUsername(user.username) === norm) {
        return user;
      }
    }
    return undefined;
  }

  public getAllUsers(): User[] {
    return Array.from(this.users.values())
      .filter((u) => !isValeriaOrE2ESyntheticUser(u))
      .map((u) => ({
        ...u,
        phoneNumber: sanitizePhoneNumber(u.phoneNumber),
      }))
      .sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }

  public verifyUserCredentials(usernameOrEmail: string, password?: string): { success: boolean; user?: User; error?: string } {
    if (!usernameOrEmail || !password) {
      return { success: false, error: 'Username and password are required' };
    }
    const adminEmail = getAdminEmail();
    const adminPassword = getAdminPassword();
    const adminPasswordHash = getAdminPasswordHash();
    const normUser = this.normalizeUsername(usernameOrEmail);
    const normEmail = this.normalizeEmail(usernameOrEmail);
    const isAdminAttempt = normUser === 'ivan' || normUser === 'teacherivan' || normEmail === this.normalizeEmail(adminEmail);

    if (
      process.env.NODE_ENV === 'production' &&
      ['Student2026!', 'Sofia2026!', 'IvanAdmin2026!'].includes(password.trim()) &&
      !(isAdminAttempt && adminPassword === password.trim())
    ) {
      return { success: false, error: 'Reset your password by email before signing in.' };
    }

    // 1. Check admin account (self-heal seeded admin record if missing on disk)
    if (isAdminAttempt) {
      let admin = this.findByEmail(adminEmail) || this.findByUsername('ivan');
      if (!admin) {
        this.seedDefaultUsers(false);
        admin = this.findByEmail(adminEmail) || this.findByUsername('ivan');
      }
      if (admin) {
        let adminChanged = false;
        if (admin.role !== 'admin') { admin.role = 'admin'; adminChanged = true; }
        if (admin.username !== 'ivan') { admin.username = 'ivan'; adminChanged = true; }
        if (admin.plan !== 'executive') { admin.plan = 'executive'; adminChanged = true; }
        if (admin.maxWeeklyClasses !== 99) { admin.maxWeeklyClasses = 99; adminChanged = true; }
        if (admin.maxDailySessions !== -1) { admin.maxDailySessions = -1; adminChanged = true; }

        if (adminPasswordHash) {
          const checkHash = verifyPassword(password, adminPasswordHash);
          if (checkHash.valid) {
            if (admin.password !== adminPasswordHash || adminChanged) {
              admin.password = adminPasswordHash;
              this.saveToDisk();
            }
            return { success: true, user: admin };
          }
        }
        if (admin.password) {
          const check = verifyPassword(password, admin.password);
          if (check.valid) {
            if (check.needsUpgrade || adminChanged) {
              if (check.needsUpgrade) admin.password = hashPassword(password.trim());
              this.saveToDisk();
            }
            return { success: true, user: admin };
          }
        }
        if (adminPassword && verifyPassword(password, adminPassword).valid) {
          admin.password = hashPassword(password.trim());
          this.saveToDisk();
          return { success: true, user: admin };
        }
        if (adminChanged) this.saveToDisk();
      }
      return { success: false, error: 'Invalid admin credentials' };
    }

    // 2. Look up student by email or username (case-insensitive)
    let user = this.findByEmail(normEmail);
    if (!user) {
      user = this.findByUsername(normUser);
    }

    if (!user) {
      return { success: false, error: 'User not found' };
    }

    if (user.password) {
      const check = verifyPassword(password, user.password);
      if (!check.valid) {
        return { success: false, error: 'Incorrect password' };
      }
      if (check.needsUpgrade) {
        user.password = hashPassword(password.trim());
        this.saveToDisk();
      }
    }

    return { success: true, user };
  }

  public recoverPassword(
    username: string,
    verificationContact: string,
    newPassword: string
  ): { success: boolean; user?: User; error?: string } {
    if (!username || !username.trim()) {
      return { success: false, error: 'Username is required' };
    }
    if (!verificationContact || !verificationContact.trim()) {
      return { success: false, error: 'Registered email or phone number is required' };
    }
    if (!newPassword || newPassword.trim().length < 6) {
      return { success: false, error: 'New password must be at least 6 characters' };
    }

    const normUser = this.normalizeUsername(username);
    let user = this.findByUsername(normUser);
    if (!user && username.includes('@')) {
      user = this.findByEmail(this.normalizeEmail(username));
    }

    if (!user) {
      return { success: false, error: 'No account found with that username' };
    }

    // Verify contact matches email or phone
    const cleanContact = verificationContact.trim().toLowerCase().replace(/[\s\-\(\)\+]/g, '');
    const userEmail = (user.email || '').trim().toLowerCase();
    const userPhone = (user.phoneNumber || '').trim().toLowerCase().replace(/[\s\-\(\)\+]/g, '');

    const matchesEmail = userEmail === verificationContact.trim().toLowerCase();
    const matchesPhone = Boolean(
      userPhone &&
      cleanContact &&
      (userPhone === cleanContact || userPhone.endsWith(cleanContact) || cleanContact.endsWith(userPhone))
    );

    if (!matchesEmail && !matchesPhone) {
      return { success: false, error: 'The email or phone number does not match our records for this user' };
    }

    user.password = hashPassword(newPassword.trim());
    this.saveToDisk();

    return { success: true, user };
  }

  public setUserPasswordById(userId: string, newPassword: string): User | null {
    if (!userId || !newPassword || newPassword.trim().length < 6) {
      return null;
    }
    const user = this.findById(userId);
    if (!user) return null;

    user.password = hashPassword(newPassword.trim());
    this.saveToDisk();
    return user;
  }

  public upsertUser(data: {
    fullName: string;
    email: string;
    username?: string;
    password?: string;
    phoneNumber?: string;
    dateOfBirth?: string;
    country?: string;
    authProvider?: 'email' | 'google';
    role?: 'student' | 'admin';
    plan?: StudentPlan;
    profileCompleted?: boolean;
    learningGoals?: LearningGoals;
    cefrLevel?: string;
    lastScore?: number;
  }): User {
    const normEmail = this.normalizeEmail(data.email);
    const existing = this.users.get(normEmail);
    const isAdmin = normEmail === this.normalizeEmail(ADMIN_EMAIL) || data.role === 'admin';
    const todayIso = new Date().toISOString().split('T')[0];

    // Compute username
    let chosenUsername = data.username ? this.normalizeUsername(data.username) : '';
    if (isAdmin) {
      chosenUsername = 'ivan';
    } else if (!chosenUsername) {
      chosenUsername = existing?.username || this.normalizeUsername(normEmail.split('@')[0]) || 'student';
    }

    // Verify username conflict
    const conflicting = this.findByUsername(chosenUsername);
    if (conflicting && conflicting.id !== (existing ? existing.id : undefined) && !isAdmin) {
      throw new Error(`Username "${chosenUsername}" is already taken.`);
    }

    const securePassword = data.password
      ? (data.password.startsWith('scrypt$') ? data.password : hashPassword(data.password))
      : undefined;

    if (existing) {
      const plan = data.plan || existing.plan || (isAdmin ? 'executive' : 'free');
      const planDefaults = getPlanDefaults(plan);
      const updated: User = {
        ...existing,
        username: chosenUsername || existing.username,
        password: securePassword || existing.password || (isAdmin ? (ADMIN_PASSWORD ? hashPassword(ADMIN_PASSWORD) : '') : fallbackStudentPassword()),
        fullName: data.fullName ? data.fullName.trim() : existing.fullName,
        phoneNumber: data.phoneNumber !== undefined ? sanitizePhoneNumber(data.phoneNumber) : sanitizePhoneNumber(existing.phoneNumber),
        dateOfBirth: data.dateOfBirth ? data.dateOfBirth.trim() : existing.dateOfBirth,
        country: data.country ? data.country.trim() : existing.country,
        authProvider: data.authProvider || existing.authProvider,
        role: isAdmin ? 'admin' : (existing.role || 'student'),
        plan,
        maxWeeklyClasses: existing.maxWeeklyClasses !== undefined ? existing.maxWeeklyClasses : (isAdmin ? 99 : planDefaults.maxWeeklyClasses),
        maxDailySessions: existing.maxDailySessions !== undefined ? existing.maxDailySessions : (isAdmin ? -1 : planDefaults.maxDailySessions),
        dailySessionsUsed: existing.dailySessionsUsed !== undefined ? existing.dailySessionsUsed : 0,
        lastSessionDate: existing.lastSessionDate || todayIso,
        profileCompleted: data.profileCompleted !== undefined ? data.profileCompleted : existing.profileCompleted,
        learningGoals: data.learningGoals || existing.learningGoals,
        cefrLevel: data.cefrLevel !== undefined ? data.cefrLevel : existing.cefrLevel,
        lastScore: data.lastScore !== undefined ? data.lastScore : existing.lastScore,
      };
      this.users.set(normEmail, updated);
      this.saveToDisk();
      return updated;
    }

    const userPlan: StudentPlan = isAdmin ? 'executive' : (data.plan || 'free');
    const planDefaults = getPlanDefaults(userPlan);

    const newUser: User = {
      id: isAdmin ? 'usr_admin_ivan' : `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      username: chosenUsername,
      password: securePassword || (isAdmin ? (ADMIN_PASSWORD ? hashPassword(ADMIN_PASSWORD) : '') : fallbackStudentPassword()),
      fullName: data.fullName ? data.fullName.trim() : (isAdmin ? 'Teacher Ivan (Admin)' : 'Student'),
      email: normEmail,
      phoneNumber: sanitizePhoneNumber(data.phoneNumber),
      dateOfBirth: data.dateOfBirth ? data.dateOfBirth.trim() : '',
      country: data.country ? data.country.trim() : '',
      authProvider: data.authProvider || 'email',
      role: isAdmin ? 'admin' : 'student',
      plan: userPlan,
      planUpdatedAt: new Date().toISOString(),
      planNotificationPending: false,
      maxWeeklyClasses: isAdmin ? 99 : planDefaults.maxWeeklyClasses,
      maxDailySessions: isAdmin ? -1 : planDefaults.maxDailySessions,
      dailySessionsUsed: 0,
      lastSessionDate: todayIso,
      profileCompleted: isAdmin ? true : (data.profileCompleted || false),
      learningGoals: data.learningGoals,
      cefrLevel: data.cefrLevel,
      lastScore: data.lastScore,
      createdAt: new Date().toISOString(),
    };

    this.users.set(normEmail, newUser);
    this.saveToDisk();
    return newUser;
  }

  public updateUserPlan(userIdOrEmail: string, newPlan: StudentPlan): User | null {
    let user: User | undefined = this.findById(userIdOrEmail);
    if (!user) {
      user = this.findByEmail(userIdOrEmail);
    }
    if (!user) return null;

    const planDefaults = getPlanDefaults(newPlan);
    const normEmail = this.normalizeEmail(user.email);
    const updated: User = {
      ...user,
      plan: newPlan,
      planUpdatedAt: new Date().toISOString(),
      planNotificationPending: newPlan !== 'free',
      maxWeeklyClasses: user.role === 'admin' ? 99 : planDefaults.maxWeeklyClasses,
      maxDailySessions: user.role === 'admin' ? -1 : planDefaults.maxDailySessions,
    };

    this.users.set(normEmail, updated);
    this.saveToDisk();
    return updated;
  }

  public ackPlanNotification(userIdOrEmail: string): User | null {
    let user: User | undefined = this.findById(userIdOrEmail);
    if (!user) {
      user = this.findByEmail(userIdOrEmail);
    }
    if (!user) return null;

    user.planNotificationPending = false;
    this.saveToDisk();
    return user;
  }

  public syncClientUser(clientUser: Partial<User>): User {
    const normEmail = this.normalizeEmail(clientUser.email || '');
    if (!normEmail) {
      throw new Error('Valid email required for sync');
    }
    if (isValeriaOrE2ESyntheticUser({ ...clientUser, email: normEmail })) {
      throw new Error('Synthetic fixture accounts cannot be synced');
    }

    const existing = this.users.get(normEmail);
    const isAdmin = normEmail === this.normalizeEmail(getAdminEmail());
    const todayIso = new Date().toISOString().split('T')[0];

    if (existing) {
      // Server-Authoritative Plan Protection:
      // If server already has a plan (or paid plan), NEVER overwrite with client's 'free'
      let plan: StudentPlan = existing.plan || 'free';
      let planUpdatedAt = existing.planUpdatedAt;
      let planNotificationPending = existing.planNotificationPending;

      if (isAdmin) {
        plan = 'executive';
      } else if (existing.plan && existing.plan !== 'free') {
        // Server already has an approved paid plan: preserve it strictly
        plan = existing.plan;
      } else if (clientUser.plan && clientUser.plan !== 'free') {
        // Adopt client/Sheet paid plan if existing was free, or if incoming paid tier is newer
        const incomingDate = clientUser.planUpdatedAt ? new Date(clientUser.planUpdatedAt).getTime() : 0;
        const existingDate = existing.planUpdatedAt ? new Date(existing.planUpdatedAt).getTime() : 0;
        if (existing.plan === 'free' || incomingDate > existingDate) {
          plan = clientUser.plan;
          planUpdatedAt = clientUser.planUpdatedAt || new Date().toISOString();
          planNotificationPending = clientUser.planNotificationPending ?? false;
        }
      }

      const planDefaults = getPlanDefaults(plan);

      let preservedPassword = existing.password;
      const envAdminHash = isAdmin ? getAdminPasswordHash() : '';
      if (envAdminHash) {
        preservedPassword = envAdminHash;
      } else if (clientUser.password && isScryptHash(clientUser.password)) {
        const existingIsMissingOrFallback =
          !existing.password || verifyPassword('Student2026!', existing.password).valid;
        if (existingIsMissingOrFallback) {
          preservedPassword = clientUser.password.trim();
        }
      }

      const updated: User = {
        ...existing,
        password: preservedPassword,
        role: isAdmin ? 'admin' : 'student',
        username: clientUser.username ? this.normalizeUsername(clientUser.username) : existing.username,
        fullName: clientUser.fullName ? clientUser.fullName.trim() : existing.fullName,
        phoneNumber: clientUser.phoneNumber !== undefined && clientUser.phoneNumber !== '' ? sanitizePhoneNumber(clientUser.phoneNumber) : sanitizePhoneNumber(existing.phoneNumber),
        dateOfBirth: clientUser.dateOfBirth ? clientUser.dateOfBirth.trim() : existing.dateOfBirth,
        country: clientUser.country ? clientUser.country.trim() : existing.country,
        learningGoals: clientUser.learningGoals || existing.learningGoals,
        learningStage: clientUser.learningStage || existing.learningStage,
        profileCompleted: clientUser.profileCompleted !== undefined ? clientUser.profileCompleted : existing.profileCompleted,
        cefrLevel: clientUser.cefrLevel !== undefined ? clientUser.cefrLevel : existing.cefrLevel,
        lastScore: clientUser.lastScore !== undefined ? clientUser.lastScore : existing.lastScore,
        plan,
        planUpdatedAt,
        planNotificationPending,
        maxWeeklyClasses: isAdmin ? 99 : (existing.maxWeeklyClasses !== undefined ? existing.maxWeeklyClasses : planDefaults.maxWeeklyClasses),
        maxDailySessions: isAdmin ? -1 : (existing.maxDailySessions !== undefined ? existing.maxDailySessions : planDefaults.maxDailySessions),
      };

      this.users.set(normEmail, updated);
      this.saveToDisk();
      return updated;
    }

    // Ephemeral-safe Self-Healing: User does not exist on server (e.g. Render restarted container)
    // Re-insert full student record preserving plan, learning goals, credentials, etc.
    const chosenUsername = clientUser.username
      ? this.normalizeUsername(clientUser.username)
      : (this.normalizeUsername(normEmail.split('@')[0]) || 'student');
    const userPlan: StudentPlan = isAdmin ? 'executive' : (clientUser.plan || 'free');
    const planDefaults = getPlanDefaults(userPlan);

    const newUser: User = {
      id: clientUser.id || (isAdmin ? 'usr_admin_ivan' : `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`),
      username: chosenUsername,
      password: clientUser.password
        ? (clientUser.password.startsWith('scrypt$') ? clientUser.password : hashPassword(clientUser.password))
        : (isAdmin ? (getAdminPasswordHash() || (getAdminPassword() ? hashPassword(getAdminPassword()) : '')) : fallbackStudentPassword()),
      fullName: clientUser.fullName ? clientUser.fullName.trim() : (isAdmin ? 'Teacher Ivan (Admin)' : 'Student'),
      email: normEmail,
      phoneNumber: sanitizePhoneNumber(clientUser.phoneNumber),
      dateOfBirth: clientUser.dateOfBirth ? clientUser.dateOfBirth.trim() : '',
      country: clientUser.country ? clientUser.country.trim() : '',
      authProvider: clientUser.authProvider || 'email',
      role: isAdmin ? 'admin' : 'student',
      plan: userPlan,
      planUpdatedAt: clientUser.planUpdatedAt || new Date().toISOString(),
      planNotificationPending: clientUser.planNotificationPending ?? false,
      maxWeeklyClasses: isAdmin ? 99 : planDefaults.maxWeeklyClasses,
      maxDailySessions: isAdmin ? -1 : planDefaults.maxDailySessions,
      dailySessionsUsed: clientUser.dailySessionsUsed || 0,
      lastSessionDate: clientUser.lastSessionDate || todayIso,
      profileCompleted: clientUser.profileCompleted !== undefined ? clientUser.profileCompleted : Boolean(clientUser.learningGoals),
      learningGoals: clientUser.learningGoals,
      learningStage: clientUser.learningStage,
      cefrLevel: clientUser.cefrLevel,
      lastScore: clientUser.lastScore,
      createdAt: clientUser.createdAt || new Date().toISOString(),
    };

    this.users.set(normEmail, newUser);
    this.saveToDisk();
    return newUser;
  }

  public rehydrateRoster(incomingUsers: User[]): User[] {
    if (!Array.isArray(incomingUsers) || incomingUsers.length === 0) {
      return this.getAllUsers();
    }

    for (const incoming of incomingUsers) {
      if (!incoming || !incoming.email || isValeriaOrE2ESyntheticUser(incoming)) continue;
      const normEmail = this.normalizeEmail(incoming.email);
      const existing = this.users.get(normEmail);
      const cleanIncomingPhone = sanitizePhoneNumber(incoming.phoneNumber);

      let securePassword = incoming.password;
      if (securePassword) {
        securePassword = isScryptHash(securePassword) ? securePassword.trim() : hashPassword(securePassword);
      }

      if (!existing) {
        // Missing student restored from Admin Roster Vault
        this.users.set(normEmail, {
          ...incoming,
          phoneNumber: cleanIncomingPhone,
          password: securePassword || fallbackStudentPassword(),
          email: normEmail,
          username: incoming.username ? this.normalizeUsername(incoming.username) : this.normalizeUsername(normEmail.split('@')[0]),
        });
      } else {
        // If incoming has a newer or higher plan, update
        const existingIsFree = !existing.plan || existing.plan === 'free';
        const incomingHasPaidPlan = incoming.plan && incoming.plan !== 'free';

        const incomingDate = incoming.planUpdatedAt ? new Date(incoming.planUpdatedAt).getTime() : 0;
        const existingDate = existing.planUpdatedAt ? new Date(existing.planUpdatedAt).getTime() : 0;

        let planToUse = existing.plan;
        let planUpdatedToUse = existing.planUpdatedAt;
        let planNotificationPending = existing.planNotificationPending;

        if (existingIsFree && incomingHasPaidPlan) {
          planToUse = incoming.plan;
          planUpdatedToUse = incoming.planUpdatedAt || new Date().toISOString();
          planNotificationPending = incoming.planNotificationPending ?? false;
        } else if (incomingHasPaidPlan && incomingDate > existingDate) {
          planToUse = incoming.plan;
          planUpdatedToUse = incoming.planUpdatedAt;
          planNotificationPending = incoming.planNotificationPending ?? false;
        }

        const planDefaults = getPlanDefaults(planToUse);

        const isRowAdmin = normEmail === this.normalizeEmail(getAdminEmail());
        const envAdminHash = isRowAdmin ? getAdminPasswordHash() : '';
        let preservedPassword = existing.password;
        if (envAdminHash) {
          preservedPassword = envAdminHash;
        } else if (securePassword && isScryptHash(securePassword)) {
          const existingIsMissingOrFallback =
            !existing.password || verifyPassword('Student2026!', existing.password).valid;
          if (existingIsMissingOrFallback) {
            preservedPassword = securePassword;
          }
        }

        this.users.set(normEmail, {
          ...existing,
          password: preservedPassword,
          role: normEmail === this.normalizeEmail(getAdminEmail()) ? 'admin' : (existing.role || 'student'),
          phoneNumber: sanitizePhoneNumber(existing.phoneNumber) || cleanIncomingPhone,
          dateOfBirth: existing.dateOfBirth || incoming.dateOfBirth,
          country: existing.country || incoming.country,
          learningGoals: existing.learningGoals || incoming.learningGoals,
          learningStage: existing.learningStage || incoming.learningStage,
          profileCompleted: existing.profileCompleted || incoming.profileCompleted,
          cefrLevel: existing.cefrLevel || incoming.cefrLevel,
          lastScore: existing.lastScore !== undefined ? existing.lastScore : incoming.lastScore,
          plan: planToUse,
          planUpdatedAt: planUpdatedToUse,
          planNotificationPending,
          maxWeeklyClasses: existing.role === 'admin' ? 99 : planDefaults.maxWeeklyClasses,
          maxDailySessions: existing.role === 'admin' ? -1 : planDefaults.maxDailySessions,
        });
      }
    }

    this.saveToDisk();
    return this.getAllUsers();
  }

  public getDailyQuota(userIdOrEmail: string): { used: number; max: number; plan: StudentPlan } {
    let user: User | undefined = this.findById(userIdOrEmail);
    if (!user) {
      user = this.findByEmail(userIdOrEmail);
    }
    if (!user) {
      return { used: 0, max: 5, plan: 'free' };
    }

    const todayIso = new Date().toISOString().split('T')[0];
    const plan = user.plan || (user.role === 'admin' ? 'executive' : 'free');
    const defaults = getPlanDefaults(plan);
    const max = user.role === 'admin' ? -1 : (user.maxDailySessions !== undefined ? user.maxDailySessions : defaults.maxDailySessions);

    if (user.lastSessionDate !== todayIso) {
      user.dailySessionsUsed = 0;
      user.lastSessionDate = todayIso;
      this.saveToDisk();
    }

    return {
      used: user.dailySessionsUsed || 0,
      max,
      plan,
    };
  }

  public checkAndIncrementDailyQuota(userIdOrEmail: string): {
    allowed: boolean;
    reason?: string;
    quota: { used: number; max: number; plan: StudentPlan };
  } {
    let user: User | undefined = this.findById(userIdOrEmail);
    if (!user) {
      user = this.findByEmail(userIdOrEmail);
    }

    if (!user) {
      // Unregistered guest fallback: allowed with 5 max
      return {
        allowed: true,
        quota: { used: 1, max: 5, plan: 'free' },
      };
    }

    const todayIso = new Date().toISOString().split('T')[0];
    const plan = user.plan || (user.role === 'admin' ? 'executive' : 'free');
    const defaults = getPlanDefaults(plan);
    const max = user.role === 'admin' ? -1 : (user.maxDailySessions !== undefined ? user.maxDailySessions : defaults.maxDailySessions);

    if (user.lastSessionDate !== todayIso) {
      user.dailySessionsUsed = 0;
      user.lastSessionDate = todayIso;
    }

    const currentUsed = user.dailySessionsUsed || 0;

    // max === -1 means unlimited
    if (max !== -1 && currentUsed >= max) {
      return {
        allowed: false,
        reason: `Has alcanzado tu límite diario de ${max} sesiones con tu plan ${plan.toUpperCase()}.`,
        quota: { used: currentUsed, max, plan },
      };
    }

    user.dailySessionsUsed = currentUsed + 1;
    this.saveToDisk();

    return {
      allowed: true,
      quota: { used: user.dailySessionsUsed, max, plan },
    };
  }

  public updateUserProfile(
    identifier: { id?: string; email?: string },
    updates: {
      learningGoals?: LearningGoals;
      cefrLevel?: string;
      fullName?: string;
      phoneNumber?: string;
      country?: string;
      dateOfBirth?: string;
      profileCompleted?: boolean;
    }
  ): User | null {
    let user: User | undefined;
    if (identifier.email) {
      user = this.findByEmail(identifier.email);
    } else if (identifier.id) {
      user = this.findById(identifier.id);
    }

    if (!user) return null;

    const normEmail = this.normalizeEmail(user.email);
    const updated: User = {
      ...user,
      fullName: updates.fullName ? updates.fullName.trim() : user.fullName,
      phoneNumber: updates.phoneNumber !== undefined ? sanitizePhoneNumber(updates.phoneNumber) : sanitizePhoneNumber(user.phoneNumber),
      country: updates.country ? updates.country.trim() : user.country,
      dateOfBirth: updates.dateOfBirth ? updates.dateOfBirth.trim() : user.dateOfBirth,
      learningGoals: updates.learningGoals || user.learningGoals,
      cefrLevel: updates.cefrLevel !== undefined ? updates.cefrLevel : user.cefrLevel,
      profileCompleted: updates.profileCompleted !== undefined ? updates.profileCompleted : true,
    };

    this.users.set(normEmail, updated);
    this.saveToDisk();
    return updated;
  }

  public updateUserLearningStage(
    userIdOrEmail: string,
    learningStage: StudentLearningStage
  ): User | null {
    let user: User | undefined = this.findById(userIdOrEmail);
    if (!user) {
      user = this.findByEmail(userIdOrEmail);
    }
    if (!user) return null;

    const normEmail = this.normalizeEmail(user.email);
    const updated: User = {
      ...user,
      learningStage: {
        ...learningStage,
        updatedAt: learningStage.updatedAt || new Date().toISOString(),
      },
    };
    this.users.set(normEmail, updated);
    this.saveToDisk();
    return updated;
  }

  /**
   * Generates a signed JWT session token.
   */
  public createSessionToken(
    userId: string,
    role: 'student' | 'admin' = 'student',
    expiresIn: '12h' | '7d' = '7d'
  ): string {
    const secret = process.env.JWT_SECRET || localSessionSecret;
    return jwt.sign({ userId, role }, secret, { expiresIn });
  }

  /**
   * Cryptographically verifies a signed JWT session token.
   */
  public verifySessionToken(token: string): { userId: string; role: 'student' | 'admin' } | null {
    if (!token) return null;
    const secret = process.env.JWT_SECRET || localSessionSecret;

    try {
      const decoded = jwt.verify(token, secret) as { userId: string; role?: 'student' | 'admin' };
      if (decoded && decoded.userId) {
        return {
          userId: decoded.userId,
          role: decoded.role === 'admin' ? 'admin' : 'student',
        };
      }
    } catch {}

    return null;
  }

  public verifyAdminCredentials(emailOrUsername: string, password?: string): boolean {
    if (!password) return false;
    const adminEmail = getAdminEmail();
    const adminPassword = getAdminPassword();
    const adminPasswordHash = getAdminPasswordHash();
    const norm = this.normalizeUsername(emailOrUsername);
    const normEmail = this.normalizeEmail(emailOrUsername);
    const isAdminId = norm === 'ivan' || norm === 'teacherivan' || normEmail === this.normalizeEmail(adminEmail);
    if (!isAdminId) return false;

    const admin = this.findByEmail(adminEmail) || this.findByUsername('ivan');
    if (admin && admin.password) {
      const check = verifyPassword(password, admin.password);
      if (check.valid) return true;
    }
    if (adminPasswordHash) {
      return verifyPassword(password, adminPasswordHash).valid;
    }
    if (adminPassword) {
      return verifyPassword(password, adminPassword).valid;
    }
    return false;
  }
}

export const userStore = new UserStore();
