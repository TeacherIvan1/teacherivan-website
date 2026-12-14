import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  X,
  CheckCheck,
  Check,
  Calendar,
  Flame,
  BookOpen,
  Megaphone,
  ArrowRight,
  BellOff,
} from 'lucide-react';
import { useNotificationStore, type AppNotification } from '../modules/notifications/notificationStore';
import { getBrowserNotificationPermission } from '../modules/notifications/nativeNotification';
import { useNavigationStore } from '../modules/navigation/navigationStore';
import { useTranslation } from '../modules/i18n/languageStore';
import { useScrollLock } from '../hooks/useScrollLock';

export const NotificationBellButton: React.FC<{ variant?: 'mobile' | 'desktop' }> = ({
  variant = 'desktop',
}) => {
  const { isEs } = useTranslation();
  const notifications = useNotificationStore((s) => s.notifications);
  const isCenterOpen = useNotificationStore((s) => s.isCenterOpen);
  const toggleCenter = useNotificationStore((s) => s.toggleCenter);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const buttonId =
    variant === 'mobile' ? 'mobile-notification-center-btn' : 'notification-center-btn';

  return (
    <button
      id={buttonId}
      type="button"
      data-notification-bell-trigger="true"
      onClick={(e) => {
        e.stopPropagation();
        toggleCenter();
      }}
      aria-label={isEs ? 'Abrir centro de notificaciones' : 'Open notifications'}
      aria-expanded={isCenterOpen}
      aria-haspopup="dialog"
      aria-controls="notification-center-popover"
      className={`relative flex items-center justify-center rounded-xl hover:bg-current/10 transition-colors text-current cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E09B30] ${
        variant === 'mobile'
          ? 'min-w-[44px] min-h-[44px] p-2'
          : 'min-w-[40px] min-h-[40px] p-2'
      }`}
      title={isEs ? 'Notificaciones y recordatorios' : 'Notifications & reminders'}
    >
      <Bell size={18} aria-hidden="true" />
      {unreadCount > 0 && (
        <span
          id={variant === 'mobile' ? 'mobile-notification-unread-badge' : 'notification-unread-badge'}
          className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-black text-[10px] leading-4 text-center shadow-sm pointer-events-none"
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </button>
  );
};

export const NotificationCenterHost: React.FC = () => {
  const { isEs } = useTranslation();
  const { setActiveView } = useNavigationStore();
  const {
    notifications,
    activeToast,
    isCenterOpen,
    prefs,
    setCenterOpen,
    dismissToast,
    markRead,
    markAllRead,
    dismissNotification,
    toggleRemindersEnabled,
    requestBrowserNotifications,
    sendTestNotification,
  } = useNotificationStore();

  const popoverRef = useRef<HTMLDivElement>(null);
  useScrollLock(isCenterOpen);

  useEffect(() => {
    if (!isCenterOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-notification-bell-trigger="true"]')) {
        return;
      }
      if (popoverRef.current && !popoverRef.current.contains(target as Node)) {
        setCenterOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCenterOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isCenterOpen, setCenterOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const browserPermission = getBrowserNotificationPermission();

  const handleNotificationAction = (n: AppNotification) => {
    markRead(n.id);
    if (n.actionView) {
      setActiveView(n.actionView);
    }
    setCenterOpen(false);
    dismissToast();
  };

  const renderIcon = (n: AppNotification) => {
    if (n.source === 'admin_push') {
      return <Megaphone size={15} className="text-[#E09B30]" aria-hidden="true" />;
    }
    if (n.kind === 'weekend_booking') {
      return <Calendar size={15} className="text-[#E09B30]" aria-hidden="true" />;
    }
    if (n.kind === 'streak_risk' || n.kind === 'streak_milestone') {
      return <Flame size={15} className="text-[#E09B30]" aria-hidden="true" />;
    }
    return <BookOpen size={15} className="text-[#E09B30]" aria-hidden="true" />;
  };

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <>
      {isCenterOpen && (
        <>
        <div
          aria-hidden="true"
          onClick={() => setCenterOpen(false)}
          className="fixed inset-0 z-[129] bg-[#091326]/20"
        />
        <div
          ref={popoverRef}
          id="notification-center-popover"
          role="dialog"
          aria-modal="false"
          aria-label={isEs ? 'Notificaciones y recordatorios' : 'Notifications & reminders'}
          data-lenis-prevent
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          className="fixed top-[calc(58px+var(--ti-safe-top))] lg:top-[74px] right-3 lg:right-6 w-[calc(100vw-24px)] sm:w-96 max-h-[min(75dvh,calc(100dvh-74px-var(--ti-safe-top)-var(--ti-safe-bottom)))] rounded-2xl bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] shadow-2xl z-[130] flex flex-col overflow-hidden animate-in fade-in duration-150"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#1A3153] text-[#FAFAFA] border-b border-[#A7C7E7]/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bell size={15} className="text-[#E09B30] shrink-0" aria-hidden="true" />
              <span className="font-montserrat font-extrabold text-xs uppercase tracking-wider truncate">
                {isEs ? 'Notificaciones y Recordatorios' : 'Notifications & Reminders'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {unreadCount > 0 && (
                <button
                  id="mark-all-notifications-read-btn"
                  type="button"
                  onClick={markAllRead}
                  className="text-[11px] font-semibold text-[#A7C7E7] hover:text-[#E09B30] inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck size={13} aria-hidden="true" />
                  <span>{isEs ? 'Marcar leídas' : 'Mark all read'}</span>
                </button>
              )}
              <button
                id="close-notification-center-btn"
                type="button"
                onClick={() => setCenterOpen(false)}
                aria-label={isEs ? 'Cerrar notificaciones' : 'Close notifications'}
                className="p-1 rounded-lg hover:bg-white/10 text-[#FAFAFA] cursor-pointer"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Explicit Mobile + Desktop Browser Permission CTA Banner when still 'default' */}
          {browserPermission === 'default' && (
            <div className="px-4 py-2.5 bg-[#E09B30]/15 border-b border-[#E09B30]/40 flex items-center justify-between gap-2.5">
              <span className="font-inter text-[11px] font-medium text-[var(--text-primary)] leading-snug">
                {isEs
                  ? 'Activa alertas en tu teléfono o navegador para no perder tu racha ni tus clases.'
                  : 'Enable device notifications so you never miss classes or your daily streak.'}
              </span>
              <button
                id="banner-enable-notifications-btn"
                type="button"
                onClick={() => void requestBrowserNotifications(isEs)}
                className="min-h-[40px] px-3 py-1.5 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-extrabold text-[11px] shrink-0 cursor-pointer shadow-xs"
              >
                {isEs ? 'Activar' : 'Enable'}
              </button>
            </div>
          )}

          {/* Notification List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 overscroll-contain">
            {notifications.length === 0 ? (
              <div
                id="notifications-empty-state"
                className="py-8 text-center space-y-2 text-xs text-[var(--text-secondary)]"
              >
                <BellOff size={22} className="mx-auto opacity-50" aria-hidden="true" />
                <p>
                  {isEs
                    ? 'Todo al día. No tienes avisos pendientes.'
                    : 'All caught up! No pending notifications.'}
                </p>
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border transition-colors space-y-2 ${
                    n.read
                      ? 'bg-[var(--bg-sunken)]/60 border-[var(--border-hairline)] opacity-85'
                      : 'bg-[var(--bg-surface)] border-[#E09B30]/60 shadow-sm'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[#1A3153] flex items-center justify-center shrink-0 mt-0.5">
                        {renderIcon(n)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-montserrat font-bold text-xs text-[var(--text-primary)] leading-snug">
                            {isEs ? n.titleEs : n.titleEn}
                          </span>
                          {!n.read && (
                            <span
                              aria-label={isEs ? 'No leída' : 'Unread'}
                              className="w-1.5 h-1.5 rounded-full bg-[#E09B30] shrink-0"
                            />
                          )}
                        </div>
                        <p className="font-inter text-[11px] text-[var(--text-secondary)] leading-relaxed mt-0.5">
                          {isEs ? n.bodyEs : n.bodyEn}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => dismissNotification(n.id)}
                      aria-label={isEs ? 'Descartar' : 'Dismiss'}
                      className="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {!n.read ? (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        className="text-[11px] font-inter font-semibold text-[var(--text-secondary)] hover:text-[#9A6515] dark:hover:text-[#E09B30] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check size={12} aria-hidden="true" />
                        <span>{isEs ? 'Marcar como leída' : 'Mark read'}</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    {n.actionView && (
                      <button
                        type="button"
                        onClick={() => handleNotificationAction(n)}
                        className="px-3 py-1 rounded-full bg-[#E09B30]/15 hover:bg-[#E09B30] text-[#9A6515] dark:text-[#E09B30] hover:text-[#091326] font-montserrat font-bold text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <span>
                          {n.actionView === 'schedule'
                            ? isEs
                              ? 'Ir a Agendar'
                              : 'Book Class'
                            : n.actionView === 'simulator'
                            ? isEs
                              ? 'Abrir Voz 24/7'
                              : 'Open Voice Lab'
                            : isEs
                            ? 'Ver Mapa Interactivo'
                            : 'Open Map'}
                        </span>
                        <ArrowRight size={11} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Preferences Footer */}
          <div className="px-4 py-2.5 bg-[var(--bg-sunken)] border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="inline-flex items-center gap-2 font-inter text-[var(--text-secondary)]">
              <button
                id="toggle-smart-reminders-btn"
                type="button"
                role="switch"
                aria-checked={prefs.remindersEnabled}
                aria-label={isEs ? 'Recordatorios automáticos' : 'Smart reminders'}
                onClick={toggleRemindersEnabled}
                className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer shrink-0 ${
                  prefs.remindersEnabled ? 'bg-[#E09B30] justify-end' : 'bg-[#4A5568] justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-[#091326] shadow-xs block" />
              </button>
              <span>{isEs ? 'Recordatorios automáticos' : 'Smart reminders'}</span>
            </div>

            {/* Explicit Mobile & Desktop notification opt-in / test alert */}
            {browserPermission === 'default' && (
              <button
                id="footer-enable-notifications-btn"
                type="button"
                onClick={() => void requestBrowserNotifications(isEs)}
                className="min-h-[36px] px-3 py-1 rounded-full bg-[#1A3153] text-[#E09B30] font-montserrat font-bold text-[11px] hover:bg-[#1E3A5F] cursor-pointer"
              >
                {isEs ? 'Activar alertas en dispositivo' : 'Enable device alerts'}
              </button>
            )}

            {browserPermission === 'granted' && (
              <div className="inline-flex items-center gap-2">
                <span className="font-inter text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {isEs ? 'Alertas activas' : 'Alerts active'}
                </span>
                <button
                  id="test-browser-notification-btn"
                  type="button"
                  onClick={() => void sendTestNotification(isEs)}
                  className="font-montserrat font-bold text-[11px] text-[#9A6515] dark:text-[#E09B30] hover:underline cursor-pointer"
                >
                  {isEs ? 'Probar' : 'Test'}
                </button>
              </div>
            )}

            {browserPermission === 'denied' && (
              <span className="font-inter text-[10px] text-[var(--text-secondary)]">
                {isEs
                  ? 'Bloqueadas en navegador (avisos activos en la app)'
                  : 'Blocked in browser (in-app alerts active)'}
              </span>
            )}

            {browserPermission === 'unsupported' && (
              <span className="font-inter text-[10px] text-[var(--text-secondary)]">
                {isEs ? 'Alertas activas en la app' : 'In-app alerts active'}
              </span>
            )}
          </div>
        </div>
        </>
      )}

      {/* Non-Intrusive Toast Banner ONLY for newly received Admin Push */}
      {activeToast && (
        <div
          id="admin-push-live-toast"
          role="status"
          className="fixed bottom-[calc(5.25rem+var(--ti-safe-bottom))] md:bottom-6 right-4 z-[125] max-w-sm rounded-2xl bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30] p-4 shadow-2xl space-y-2 animate-in slide-in-from-bottom-4 duration-200"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Megaphone size={16} className="text-[#E09B30] shrink-0" aria-hidden="true" />
              <span className="font-montserrat font-extrabold text-xs text-[#E09B30] uppercase tracking-wider">
                {isEs ? 'Mensaje de Teacher Ivan' : 'Teacher Ivan Announcement'}
              </span>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              aria-label={isEs ? 'Cerrar aviso' : 'Dismiss toast'}
              className="text-[#A7C7E7] hover:text-[#FAFAFA] cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <h4 className="font-montserrat font-bold text-sm">
            {isEs ? activeToast.titleEs : activeToast.titleEn}
          </h4>
          <p className="font-inter text-xs text-[#A7C7E7] leading-relaxed">
            {isEs ? activeToast.bodyEs : activeToast.bodyEn}
          </p>
          {activeToast.actionView && (
            <button
              type="button"
              onClick={() => handleNotificationAction(activeToast)}
              className="px-3.5 py-1.5 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-extrabold text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{isEs ? 'Abrir ahora' : 'Open now'}</span>
              <ArrowRight size={12} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </>,
    document.body
  );
};

export const NotificationCenter: React.FC = () => (
  <>
    <NotificationBellButton variant="desktop" />
    <NotificationCenterHost />
  </>
);

export default NotificationCenter;
