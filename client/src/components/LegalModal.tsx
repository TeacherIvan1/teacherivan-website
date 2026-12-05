import React, { useEffect } from 'react';
import { ShieldCheck, FileText, BookOpen, X, MessageCircle, Mail, SlidersHorizontal } from 'lucide-react';
import { useCookieConsent } from '../context/CookieConsentContext';
import { useTranslation } from '../modules/i18n/languageStore';
import { useScrollLock } from '../hooks/useScrollLock';
import { getGeneralWhatsAppUrl } from '../utils/whatsapp';

export const LegalModal: React.FC = () => {
  const { activeLegalModal, openLegalModal, closeLegalModal, openCookiePreferences } = useCookieConsent();
  const { isEs } = useTranslation();

  const isOpen = activeLegalModal !== null;
  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLegalModal();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeLegalModal]);

  if (!isOpen) return null;

  const isTerms = activeLegalModal === 'terms';
  const isPrivacy = activeLegalModal === 'privacy';

  return (
    <div
      id="legal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#091326]/85 backdrop-blur-md animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeLegalModal();
        }
      }}
    >
      <div
        id="legal-modal-card"
        data-lenis-prevent
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto overscroll-contain rounded-3xl bg-[#FAFAFA] dark:bg-[#1A3153] text-[#1A3153] dark:text-[#FAFAFA] border border-[#A7C7E7]/40 p-6 sm:p-8 shadow-2xl flex flex-col gap-5"
      >
        {/* Top Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#1A3153]/15 dark:border-[#A7C7E7]/25">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#1A3153] dark:bg-[#091326] border border-[#E09B30] flex items-center justify-center text-[#E09B30]">
              {isTerms ? <BookOpen size={20} /> : isPrivacy ? <ShieldCheck size={20} /> : <FileText size={20} />}
            </div>
            <div>
              <h2
                id="legal-modal-title"
                className="font-montserrat font-extrabold text-lg sm:text-xl tracking-tight"
              >
                {isTerms
                  ? isEs
                    ? 'Términos y Condiciones'
                    : 'Terms of Service'
                  : isPrivacy
                  ? isEs
                    ? 'Política de Privacidad'
                    : 'Privacy Policy'
                  : isEs
                  ? 'Política de Cookies'
                  : 'Cookie Policy'}
              </h2>
              <p className="font-inter text-xs text-[#4A5568] dark:text-[#A7C7E7]">
                teacherivan.com • {isEs ? 'Última actualización: Diciembre 2026' : 'Last updated: December 2026'}
              </p>
            </div>
          </div>

          <button
            id="close-legal-modal-btn"
            type="button"
            onClick={closeLegalModal}
            className="w-11 h-11 rounded-full bg-[#1A3153]/10 dark:bg-[#091326] hover:bg-[#E09B30] hover:text-[#091326] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label={isEs ? 'Cerrar' : 'Close'}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Policy 3-Tab Switcher */}
        <div className="flex flex-wrap sm:flex-nowrap p-1 rounded-2xl bg-[#1A3153]/10 dark:bg-[#091326] border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 gap-1">
          <button
            id="legal-tab-terms"
            type="button"
            onClick={() => openLegalModal('terms')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-montserrat font-bold uppercase tracking-wider transition-all cursor-pointer ${
              isTerms
                ? 'bg-[#E09B30] text-[#091326] shadow-sm'
                : 'text-[#4A5568] dark:text-[#A7C7E7] hover:text-[#1A3153] dark:hover:text-[#FAFAFA]'
            }`}
          >
            {isEs ? 'Términos' : 'Terms'}
          </button>
          <button
            id="legal-tab-privacy"
            type="button"
            onClick={() => openLegalModal('privacy')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-montserrat font-bold uppercase tracking-wider transition-all cursor-pointer ${
              isPrivacy
                ? 'bg-[#E09B30] text-[#091326] shadow-sm'
                : 'text-[#4A5568] dark:text-[#A7C7E7] hover:text-[#1A3153] dark:hover:text-[#FAFAFA]'
            }`}
          >
            {isEs ? 'Privacidad' : 'Privacy'}
          </button>
          <button
            id="legal-tab-cookies"
            type="button"
            onClick={() => openLegalModal('cookies')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-montserrat font-bold uppercase tracking-wider transition-all cursor-pointer ${
              !isTerms && !isPrivacy
                ? 'bg-[#E09B30] text-[#091326] shadow-sm'
                : 'text-[#4A5568] dark:text-[#A7C7E7] hover:text-[#1A3153] dark:hover:text-[#FAFAFA]'
            }`}
          >
            {isEs ? 'Cookies' : 'Cookies'}
          </button>
        </div>

        {/* Document Content */}
        {isTerms ? (
          <div id="terms-of-service-content" className="space-y-4 font-inter text-xs sm:text-sm text-[#4A5568] dark:text-[#A7C7E7] leading-relaxed">
            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '1. Alcance del Servicio y Método Bicrónico' : '1. Service Scope & Bicronic Method'}
              </h3>
              <p>
                {isEs
                  ? 'teacherivan.com brinda acceso educativo al Laboratorio de Voz IA 24/7 con Teacher Ivan y Emma, el Generador de Lecciones y Fichas Imprimibles MCER (A1–C1), el Mapa de Aprendizaje autónomo en Mi Ruta y clases 1-a-1 en vivo mediante reserva previa.'
                  : 'teacherivan.com provides educational access to the 24/7 AI Voice Lab with Teacher Ivan and Emma, the CEFR (A1–C1) Custom Lesson & Printable Worksheet Generator, the interactive My Path Learning Map, and scheduled 1-on-1 live coaching.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '2. Planes Mensuales y Cuotas de Clases 1-a-1' : '2. Monthly Plans & 1-on-1 Class Quotas'}
              </h3>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <strong>{isEs ? 'Cuenta Gratuita:' : 'Free Account:'}</strong>{' '}
                  {isEs
                    ? 'Diagnóstico hablado de 90s y hasta 5 sesiones diarias de práctica autónoma.'
                    : '90s spoken diagnostic and up to 5 daily autonomous practice sessions.'}
                </li>
                <li>
                  <strong>Essential (300 BOB / $45 USD):</strong>{' '}
                  {isEs
                    ? 'Acceso 24/7 ilimitado al Laboratorio de Voz, Mapa de Aprendizaje y Generador de Lecciones/Fichas (0 clases 1-a-1 en vivo).'
                    : 'Unlimited 24/7 access to Voice Lab, Learning Map, and Custom Lesson/Worksheet Generator (0 live 1-on-1 classes).'}
                </li>
                <li>
                  <strong>Pro (580 BOB / $85 USD):</strong>{' '}
                  {isEs
                    ? 'Todo lo incluido en Essential más 3 clases 1-a-1 en vivo por semana (Lun–Vie, 14:00–20:00 BOT).'
                    : 'Everything in Essential plus 3 live 1-on-1 classes per week (Mon–Fri, 14:00–20:00 BOT).'}
                </li>
                <li>
                  <strong>Executive (850 BOB / $125 USD):</strong>{' '}
                  {isEs
                    ? 'Todo lo incluido en Essential más 5 clases 1-a-1 en vivo por semana (Lun–Vie, 14:00–20:00 BOT).'
                    : 'Everything in Essential plus 5 live 1-on-1 classes per week (Mon–Fri, 14:00–20:00 BOT).'}
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '3. Reservas, Reprogramación y Uso Aceptable' : '3. Bookings, Rescheduling & Acceptable Use'}
              </h3>
              <p>
                {isEs
                  ? 'Las clases 1-a-1 se agendan según disponibilidad de lunes a viernes (14:00–20:00 hora de Bolivia). Si necesitas reprogramar, puedes cancelar tu reserva en el calendario del portal o coordinar directamente por WhatsApp (+591 72878330) con anticipación. Los materiales y fichas generadas son para uso personal de estudio y no deben revenderse ni usarse para automatizar abuso del servicio.'
                  : '1-on-1 classes are booked subject to Monday–Friday availability (14:00–20:00 Bolivia Time). You can reschedule or cancel via the portal calendar or coordinate directly on WhatsApp (+591 72878330) in advance. Generated lessons and printable worksheets are licensed for personal study only and must not be resold or abused with automated scraping.'}
              </p>
            </div>
          </div>
        ) : isPrivacy ? (
          <div id="privacy-policy-content" className="space-y-4 font-inter text-xs sm:text-sm text-[#4A5568] dark:text-[#A7C7E7] leading-relaxed">
            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '1. Datos Personales que Recopilamos' : '1. Personal Data We Collect'}
              </h3>
              <p>
                {isEs
                  ? 'Para brindarte acceso a tu ruta personalizada de aprendizaje, al Generador de Lecciones, al Laboratorio de Voz 24/7 y al calendario de clases 1-a-1 con Teacher Ivan, recopilamos únicamente la información necesaria:'
                  : 'To provide your personalized learning roadmap, Custom Lesson Generator, 24/7 Voice Lab access, and 1-on-1 class scheduling with Teacher Ivan, we collect only essential information:'}
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <strong>{isEs ? 'Autenticación y Perfil:' : 'Authentication & Profile:'}</strong>{' '}
                  {isEs
                    ? 'Nombre completo, nombre de usuario, correo electrónico, número de celular (WhatsApp), fecha de nacimiento, país de residencia y, si eliges Google Sign-In, tu identificador verificado de Google OAuth. Las contraseñas se cifran con scrypt y los enlaces de recuperación por correo expiran en 60 minutos y son de un solo uso.'
                    : 'Full name, username, email address, phone number (WhatsApp), date of birth, country of residence, and verified Google OAuth profile if you sign in with Google. Passwords are stored using salted scrypt hashes and email recovery tokens expire in 60 minutes after a single use.'}
                </li>
                <li>
                  <strong>{isEs ? 'Objetivos de Aprendizaje y Lecciones:' : 'Learning Goals & Custom Lessons:'}</strong>{' '}
                  {isEs
                    ? 'Nivel meta (MCER A1 a C1 / IELTS), objetivo principal, habilidad prioritaria, objetivo personal y las lecciones o fichas que generes en tu cuenta.'
                    : 'Target CEFR level (A1 to C1 / IELTS), primary goal, focus skill, personal objective, and custom lessons or worksheets you generate.'}
                </li>
                <li>
                  <strong>{isEs ? 'Procesamiento de Voz en Tiempo Real:' : 'Real-Time Voice Processing:'}</strong>{' '}
                  {isEs
                    ? 'Durante las sesiones en el Laboratorio de Voz 24/7 con Teacher Ivan y Emma, tu audio se procesa en tiempo real para generar respuestas conversacionales, corrección natural al instante y reportes de fluidez. Nunca vendemos ni compartimos tu voz con terceros.'
                    : 'During 24/7 Voice Lab sessions with Teacher Ivan and Emma, your voice audio is processed in real time to deliver spoken replies, instant natural corrections, and fluency reports. We never sell or share voice data with third parties.'}
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '2. Almacenamiento en la Nube, Hojas Académicas y Notificaciones' : '2. Cloud Storage, Spreadsheet Roster & Notifications'}
              </h3>
              <p>
                {isEs
                  ? 'Las comunicaciones se protegen con cifrado TLS/HTTPS y cookies HttpOnly (ti_session). Los perfiles académicos y reservas se almacenan en archivos seguros del servidor y en el registro privado de Google Sheets de Teacher Ivan exclusivamente para seguimiento pedagógico. También podemos enviarte avisos dentro de la app sobre rachas de estudio, lecciones pendientes, recordatorios de reserva de fin de semana o comunicados enviados por Teacher Ivan; en dispositivos móviles, la app solicita automáticamente el permiso nativo de notificaciones del navegador para entregarte estas alertas (puedes revocarlo en cualquier momento desde tu navegador).'
                  : 'All traffic is encrypted over TLS/HTTPS with HttpOnly cookies (ti_session). Student profiles and bookings are persisted in protected server storage and Teacher Ivan’s private Google Sheets coaching roster solely for educational delivery. We may also display in-app announcements from Teacher Ivan and automated reminders for study streaks, pending lessons, and weekend 1-on-1 booking windows; on mobile devices, the app automatically requests native browser notification permission to deliver these reminders, which you can revoke at any time in your browser or device settings.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '3. Tus Derechos y Eliminación de Datos' : '3. Your Rights & Data Deletion'}
              </h3>
              <p>
                {isEs
                  ? 'Puedes solicitar en cualquier momento la consulta, actualización o eliminación definitiva de tu cuenta y datos académicos escribiendo directamente a Teacher Ivan por WhatsApp (+591 72878330) o al correo ivan@teacherivan.com.'
                  : 'You may request access, correction, or permanent deletion of your account and academic records at any time by contacting Teacher Ivan via WhatsApp (+591 72878330) or email at ivan@teacherivan.com.'}
              </p>
            </div>
          </div>
        ) : (
          <div id="cookie-policy-content" className="space-y-4 font-inter text-xs sm:text-sm text-[#4A5568] dark:text-[#A7C7E7] leading-relaxed">
            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs
                  ? '1. Cookies Estrictamente Necesarias y Almacenamiento Local'
                  : '1. Strictly Necessary Cookies & Browser Storage'}
              </h3>
              <p>
                {isEs
                  ? 'Utilizamos la cookie de sesión HttpOnly "ti_session" (duración: 7 días) para autenticar tu cuenta de estudiante de forma segura sin exponer credenciales en scripts externos. Además guardamos en el almacenamiento local de tu navegador tus preferencias de idioma (ES/EN), tema claro/oscuro, elección de cookies, progreso de lecciones en Mi Ruta, fichas generadas y estado de lectura de notificaciones.'
                  : 'We use the HttpOnly session cookie "ti_session" (7-day duration) to authenticate your account securely without exposing secrets to scripts. We also store non-sensitive browser preferences (ES/EN language, light/dark theme, cookie consent, My Path progress, saved custom lessons, and notification read/dismiss state) locally in your browser.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs
                  ? '2. Cookies Analíticas Opcionales (Google Analytics 4)'
                  : '2. Optional Analytics Cookies (Google Analytics 4)'}
              </h3>
              <p>
                {isEs
                  ? 'Solo si seleccionas "Aceptar todas" o habilitas las cookies analíticas en la configuración, cargamos Google Analytics 4 (con anonimización de IP) para medir métricas generales de uso (registro, selección de planes y apertura del tutor de voz). Si eliges "Solo esenciales", Google Analytics no se carga en absoluto.'
                  : 'Only if you click "Accept All" or enable analytics cookies in preferences, we load Google Analytics 4 (with IP anonymization) to measure aggregate platform engagement (sign-ups, plan selection, and voice tutor launches). If you choose "Essential Only", Google Analytics is never loaded.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs
                  ? '3. Notificaciones Web del Navegador (Solicitud Automática en Móviles)'
                  : '3. Browser Web Push Notifications (Automatic Mobile Prompt)'}
              </h3>
              <p>
                {isEs
                  ? 'En dispositivos móviles (< 768px) cuyo navegador soporte la API nativa de notificaciones y aún no tengan una decisión guardada, teacherivan.com solicita automáticamente el permiso nativo del navegador para enviarte recordatorios de estudio, alertas de racha o lecciones pendientes, y avisos de clases o comunicados de Teacher Ivan. Guardamos tus preferencias de recordatorios y estado de lectura en almacenamiento local (ti_notif_prefs, ti_notif_read_ids, ti_notif_dismissed_ids) sin rastreadores publicitarios de terceros. Puedes silenciar o revocar estos permisos en cualquier momento desde la configuración de sitio de tu navegador (icono de candado o ajustes junto a la barra de dirección → Notificaciones) o desde el Centro de Notificaciones dentro de la plataforma.'
                  : 'On mobile devices (< 768px) whose browser supports the native Notification API and still has a "default" permission state, teacherivan.com automatically triggers the browser’s native notification permission request so we can deliver learning reminders, streak and pending-lesson alerts, and class or platform announcements from Teacher Ivan. Your reminder preferences and notification read/dismiss state are stored in local browser storage (ti_notif_prefs, ti_notif_read_ids, ti_notif_dismissed_ids) without third-party ad trackers. You can mute, manage, or revoke browser notification permissions at any time in your device or browser site settings (tap the lock/settings icon in the address bar → Notifications) or inside the in-app Notification Center.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                  {isEs ? '4. Modificar o Revocar tu Consentimiento' : '4. Change or Revoke Your Consent'}
                </h3>
                <p className="text-xs">
                  {isEs
                    ? 'Puedes actualizar tus preferencias de cookies y recordatorios en cualquier momento.'
                    : 'You can update your cookie and reminder preferences at any time.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  closeLegalModal();
                  openCookiePreferences();
                }}
                className="px-4 py-2 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <SlidersHorizontal size={13} />
                <span>{isEs ? 'Configurar Cookies' : 'Cookie Settings'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Footer Contact & Close */}
        <div className="pt-4 border-t border-[#1A3153]/15 dark:border-[#A7C7E7]/25 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <a
              href={getGeneralWhatsAppUrl(isEs ? 'es' : 'en')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-montserrat font-bold text-[#9A6515] dark:text-[#E09B30] hover:underline"
            >
              <MessageCircle size={14} />
              <span>WhatsApp +591 72878330</span>
            </a>
            <a
              href="mailto:ivan@teacherivan.com"
              className="inline-flex items-center gap-1.5 font-inter font-medium text-[#4A5568] dark:text-[#A7C7E7] hover:underline"
            >
              <Mail size={14} />
              <span>ivan@teacherivan.com</span>
            </a>
          </div>

          <button
            id="legal-modal-done-btn"
            type="button"
            onClick={closeLegalModal}
            className="px-6 py-2.5 rounded-full bg-[#1A3153] dark:bg-[#E09B30] text-[#FAFAFA] dark:text-[#091326] font-montserrat font-bold text-xs uppercase tracking-wider cursor-pointer"
          >
            {isEs ? 'Entendido' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default LegalModal;
