import { useEffect, useState } from 'react';
import { getApiUrl } from '../config/api';
import { authFetch } from '../modules/auth/authHeaders';
import { useTranslation } from '../modules/i18n/languageStore';

interface Usage {
  month: string;
  sttSeconds: number;
  ttsCharacters: number;
  estimatedUsd: number;
  monthlyBudgetUsd: number;
  warning: boolean;
}

export function VoiceUsagePanel() {
  const { isEs } = useTranslation();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await authFetch(getApiUrl('/api/voice/usage'), { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) { setUsage(data); setFailed(false); }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 30000);
    return () => { clearInterval(timer); controller.abort(); };
  }, []);
  const currency = new Intl.NumberFormat(isEs ? 'es-BO' : 'en-US', { style: 'currency', currency: 'USD' });
  return (
    <section className="glass-panel min-w-0 space-y-2 p-4" aria-labelledby="voice-usage-title">
      <h2 id="voice-usage-title" className="font-montserrat font-bold">{isEs ? 'Uso mensual de voz' : 'Monthly voice usage'}</h2>
      {failed && <p role="status">{isEs ? 'No pudimos actualizar el consumo.' : 'Usage could not be refreshed.'}</p>}
      {usage && <>
        <p className={usage.warning ? 'font-semibold text-[#9A6515] dark:text-[#E09B30]' : ''}>
          {usage.month} · {currency.format(usage.estimatedUsd)} / {currency.format(usage.monthlyBudgetUsd)}
        </p>
        <p>{isEs ? 'Segundos de audio reservados' : 'Reserved audio seconds'} · {usage.sttSeconds}</p>
        <p>{isEs ? 'Caracteres de voz reservados' : 'Reserved speech characters'} · {usage.ttsCharacters}</p>
      </>}
    </section>
  );
}
