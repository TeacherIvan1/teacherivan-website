import { useEffect, useRef } from 'react';
import { useAiConsent } from '../modules/conversation/aiConsent';
import { useTranslation } from '../modules/i18n/languageStore';

export function AiConsentDialog() {
  const { isEs } = useTranslation();
  const { open, decide } = useAiConsent();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="ai-consent-title"
      onCancel={(event) => { event.preventDefault(); decide(false); }}
      className="w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem-var(--ti-safe-top)-var(--ti-safe-bottom))] overflow-y-auto overscroll-contain rounded-2xl border border-[#A7C7E7] bg-[#FAFAFA] p-5 font-inter text-[#1A3153] shadow-xl backdrop:bg-[#091326]/80 dark:border-[#A7C7E7]/30 dark:bg-[#132642] dark:text-[#FAFAFA]"
    >
      <h2 id="ai-consent-title" className="font-montserrat text-xl font-bold">
        {isEs ? 'Tu voz y tus ejercicios con IA' : 'Your voice and exercises with AI'}
      </h2>
      <p className="mt-3 text-sm leading-relaxed">
        {isEs
          ? 'Si aceptas, Deepgram puede procesar tu audio para transcribirlo y dar voz a las respuestas. Google Gemini procesa las transcripciones y el texto de tus ejercicios u objetivos para generar respuestas y evaluaciones. En algunas prácticas, Google también procesa el audio directamente. Las respuestas pueden contener errores. Evita compartir datos personales o sensibles.'
          : 'If you agree, Deepgram may process your audio to transcribe it and speak the replies. Google Gemini processes transcripts and exercise text or goals to generate replies and assessments. For some activities, Google also processes audio directly. Replies may contain errors. Avoid sharing personal or sensitive information.'}
      </p>
      <p className="mt-3 text-sm">
        {isEs
          ? 'Puedes seguir usando el mapa y la agenda. Para retirar el permiso, cierra esta sesión de la app o desactívalo en Privacidad.'
          : 'You can keep using the map and schedule. Close this app session or turn off AI access in Privacy to withdraw permission.'}
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus onClick={() => decide(false)} className="min-h-11 rounded-xl border border-[#A7C7E7] px-3 font-semibold text-[#1A3153] hover:bg-slate-100 dark:border-[#A7C7E7]/40 dark:text-[#FAFAFA] dark:hover:bg-[#1A3153]">
          {isEs ? 'Ahora no' : 'Not now'}
        </button>
        <button type="button" onClick={() => decide(true)} className="min-h-11 rounded-xl bg-[#E09B30] px-3 font-semibold text-[#091326]">
          {isEs ? 'Aceptar y continuar' : 'Agree and continue'}
        </button>
      </div>
    </dialog>
  );
}
