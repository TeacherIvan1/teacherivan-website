import { useAuthStore } from '../modules/auth/authStore';
import { useLanguageStore, useTranslation } from '../modules/i18n/languageStore';
import { useCookieConsent } from '../context/CookieConsentContext';
import { openPrivacyRequest } from './PrivacyRequests';

export function MobileWelcome() {
  const { isEs } = useTranslation();
  const setLang = useLanguageStore((state) => state.setLang);
  const openAuthModal = useAuthStore((state) => state.openAuthModal);
  const { openLegalModal } = useCookieConsent();

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-5 bg-[var(--bg-canvas)] px-6 pt-6 pb-[calc(1.5rem+var(--ti-safe-bottom))] text-[var(--text-primary)]">
      <button type="button" lang={isEs ? 'en' : 'es'} onClick={() => setLang(isEs ? 'en' : 'es')}
        className="min-h-11 self-end rounded-xl border border-[#A7C7E7] px-4 font-semibold text-[var(--text-primary)] hover:bg-[#EEF3F8] dark:border-[#A7C7E7]/40 dark:hover:bg-[#132642]">
        {isEs ? 'English' : 'Español'}
      </button>
      <img src="/icon-192.png" width="64" height="64" alt="" />
      <h1 className="font-montserrat text-3xl font-bold">Teacher Ivan</h1>
      <p>{isEs ? 'Practica inglés con la Ruta de Aprendizaje, el Laboratorio de Voz y tus clases con Teacher Ivan.'
        : 'Practice English with the Learning Map, Voice Lab, and your classes with Teacher Ivan.'}</p>
      <button type="button" onClick={() => openAuthModal('signin')}
        className="min-h-11 rounded-xl bg-[#E09B30] p-3 font-semibold text-[#091326]">
        {isEs ? 'Iniciar sesión' : 'Sign in'}
      </button>
      <button type="button" onClick={() => openAuthModal('signup')}
        className="min-h-11 rounded-xl border border-[#A7C7E7] p-3 font-semibold">
        {isEs ? 'Crear cuenta' : 'Create account'}
      </button>
      <div className="flex flex-wrap gap-x-4 text-sm">
        <button type="button" className="min-h-11 underline" onClick={() => openLegalModal('privacy')}>{isEs ? 'Privacidad' : 'Privacy'}</button>
        <button type="button" className="min-h-11 underline" onClick={() => openLegalModal('terms')}>{isEs ? 'Términos' : 'Terms'}</button>
        <button type="button" className="min-h-11 underline" onClick={() => openLegalModal('cookies')}>Cookies</button>
        <button type="button" className="min-h-11 underline" onClick={() => openPrivacyRequest('delete_account')}>{isEs ? 'Eliminar mi cuenta' : 'Delete my account'}</button>
      </div>
    </section>
  );
}
