import React, { useEffect } from 'react';
import { Header } from './components/Header';
import { LandingPageView } from './components/LandingPageView';
import { CompactVoiceSimulator } from './components/CompactVoiceSimulator';
import { MobileVoiceCockpit } from './components/MobileVoiceCockpit';
import { SessionReportPanel } from './components/SessionReportPanel';
import { TeachingCard } from './components/TeachingCard';
import { TokenInspector } from './components/TokenInspector';
import { VoiceUsagePanel } from './components/VoiceUsagePanel';
import { SessionFeed } from './components/SessionFeed';
import { LiveDebugPanel } from './components/LiveDebugPanel';
import { LatencyMetricsPanel } from './components/LatencyMetricsPanel';
import { StudentReportModal } from './components/StudentReportModal';
import { SpokenAssessmentModal } from './components/SpokenAssessmentModal';
import { StudentAuthModal } from './components/StudentAuthModal';
import { DuolingoPathView } from './components/DuolingoPathView';
import { ClassSchedulerView } from './components/ClassSchedulerView';
import { LessonSimulatorModal } from './components/LessonSimulatorModal';
import { RegisteredStudentsTable } from './components/RegisteredStudentsTable';
import { AdminBookingsTable } from './components/AdminBookingsTable';
import { AdminPushNotificationPanel } from './components/AdminPushNotificationPanel';
import { PlanApprovedModal } from './components/PlanApprovedModal';
import { VersionWatcher } from './components/VersionWatcher';
import { Footer } from './components/Footer';
import { CookieConsentProvider } from './context/CookieConsentContext';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { LegalModal } from './components/LegalModal';
import { Terminal, Headphones, Compass, Calendar } from 'lucide-react';
import { API_BASE_URL } from './config/api';
import { useTranslation } from './modules/i18n/languageStore';
import { useDevModeStore } from './modules/dev/devModeStore';
import { useNavigationStore } from './modules/navigation/navigationStore';
import { useAuthStore, purgeLegacyAuthTokens } from './modules/auth/authStore';
import { useSprintStore } from './modules/sprint/sprintStore';
import { useNotificationStore } from './modules/notifications/notificationStore';
import { setupMobileAutoNotificationPrompt } from './modules/notifications/mobileNotificationAutoPrompt';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { isStoreApp } from './config/mobile';
import { NativeLinks } from './components/NativeLinks';
import { MobileWelcome } from './components/MobileWelcome';
import { AiConsentDialog } from './components/AiConsentDialog';
import { PrivacyRequests } from './components/PrivacyRequests';
import { useAiConsent } from './modules/conversation/aiConsent';
import { useConversationStore } from './modules/conversation/conversationStore';
import { personaVoicePlayer } from './modules/audio/personaVoicePlayer';
import { useReportStore } from './modules/report/reportStore';
import { saveStudentBookingsCache } from './modules/auth/vaultSync';

