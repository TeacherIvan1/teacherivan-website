import { useEffect, useRef, useState } from 'react';
import { getApiUrl } from '../config/api';
import { authFetch } from '../modules/auth/authHeaders';
import { useAuthStore } from '../modules/auth/authStore';
import { useTranslation } from '../modules/i18n/languageStore';

type PrivacyAction = 'delete_account' | 'access_data' | 'correct_data' | 'report_ai_content';
const privacyEvent = 'teacherivan:privacy-request';

export function openPrivacyRequest(action: PrivacyAction) {
  window.dispatchEvent(new CustomEvent(privacyEvent, { detail: action }));
}

export function PrivacyRequests() {
  const { isEs } = useTranslation();
  const { isAuthenticated, openAuthModal } = useAuthStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const resumeAfterLogin = useRef<PrivacyAction | null>(null);
  const [action, setAction] = useState<PrivacyAction | null>(null);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  useEffect(() => {
    function open(next: PrivacyAction) {
      setStatus('idle');
      setNote('');
      setAction(next);
    }
    function handleRequest(event: Event) {
      open((event as CustomEvent<PrivacyAction>).detail);
    }
    function handleHash() {
      if (location.hash === '#account-deletion') open('delete_account');
    }
    handleHash();
    window.addEventListener(privacyEvent, handleRequest);
    window.addEventListener('hashchange', handleHash);
    return () => {
      window.removeEventListener(privacyEvent, handleRequest);
      window.removeEventListener('hashchange', handleHash);
    };
  }, []);

  useEffect(() => {
    if (action && !dialog.current?.open) dialog.current?.showModal();
    else if (!action) dialog.current?.close();
  }, [action]);

  useEffect(() => {
    if (isAuthenticated && resumeAfterLogin.current) {
      setAction(resumeAfterLogin.current);
      setStatus('idle');
      resumeAfterLogin.current = null;
    }
  }, [isAuthenticated]);

  const report = action === 'report_ai_content';
  const deletion = action === 'delete_account';
  const close = () => {
    setAction(null);
    if (location.hash === '#account-deletion') {
      history.replaceState(null, '', location.pathname + location.search);
    }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus('sending');
    try {
      const response = await authFetch(getApiUrl(report ? '/api/privacy/report-ai' : '/api/privacy/account'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: action, ...(report ? { note: note.trim() } : {}) }),
      });
      setStatus(response.status === 202 ? 'sent' : 'error');
    } catch {
      setStatus('error');
    }
  };

  const title = report ? (isEs ? 'Reportar contenido de IA' : 'Report AI content')
    : deletion ? (isEs ? 'Eliminar mi cuenta' : 'Delete my account')
    : action === 'correct_data' ? (isEs ? 'Corregir mis datos' : 'Correct my data')
    : (isEs ? 'Solicitar mis datos' : 'Request my data');
  const button = 'min-h-11 rounded-xl px-3 font-semibold';

  return (
    <dialog
      ref={dialog}
      aria-labelledby="privacy-request-title"
      onCancel={(event) => { event.preventDefault(); if (status !== 'sending') close(); }}
      className="w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem-var(--ti-safe-top)-var(--ti-safe-bottom))] overflow-y-auto overscroll-contain rounded-2xl border border-[#A7C7E7] bg-[#FAFAFA] p-5 font-inter text-[#1A3153] shadow-xl backdrop:bg-[#091326]/80 dark:border-[#A7C7E7]/30 dark:bg-[#132642] dark:text-[#FAFAFA]"
    >
      <h2 id="privacy-request-title" className="font-montserrat text-xl font-bold">{title}</h2>
      {deletion && <p className="mt-3 text-sm">
        {isEs
          ? 'Puedes solicitar la eliminación permanente de tu cuenta de Teacher Ivan y los datos asociados, incluidos tu perfil, progreso y reservas. Revisaremos tu solicitud y te confirmaremos por correo. Solo conservaremos los datos exigidos por ley durante el plazo correspondiente.'
          : 'You can request permanent deletion of your Teacher Ivan account and its data, including your profile, progress, and bookings. We\'ll review your request and confirm by email. We\'ll retain any legally required records for the applicable period.'}
      </p>}
      {!isAuthenticated && !report && <p className="mt-3 text-sm">
        {isEs ? 'Inicia sesión para enviar la solicitud. Si ya no puedes acceder, escribe desde el correo de tu cuenta a ' : 'Sign in to send your request. If you no longer have access, email us from your account address at '}
        <a className="break-all font-semibold underline" href="mailto:ivan@teacherivan.com">ivan@teacherivan.com</a>.
      </p>}
      <form onSubmit={submit} className="mt-4 space-y-3">
        {report && status !== 'sent' && (
          <label className="block text-sm font-semibold">
            {isEs ? 'Describe la respuesta que quieres reportar' : 'Describe the response you want to report'}
            <textarea
              value={note}
              required
              maxLength={1000}
              rows={4}
              onChange={(event) => setNote(event.target.value)}
              className="mt-2 w-full rounded-lg border border-[#A7C7E7] bg-white p-2 text-base text-[#1A3153] dark:border-[#A7C7E7]/40 dark:bg-[#0d1829] dark:text-[#FAFAFA] dark:placeholder:text-[#A7C7E7]/60"
            />
            <span className="font-normal">{isEs ? 'Omite datos personales.' : 'Leave out personal information.'}</span>
          </label>
        )}
        {status === 'sent' && <p role="status" className="text-sm">{report
          ? (isEs ? 'Recibimos tu reporte. Gracias por avisarnos.' : 'We received your report. Thank you for flagging it.')
          : (isEs ? 'Recibimos tu solicitud. Te responderemos por correo.' : 'We received your request. We\'ll reply by email.')}</p>}
        {status === 'error' && <p role="alert" className="text-sm">{isEs
          ? 'No pudimos enviar tu solicitud. Revisa tu conexión e inténtalo de nuevo.'
          : 'We couldn\'t send your request. Check your connection and try again.'}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={status === 'sending'} onClick={close} className={`${button} border border-[#A7C7E7] text-[#1A3153] hover:bg-slate-100 dark:border-[#A7C7E7]/40 dark:text-[#FAFAFA] dark:hover:bg-[#1A3153]`}>
            {status === 'sent' ? (isEs ? 'Cerrar' : 'Close') : (isEs ? 'Cancelar' : 'Cancel')}
          </button>
          {!isAuthenticated && !report ? (
            <button type="button" onClick={() => {
              resumeAfterLogin.current = action;
              close();
              openAuthModal('signin');
            }} className={`${button} bg-[#E09B30] text-[#091326]`}>
              {isEs ? 'Iniciar sesión' : 'Sign in'}
            </button>
          ) : status !== 'sent' && (
            <button type="submit" disabled={status === 'sending' || (report && !note.trim())} className={`${button} bg-[#E09B30] text-[#091326] disabled:opacity-60`}>
              {status === 'sending' ? (isEs ? 'Enviando…' : 'Sending…') : deletion
                ? (isEs ? 'Solicitar eliminación' : 'Request deletion')
                : (isEs ? 'Enviar' : 'Send')}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
