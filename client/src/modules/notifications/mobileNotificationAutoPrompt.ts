export const MOBILE_NOTIF_PROMPT_KEY = 'ti_mobile_notif_auto_prompted';

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.innerWidth === 'number' && window.innerWidth > 0 && window.innerWidth < 768) {
    return true;
  }
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(max-width: 767px)').matches;
  }
  return false;
}

/**
 * Automatically triggers the browser's native notification permission prompt
 * on mobile viewports when permission is still `'default'`.
 * Safe against unsupported browsers (e.g. iOS Safari non-PWA), `'denied'` states,
 * and repeated prompt loops.
 */
export function setupMobileAutoNotificationPrompt(
  onRequestPermission: () => Promise<boolean>,
  onSyncPermission?: (granted: boolean) => void
): () => void {
  if (typeof window === 'undefined' || !('Notification' in window) || !window.Notification) {
    return () => {};
  }

  const currentPermission = window.Notification.permission;
  if (currentPermission === 'granted') {
    onSyncPermission?.(true);
    return () => {};
  }
  if (currentPermission === 'denied') {
    onSyncPermission?.(false);
    return () => {};
  }

  if (!isMobileViewport()) {
    return () => {};
  }

  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(MOBILE_NOTIF_PROMPT_KEY) === '1') {
      return () => {};
    }
  } catch {}

  let triggered = false;
  const events: Array<'pointerdown' | 'click' | 'keydown'> = ['pointerdown', 'click', 'keydown'];

  const cleanup = () => {
    for (const evt of events) {
      window.removeEventListener(evt, triggerOnce);
    }
  };

  const triggerOnce = () => {
    if (triggered) return;
    triggered = true;
    cleanup();
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(MOBILE_NOTIF_PROMPT_KEY, '1');
      }
    } catch {}
    try {
      Promise.resolve(onRequestPermission()).catch(() => false);
    } catch {
      // Ignore browsers that reject notification prompts outside standalone context
    }
  };

  // Attempt immediately on mount if user activation is already active or browser allows it
  const hasActiveGesture = Boolean(
    typeof navigator !== 'undefined' &&
      (navigator as Navigator & { userActivation?: { isActive?: boolean } }).userActivation?.isActive
  );
  if (hasActiveGesture) {
    triggerOnce();
    return () => {};
  }

  for (const evt of events) {
    window.addEventListener(evt, triggerOnce, { passive: true, once: true });
  }

  return cleanup;
}
