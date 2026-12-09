import { isStoreApp } from '../../config/mobile';

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export interface NativeNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

export function isBrowserNotificationSupported(): boolean {
  return !isStoreApp && typeof window !== 'undefined' && 'Notification' in window && Boolean(window.Notification);
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (!isBrowserNotificationSupported()) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (!isBrowserNotificationSupported()) {
    return 'unsupported';
  }
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission || 'default';
  }
}

/**
 * Displays an OS-level browser notification reliably across both desktop and mobile browsers.
 * Android Chrome throws `TypeError: Illegal constructor` for `new Notification(...)`, so active
 * ServiceWorkerRegistration.showNotification(...) is attempted first whenever available.
 */
export async function showNativeBrowserNotification(
  payload: NativeNotificationPayload
): Promise<boolean> {
  if (getBrowserNotificationPermission() !== 'granted') {
    return false;
  }

  const title = (payload.title || '').trim() || 'Teacher Ivan';
  const body = (payload.body || '').trim();
  const tag = payload.tag || 'ti-alert';
  const url = payload.url || '/';

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await Promise.race<ServiceWorkerRegistration | undefined>([
          navigator.serviceWorker.ready,
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 2000)),
        ]);
      }

      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag,
          renotify: true,
          data: { url },
        } as NotificationOptions);
        return true;
      }
    } catch {
      // Fall through to standard Notification constructor for desktop environments
    }
  }

  try {
    new window.Notification(title, {
      body,
      icon: '/icon-192.png',
      tag,
    });
    return true;
  } catch {
    return false;
  }
}
