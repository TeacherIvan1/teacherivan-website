import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import type { User } from './userStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type PushAudience = 'all' | 'free' | 'essential' | 'pro' | 'executive' | 'user';
export type NotificationActionView = 'path' | 'simulator' | 'lesson-generator' | 'schedule' | '';

export interface PushNotificationRecord {
  id: string;
  title: string;
  body: string;
  audience: PushAudience;
  targetUserId?: string;
  targetEmail?: string;
  actionView?: NotificationActionView;
  createdBy: string;
  createdAt: string;
  readByUserIds: string[];
}

export interface CreatePushNotificationInput {
  title: string;
  body: string;
  audience: PushAudience;
  targetUserId?: string;
  targetEmail?: string;
  actionView?: NotificationActionView;
  createdBy: string;
}

export class NotificationStore {
  private dataFilePath: string;
  private notifications: PushNotificationRecord[] = [];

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
      this.dataFilePath = path.join(dataDir, 'notifications.json');
    } else if (isTestEnv) {
      const testDir = path.join(os.tmpdir(), 'teacherivan-test-data');
      if (!fs.existsSync(testDir)) {
        fs.mkdirSync(testDir, { recursive: true });
      }
      this.dataFilePath = path.join(testDir, `notifications-${process.pid}.json`);
    } else {
      const dataDir = path.resolve(__dirname, '../../data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.dataFilePath = path.join(dataDir, 'notifications.json');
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
            this.notifications = parsed;
          }
        }
      }
    } catch (err) {
      console.error('[NotificationStore] Failed loading notifications:', err);
      this.notifications = [];
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.dataFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      // Keep latest 100 announcements
      const trimmed = this.notifications.slice(0, 100);
      this.notifications = trimmed;

      const tmpPath = `${this.dataFilePath}.${Date.now()}.${crypto.randomBytes(3).toString('hex')}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(trimmed, null, 2), 'utf8');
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
      console.error('[NotificationStore] Failed saving notifications:', err);
    }
  }

  public createNotification(input: CreatePushNotificationInput): PushNotificationRecord {
    const record: PushNotificationRecord = {
      id: `push_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      title: input.title.trim(),
      body: input.body.trim(),
      audience: input.audience || 'all',
      targetUserId: input.targetUserId?.trim() || undefined,
      targetEmail: input.targetEmail?.trim().toLowerCase() || undefined,
      actionView: input.actionView || '',
      createdBy: input.createdBy,
      createdAt: new Date().toISOString(),
      readByUserIds: [],
    };

    this.notifications.unshift(record);
    this.saveToDisk();
    return record;
  }

  public getAllNotifications(): PushNotificationRecord[] {
    return [...this.notifications];
  }

  public doesNotificationMatchUser(rec: PushNotificationRecord, user: Pick<User, 'id' | 'email' | 'plan' | 'role'>): boolean {
    if (rec.audience === 'all') return true;

    const userPlan = user.plan || (user.role === 'admin' ? 'executive' : 'free');
    if (rec.audience === 'user') {
      const idMatch = Boolean(rec.targetUserId && rec.targetUserId === user.id);
      const emailMatch = Boolean(
        rec.targetEmail && user.email && rec.targetEmail.toLowerCase() === user.email.toLowerCase()
      );
      return idMatch || emailMatch;
    }

    return rec.audience === userPlan;
  }

  public getNotificationsForUser(user: Pick<User, 'id' | 'email' | 'plan' | 'role'>): Array<PushNotificationRecord & { read: boolean }> {
    return this.notifications
      .filter((rec) => this.doesNotificationMatchUser(rec, user))
      .map((rec) => ({
        ...rec,
        read: rec.readByUserIds.includes(user.id),
      }));
  }

  public markAsRead(notificationId: string, userId: string): boolean {
    const found = this.notifications.find((n) => n.id === notificationId);
    if (!found) return false;
    if (!found.readByUserIds.includes(userId)) {
      found.readByUserIds.push(userId);
      this.saveToDisk();
    }
    return true;
  }
}

export const notificationStore = new NotificationStore();
