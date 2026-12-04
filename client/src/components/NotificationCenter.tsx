import React, { useEffect, useRef } from 'react';
import {
  Bell,
  X,
  CheckCheck,
  Calendar,
  Flame,
  BookOpen,
  Megaphone,
  ArrowRight,
  BellOff,
} from 'lucide-react';
import { useNotificationStore, type AppNotification } from '../modules/notifications/notificationStore';
import { useNavigationStore } from '../modules/navigation/navigationStore';
import { useTranslation } from '../modules/i18n/languageStore';

export const NotificationCenter: React.FC = () => {
  const { isEs } = useTranslation();
  const { setActiveView } = useNavigationStore();
  const {
    notifications,
    activeToast,
    isCenterOpen,
    prefs,
    toggleCenter,
    setCenterOpen,
    dismissToast,
    markRead,
    markAllRead,
    dismissNotification,
    toggleRemindersEnabled,
    requestBrowserNotifications,
  } = useNotificationStore();

  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isCenterOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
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

  return (
    <>
      {/* Header Bell Trigger + Popover */}
      <div ref={panelRef} className="relative">
        <button
          id="notification-center-btn"
          type="button"
          onClick={toggleCenter}
          aria-label={isEs ? 'Abrir centro de notificaciones' : 'Open notifications'}
          aria-expanded={isCenterOpen}
          className="relative min-w-[40px] min-h-[40px] p-2 rounded-xl hover:bg-current/10 transition-colors flex items-center justify-center text-current cursor-pointer"
          title={isEs ? 'Notificaciones y recordatorios' : 'Notifications & reminders'}
        >
          <Bell size={18} aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              id="notification-unread-badge"
              className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-black text-[10px] leading-4 text-center shadow-sm"
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {isCenterOpen && (
          <div
            id="notification-center-popover"
            role="dialog"
            aria-label={isEs ? 'Notificaciones' : 'Notifications'}
            className="fixed sm:absolute right-3 sm:right-0 top-[56px] sm:top-full sm:mt-2 w-[calc(100vw-24px)] sm:w-96 max-h-[75dvh] rounded-2xl bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] shadow-2xl z-[110] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-[#1A3153] text-[#FAFAFA] border-b border-[#A7C7E7]/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell size={15} className="text-[#E09B30]" />
                <span className="font-montserrat font-extrabold text-xs uppercase tracking-wider">
                  {isEs ? 'Notificaciones y Recordatorios' : 'Notifications & Reminders'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-[11px] font-semibold text-[#A7C7E7] hover:text-[#E09B30] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCheck size={13} />
                    <span>{isEs ? 'Leídas' : 'Mark read'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCenterOpen(false)}
                  aria-label={isEs ? 'Cerrar' : 'Close'}
                  className="p-1 rounded-lg hover:bg-white/10 text-[#FAFAFA] cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Notification List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {notifications.length === 0 ? (
                <div className="py-8 text-center space-y-2 text-xs text-[var(--text-secondary)]">
                  <BellOff size={22} className="mx-auto opacity-50" />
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
                    className={`p-3 rounded-xl border transition-colors space-y-1.5 ${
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
                              <span className="w-1.5 h-1.5 rounded-full bg-[#E09B30] shrink-0" />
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
                        <X size={13} />
                      </button>
                    </div>

                    {n.actionView && (
                      <div className="pt-1 flex justify-end">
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
                                ? 'Abrir Simulador'
                                : 'Open Voice Lab'
                              : n.actionView === 'lesson-generator'
                              ? isEs
                                ? 'Generar Lección'
                                : 'Open Generator'
                              : isEs
                              ? 'Ver Mi Ruta'
                              : 'Open My Path'}
                          </span>
                          <ArrowRight size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Preferences Footer */}
            <div className="px-4 py-2.5 bg-[var(--bg-sunken)] border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <label className="inline-flex items-center gap-2 cursor-pointer font-inter text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={prefs.remindersEnabled}
                  onChange={toggleRemindersEnabled}
                  className="accent-[#E09B30] rounded cursor-pointer"
                />
                <span>{isEs ? 'Recordatorios automáticos' : 'Smart reminders'}</span>
              </label>

              {typeof window !== 'undefined' && 'Notification' in window && !prefs.browserPushEnabled && (
                <button
                  type="button"
                  onClick={requestBrowserNotifications}
                  className="font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] hover:underline cursor-pointer"
                >
                  {isEs ? 'Activar alertas web' : 'Enable browser alerts'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Non-Intrusive Toast Banner ONLY for newly received Admin Push */}
      {activeToast && (
        <div
          id="admin-push-live-toast"
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 z-[105] max-w-sm rounded-2xl bg-[#1A3153] text-[#FAFAFA] border-2 border-[#E09B30] p-4 shadow-2xl space-y-2 animate-in slide-in-from-bottom-4 duration-200"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Megaphone size={16} className="text-[#E09B30] shrink-0" />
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
              <X size={14} />
            </button>
          </div>
          <h4 className="font-montserrat font-bold text-sm">{isEs ? activeToast.titleEs : activeToast.titleEn}</h4>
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
              <ArrowRight size={12} />
            </button>
          )}
        </div>
      )}
    </>
  );
};

export default NotificationCenter;