export const App: React.FC = () => {
  const { t, lang, isEs } = useTranslation();
  const { isDeveloperMode, toggleDeveloperMode } = useDevModeStore();
  const { activeView, setActiveView } = useNavigationStore();
  const { user, isAuthenticated, syncWithServer, openAuthModal } = useAuthStore();
  const completedStages = useSprintStore((s) => s.completedStages);
  const lastActivityDate = useSprintStore((s) => s.lastActivityDate);
  const refreshNotifications = useNotificationStore((s) => s.refreshNotifications);

  const isAdmin = user?.role === 'admin';
  const showDevMode = isAdmin && isDeveloperMode;

  // Keep <html lang="...">, document.title & SEO/OG metadata synchronized with active bilingual locale
  useEffect(() => {
    return useAuthStore.subscribe((current, previous) => {
      if (current.user?.id !== previous.user?.id) {
        useAiConsent.getState().decide(false);
        const conversation = useConversationStore.getState();
        conversation.stopSession({ skipGlobalReport: true });
        conversation.clearMessages();
        personaVoicePlayer.disconnect();
        if (isStoreApp && previous.user) {
          void useReportStore.getState().deleteAllReports();
          saveStudentBookingsCache([]);
        }
      }
    });
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = NativeApp.addListener('pause', () => {
      useConversationStore.getState().stopSession({ skipGlobalReport: true });
      personaVoicePlayer.disconnect();
    });
    return () => { void listener.then((handle) => handle.remove()).catch(() => {}); };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'es';
    document.title = t.seo.title;

    const setMeta = (selector: string, value: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el) el.setAttribute('content', value);
    };
    setMeta('meta[name="description"]', t.seo.description);
    setMeta('meta[property="og:title"]', t.seo.ogTitle);
    setMeta('meta[property="og:description"]', t.seo.ogDescription);
    setMeta('meta[name="twitter:title"]', t.seo.ogTitle);
    setMeta('meta[name="twitter:description"]', t.seo.ogDescription);
  }, [lang, t.seo]);

  useEffect(() => {
    // 0. Scrub any legacy auth/JWT tokens from localStorage/sessionStorage immediately on boot
    purgeLegacyAuthTokens();

    // 1. Silently wake up the Render backend instance on page load
    try {
      fetch(`${API_BASE_URL}/api/health`, {
        method: 'GET',
        keepalive: true,
      }).catch(() => {});
    } catch {}

    // 2. Re-sync returning student profile with server database using HttpOnly session cookie
    syncWithServer().catch(() => {});

    // 3. Handle email password-reset deep link (?resetToken=... or /reset-password?token=...)
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const resetToken =
        params.get('resetToken') ||
        (window.location.pathname.toLowerCase().includes('reset-password')
          ? params.get('token')
          : null);
      if (resetToken && resetToken.trim()) {
        openAuthModal('reset_password', { email: '', fullName: '', resetToken: resetToken.trim() });
        params.delete('resetToken');
        params.delete('token');
        const cleanPath = window.location.pathname.toLowerCase().includes('reset-password')
          ? '/'
          : window.location.pathname;
        const nextSearch = params.toString();
        const nextUrl = `${cleanPath}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', nextUrl);
      }
    }
  }, [syncWithServer, openAuthModal]);

  // Mobile (<768px) Automatic Browser Notification Permission Prompt
  useEffect(() => {
    if (isStoreApp) return;
    return setupMobileAutoNotificationPrompt(
      () => useNotificationStore.getState().requestBrowserNotifications(),
      (granted) => useNotificationStore.getState().syncBrowserPermission(granted)
    );
  }, []);

  // Real-time Plan Approval & Notification Polling
  useEffect(() => {
    if (!isAuthenticated) return;

    refreshNotifications({
      user,
      completedStages,
      lastActivityDate,
      allowToast: false,
    }).catch(() => {});

    const interval = setInterval(() => {
      syncWithServer().catch(() => {});
      refreshNotifications({
        user,
        completedStages,
        lastActivityDate,
        allowToast: true,
      }).catch(() => {});
    }, 12000);

    const handleFocus = () => {
      syncWithServer().catch(() => {});
      refreshNotifications({
        user,
        completedStages,
        lastActivityDate,
        allowToast: true,
      }).catch(() => {});
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isAuthenticated, syncWithServer, refreshNotifications, user, completedStages, lastActivityDate]);

  return (
    <CookieConsentProvider>
      <div
        className={`bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col font-inter transition-colors duration-200 ${isStoreApp ? 'pt-[env(safe-area-inset-top)]' : ''} ${
          isAuthenticated
            ? 'fixed inset-0 h-[100dvh] w-full overflow-hidden md:static md:inset-auto md:h-auto md:min-h-screen md:overflow-visible'
            : 'min-h-screen'
        }`}
      >
        {/* WCAG 2.4.1 Bypass Blocks: Visible-on-focus skip link */}
        <a href="#main-content" className="skip-to-main-link">
          {isEs ? 'Saltar al contenido principal' : 'Skip to main content'}
        </a>

        {/* Forced Client-Side Auto-Update for Returning Devices */}
        {!isStoreApp && <VersionWatcher />}

        {/* Student Plan Approval Celebratory Pop-Up Modal */}
        <PlanApprovedModal />

        {/* Student Sign-Up & Authentication Modal (Unified 2-Step Registration Flow) */}
        <StudentAuthModal />

        {/* Spoken Assessment Diagnostic Modal (Non-blocking, triggerable) */}
        <SpokenAssessmentModal />

        {/* Bilingual Privacy Policy & Cookie Policy Modal (#privacy / #cookies) */}
        <LegalModal />
        <AiConsentDialog />
        <PrivacyRequests />
        {isStoreApp && <NativeLinks />}

        {/* Authenticated Student Workspace Header (Fixed 52px mobile / 68px desktop) */}
        {isAuthenticated && <Header />}

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 flex flex-col focus:outline-none ${
            isAuthenticated ? 'min-h-0 overflow-hidden md:overflow-visible' : ''
          }`}
        >
          {/* ========================================================================= */}
          {/* NON-REGISTERED (GUEST) VIEW: AURAGATE-INSPIRED PORTAL ZOOM LANDING PAGE   */}
          {/* ========================================================================= */}
          {!isAuthenticated ? (
            isStoreApp ? <MobileWelcome /> : <LandingPageView />
          ) : (
            /* ========================================================================= */
            /* REGISTERED USERS VIEW: ROUTED STUDENT WORKSPACE                          */
            /* Mobile (< 768px): Zero-Scroll 100dvh App Shell | Desktop: Full Workspace */
            /* ========================================================================= */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden md:overflow-visible animate-in fade-in duration-200">
              {/* VIEW 1: DUOLINGO-STYLE INTERACTIVE LEARNING MAP */}
              {activeView === 'map' ? (
                <div
                  id="view-map"
                  className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain md:overflow-visible animate-in fade-in duration-200"
                >
                  <div className="max-w-5xl mx-auto w-full px-3 sm:px-6 py-4 sm:py-6">
                    <DuolingoPathView />
                  </div>
                </div>
              ) : activeView === 'schedule' ? (
                /* VIEW 2: CLASS BOOKING (14:00 - 20:00 Bolivia Time) */
                <div
                  id="view-schedule"
                  className="flex-1 min-h-0 flex flex-col overflow-hidden md:overflow-visible animate-in fade-in duration-200"
                >
                  <ClassSchedulerView />
                </div>
              ) : (
                /* VIEW 3: VOICE LAB 24/7 (Mobile: 100dvh Zero-Scroll Cockpit | Desktop: Full Simulator) */
                <div
                  id="view-simulator"
                  className="flex-1 min-h-0 flex flex-col overflow-hidden md:overflow-visible animate-in fade-in duration-200"
                >
                  {/* Mobile Single-Screen Zero-Scroll Cockpit (< 768px) */}
                  <div className="md:hidden flex-1 min-h-0 overflow-hidden">
                    <MobileVoiceCockpit />
                  </div>

                  {/* Desktop Full Simulator (>= 768px) */}
                  <div className="hidden md:flex py-6 px-4 sm:px-6 max-w-7xl mx-auto w-full flex-1 flex-col gap-6">
                  {showDevMode && (
                    <div
                      id="dev-mode-active-banner"
                      className="p-3 rounded-xl bg-[#E09B30]/15 border border-[#E09B30]/40 flex items-center justify-between gap-3 text-xs text-[#FAFAFA]"
                    >
                      <div className="flex items-center gap-2">
                        <Terminal size={15} className="text-[#E09B30]" />
                        <span className="font-semibold text-[#E09B30]">{t.devMode.activeBanner}:</span>
                        <span>{t.devMode.notice}</span>
                      </div>
                      <button
                        type="button"
                        onClick={toggleDeveloperMode}
                        className="text-[#E09B30] hover:underline font-semibold cursor-pointer"
                      >
                        {t.devMode.toggleStudent}
                      </button>
                    </div>
                  )}

                  {/* Flagship Voice Simulator Console */}
                  <CompactVoiceSimulator />

                  {/* In Developer Mode: Admin Push Notifications, Registered Students Table, Booked Classes & Telemetry */}
                  {showDevMode && (
                    <div className="mt-8 pt-8 border-t border-[#A7C7E7]/25 flex flex-col gap-6">
                      <AdminPushNotificationPanel />
                      <RegisteredStudentsTable />
                      <AdminBookingsTable />

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        <div className="lg:col-span-7 flex flex-col gap-6">
                          <SessionReportPanel />
                          <LatencyMetricsPanel />
                          <SessionFeed />
                        </div>
                        <div className="lg:col-span-5 flex flex-col gap-6">
                          <TeachingCard />
                          <TokenInspector />
                          <VoiceUsagePanel />
                          <LiveDebugPanel />
                        </div>
                      </div>
                    </div>
                  )}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Authenticated Mobile Bottom App Tab Bar (60px fixed flex footer, >= 44px touch targets) */}
        {isAuthenticated && (
          <nav
            id="mobile-portal-bottom-tabs"
            aria-label={isEs ? 'Navegación del portal' : 'Portal Navigation'}
            className="md:hidden shrink-0 z-40 h-[60px] pb-[env(safe-area-inset-bottom)] bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] grid grid-cols-3 items-center px-2 shadow-lg"
          >
            {(
              [
                { id: 'map', labelEs: 'Mapa', labelEn: 'Map', icon: Compass },
                { id: 'simulator', labelEs: 'Voz 24/7', labelEn: 'Voice Lab', icon: Headphones },
                { id: 'schedule', labelEs: 'Agendar', labelEn: 'Classes', icon: Calendar },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`mobile-tab-${tab.id}`}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl font-montserrat font-bold text-[10px] cursor-pointer transition-colors ${
                    active
                      ? 'text-[#9A6515] dark:text-[#E09B30]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{isEs ? tab.labelEs : tab.labelEn}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Automatic End-of-Session Student Report Pop-Up Modal */}
        <StudentReportModal />

        {/* Duolingo-Style Interactive Lesson Simulator Modal */}
        <LessonSimulatorModal />

        {/* 4-Column Architectural Footer: Desktop Authenticated Portal ONLY (Hidden on Mobile < 768px to guarantee 0-scroll 100dvh app shell) */}
        {isAuthenticated && !isStoreApp && (
          <div className="hidden md:block">
            <Footer />
          </div>
        )}

        {/* Brand-Aligned Cookie Consent Banner & Preferences Modal */}
        {!isStoreApp && <CookieConsentBanner />}
      </div>
    </CookieConsentProvider>
  );
};

export default App;
