import React, { useEffect } from 'react';
import { ShieldCheck, FileText, BookOpen, X, MessageCircle, Mail, SlidersHorizontal } from 'lucide-react';
import { useCookieConsent } from '../context/CookieConsentContext';
import { useTranslation } from '../modules/i18n/languageStore';
import { useScrollLock } from '../hooks/useScrollLock';
import { isStoreApp } from '../config/mobile';
import { openPrivacyRequest } from './PrivacyRequests';
import { useAiConsent } from '../modules/conversation/aiConsent';
import { useConversationStore } from '../modules/conversation/conversationStore';
import { personaVoicePlayer } from '../modules/audio/personaVoicePlayer';
import { getGeneralWhatsAppUrl } from '../utils/whatsapp';

export const LegalModal: React.FC = () => {
  const { activeLegalModal, openLegalModal, closeLegalModal, openCookiePreferences } = useCookieConsent();
  const { isEs } = useTranslation();
  const aiAccepted = useAiConsent((state) => state.accepted);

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
      className="fixed inset-0 z-[120] flex items-center justify-center ti-modal-backdrop-safe bg-[#091326]/85 backdrop-blur-md animate-in fade-in duration-200"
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
        className="w-full max-w-2xl max-h-full overflow-y-auto overscroll-contain rounded-3xl bg-[#FAFAFA] dark:bg-[#1A3153] text-[#1A3153] dark:text-[#FAFAFA] border border-[#A7C7E7]/40 p-6 sm:p-8 shadow-2xl flex flex-col gap-5"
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
                  ? 'teacherivan.com brinda acceso educativo al Laboratorio de Voz IA 24/7 con Teacher Ivan y Emma, el Mapa Interactivo (A1 a C1) con rutas personalizadas según tu objetivo de estudio, y clases 1-a-1 en vivo mediante reserva previa.'
                  : 'teacherivan.com provides educational access to the 24/7 AI Voice Lab with Teacher Ivan and Emma, the goal-tailored Interactive Map (CEFR A1 to C1), and scheduled 1-on-1 live coaching.'}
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
                  <strong>{isStoreApp ? 'Essential:' : 'Essential (300 BOB / $45 USD):'}</strong>{' '}
                  {isEs
                    ? 'Acceso 24/7 ilimitado al Laboratorio de Voz y al Mapa Interactivo con rutas personalizadas (A1 a C1, 0 clases 1-a-1 en vivo).'
                    : 'Unlimited 24/7 access to Voice Lab and the goal-tailored Interactive Map (A1 to C1, 0 live 1-on-1 classes).'}
                </li>
                <li>
                  <strong>{isStoreApp ? 'Pro:' : 'Pro (580 BOB / $85 USD):'}</strong>{' '}
                  {isEs
                    ? 'Todo lo incluido en Essential más 3 clases 1-a-1 en vivo por semana (lunes a viernes, 14:00 a 20:00 BOT).'
                    : 'Everything in Essential plus 3 live 1-on-1 classes per week (Monday to Friday, 14:00 to 20:00 BOT).'}
                </li>
                <li>
                  <strong>{isStoreApp ? 'Executive:' : 'Executive (850 BOB / $125 USD):'}</strong>{' '}
                  {isEs
                    ? 'Todo lo incluido en Essential más 5 clases 1-a-1 en vivo por semana (lunes a viernes, 14:00 a 20:00 BOT).'
                    : 'Everything in Essential plus 5 live 1-on-1 classes per week (Monday to Friday, 14:00 to 20:00 BOT).'}
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '3. Reservas, Reprogramación y Uso Aceptable' : '3. Bookings, Rescheduling & Acceptable Use'}
              </h3>
              <p>
                {isEs
                  ? 'Las clases 1-a-1 se agendan con al menos 4 horas de anticipación, según disponibilidad de lunes a viernes (14:00 a 20:00, hora de Bolivia). Si necesitas reprogramar, puedes cancelar o mover tu reserva en el calendario del portal con al menos 4 horas de margen, o coordinar por WhatsApp (+591 72878330). Los materiales son para uso personal de estudio.'
                  : '1-on-1 classes must be booked at least 4 hours before start time, subject to Monday to Friday availability (14:00 to 20:00 Bolivia Time). You can reschedule or cancel via the portal calendar at least 4 hours ahead, or coordinate on WhatsApp (+591 72878330). Generated materials are for personal study only.'}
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
                  ? 'Para brindarte acceso a tu Mapa Interactivo según tu objetivo, al Laboratorio de Voz 24/7 y al calendario de clases 1-a-1 con Teacher Ivan, recopilamos únicamente la información necesaria:'
                  : 'To provide your goal-tailored Interactive Map, 24/7 Voice Lab access, and 1-on-1 class scheduling with Teacher Ivan, we collect only essential information:'}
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
                    ? 'Con tu permiso explícito, Deepgram puede recibir el audio para transcribirlo y el texto de las respuestas para darles voz. Google Gemini recibe las transcripciones y el texto de ejercicios u objetivos para generar respuestas, actividades y reportes. En algunas prácticas Google también procesa el audio directamente. Los servicios gratuitos de Google pueden usar el contenido para mejorar sus productos y someterlo a revisión humana. Evita compartir información personal o sensible. Teacher Ivan no guarda grabaciones de audio.'
                    : 'With your explicit permission, Deepgram may receive audio for transcription and reply text to generate speech. Google Gemini receives transcripts and exercise text or goals to generate replies, activities, and reports. For some activities, Google also processes the audio directly. Google\'s unpaid services may use content to improve products and make it available for human review. Avoid sharing personal or sensitive information. Teacher Ivan does not store audio recordings.'}
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '2. Almacenamiento en la Nube, Hojas Académicas y Notificaciones' : '2. Cloud Storage, Spreadsheet Roster & Notifications'}
              </h3>
              <p>
                {isEs
                  ? 'Protegemos las comunicaciones con HTTPS. Guardamos perfiles y reservas en el servidor y en el registro privado de Google Sheets. Google Calendar y Meet reciben los datos necesarios para programar las clases y enviar invitaciones. Mostramos recordatorios y avisos dentro de la app. En el sitio web también puedes habilitar avisos del navegador. Usamos el correo para recuperar el acceso y gestionar solicitudes de datos y reportes.'
                  : 'We use HTTPS to protect communications. We store profiles and bookings on the server and in a private Google Sheets roster. Google Calendar and Meet receive the details needed to schedule classes and send invitations. We display reminders and announcements in the app. On the website you can also enable browser notifications. We use email for account recovery, privacy requests, and reports.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs ? '3. Tus Derechos y Eliminación de Datos' : '3. Your Rights & Data Deletion'}
              </h3>
              <p>
                {isEs
                  ? 'Puedes solicitar acceso, corrección o eliminación de tu cuenta y datos académicos aquí. Te confirmaremos por correo cuando completemos la solicitud. Conservamos los datos de la cuenta mientras esté activa y los registros exigidos por ley durante el plazo aplicable.'
                  : 'You can request access, correction, or deletion of your account and academic records here. We\'ll confirm by email when we complete your request. We keep account data while the account is active and retain legally required records for the applicable period.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-x-4">
              {([
                ['delete_account', 'Eliminar mi cuenta', 'Delete my account'],
                ['access_data', 'Solicitar mis datos', 'Request my data'],
                ['correct_data', 'Corregir mis datos', 'Correct my data'],
                ['report_ai_content', 'Reportar contenido de IA', 'Report AI content'],
              ] as const).map(([action, es, en]) => (
                <button key={action} type="button" className="min-h-11 font-semibold underline"
                  onClick={() => { closeLegalModal(); openPrivacyRequest(action); }}>
                  {isEs ? es : en}
                </button>
              ))}
              {aiAccepted && (
                <button type="button" className="min-h-11 font-semibold underline" onClick={() => {
                  useAiConsent.getState().decide(false);
                  useConversationStore.getState().stopSession({ skipGlobalReport: true });
                  useConversationStore.getState().clearMessages();
                  personaVoicePlayer.disconnect();
                }}>{isEs ? 'Desactivar permiso de IA' : 'Withdraw AI permission'}</button>
              )}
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
                  ? 'Usamos una cookie de sesión llamada "ti_session" que dura hasta 7 días. Si tu navegador bloquea esa cookie, podemos mantener la sesión en la pestaña durante hasta 12 horas. También guardamos en tu dispositivo las preferencias de idioma, apariencia, voz y cookies, el progreso de lecciones y el estado de lectura de las notificaciones.'
                  : 'We use a session cookie called "ti_session" that lasts up to 7 days. If your browser blocks that cookie, we can keep you signed in to the tab for up to 12 hours. We also store your language, appearance, voice and cookie preferences, lesson progress, and notification read status on your device.'}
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
                  ? 'En el sitio web, solo si seleccionas "Aceptar todas" o habilitas las cookies analíticas en la configuración, cargamos Google Analytics 4 (con anonimización de IP) para medir métricas generales de uso (registro, selección de planes y apertura del tutor de voz). Si eliges "Solo esenciales", Google Analytics no se carga en absoluto.'
                  : 'On the website, only if you click "Accept All" or enable analytics cookies in preferences, we load Google Analytics 4 (with IP anonymization) to measure aggregate platform engagement (sign-ups, plan selection, and voice tutor launches). If you choose "Essential Only", Google Analytics is never loaded.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#1A3153]/5 dark:bg-[#091326]/60 border border-[#1A3153]/15 dark:border-[#A7C7E7]/25 space-y-2">
              <h3 className="font-montserrat font-bold text-sm text-[#1A3153] dark:text-[#FAFAFA]">
                {isEs
                  ? '3. Notificaciones del navegador'
                  : '3. Browser Notifications'}
              </h3>
              <p>
                {isEs
                  ? 'En el sitio web puedes habilitar notificaciones del navegador en el Centro de Notificaciones y retirar el permiso desde los ajustes del navegador. La app instalada muestra recordatorios dentro del Centro de Notificaciones. Tus preferencias y estado de lectura se guardan en tu dispositivo.'
                  : 'On the website, you can enable browser notifications from the Notification Center and revoke permission from browser settings. The installed app shows reminders inside the Notification Center. Your preferences and read status are stored on your device.'}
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
              {!isStoreApp && <button
                type="button"
                onClick={() => {
                  closeLegalModal();
                  openCookiePreferences();
                }}
                className="px-4 py-2 rounded-full bg-[#E09B30] text-[#091326] font-montserrat font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <SlidersHorizontal size={13} />
                <span>{isEs ? 'Configurar Cookies' : 'Cookie Settings'}</span>
              </button>}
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
