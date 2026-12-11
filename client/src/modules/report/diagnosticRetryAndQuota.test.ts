import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { GEMINI_LIVE_VAD_CONFIG } from '../live/geminiLiveClient';
import {
  TURN_END_WATCHDOG_MS,
  shouldDeferDiagnosticStop,
} from '../conversation/conversationStore';
import {
  formatQuotaBadgeLabel,
  formatQuotaResetNote,
} from '../auth/quotaDisplay';
import { useReportStore } from './reportStore';
import { trackEvent, COOKIE_CONSENT_STORAGE_KEY } from '../../utils/analytics';
import { translations } from '../i18n/translations';

describe('Diagnostic Voice, Pause, Quota & Single-Use Retry', () => {
  it('configures patient speech turn detection (>= 1500ms) and preserves last answer at 90s', () => {
    assert.ok(GEMINI_LIVE_VAD_CONFIG.silenceDurationMs >= 1500);
    assert.strictEqual(GEMINI_LIVE_VAD_CONFIG.endOfSpeechSensitivity, 'END_SENSITIVITY_LOW');
    assert.ok(TURN_END_WATCHDOG_MS > GEMINI_LIVE_VAD_CONFIG.silenceDurationMs);

    assert.strictEqual(
      shouldDeferDiagnosticStop({
        isUserSpeaking: true,
        isThinking: false,
        messages: [],
      }),
      true
    );

    assert.strictEqual(
      shouldDeferDiagnosticStop({
        isUserSpeaking: false,
        isThinking: false,
        messages: [
          {
            id: 'u1',
            role: 'user',
            content: 'Last weekend I went to',
            timestamp: '12:00',
            isInterim: true,
          },
        ],
      }),
      true
    );

    assert.strictEqual(
      shouldDeferDiagnosticStop({
        isUserSpeaking: false,
        isThinking: false,
        messages: [
          {
            id: 'u1',
            role: 'user',
            content: 'Completed sentence.',
            timestamp: '12:00',
            isInterim: false,
          },
        ],
      }),
      false
    );
  });

  it('removes "Noviembre Gratis" and formats loading, error, singular, plural, and exhausted quotas accurately', () => {
    const compactSim = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CompactVoiceSimulator.tsx'),
      'utf8'
    );
    const promoBanner = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/NovemberPromoBanner.tsx'),
      'utf8'
    );
    assert.strictEqual(/Noviembre Gratis|Free November/i.test(compactSim), false);
    assert.strictEqual(/Noviembre Gratis|Free November/i.test(promoBanner), false);

    assert.strictEqual(formatQuotaBadgeLabel({ status: 'loading' }, 'es'), 'Comprobando intentos...');
    assert.strictEqual(formatQuotaBadgeLabel({ status: 'loading' }, 'en'), 'Checking attempts...');
    assert.strictEqual(formatQuotaBadgeLabel({ status: 'error' }, 'es'), 'Intentos no disponibles');
    assert.strictEqual(formatQuotaBadgeLabel({ status: 'error' }, 'en'), 'Attempts unavailable');
    assert.strictEqual(/\d/.test(formatQuotaBadgeLabel({ status: 'loading' }, 'es')), false);
    assert.strictEqual(/\d/.test(formatQuotaBadgeLabel({ status: 'error' }, 'en')), false);

    assert.strictEqual(
      formatQuotaBadgeLabel({ status: 'ready', scope: 'guest', remaining: 5, max: 5, used: 0 }, 'es'),
      '5 intentos gratis hoy'
    );
    assert.strictEqual(
      formatQuotaBadgeLabel({ status: 'ready', scope: 'guest', remaining: 1, max: 5, used: 4 }, 'es'),
      '1 intento gratis hoy'
    );
    assert.strictEqual(
      formatQuotaBadgeLabel({ status: 'ready', scope: 'guest', remaining: 1, max: 5, used: 4 }, 'en'),
      '1 free attempt left today'
    );
    assert.strictEqual(
      formatQuotaBadgeLabel({ status: 'ready', scope: 'guest', remaining: 0, max: 5, used: 5 }, 'es'),
      'Sin intentos gratis hoy'
    );
    assert.strictEqual(
      formatQuotaBadgeLabel({ status: 'ready', scope: 'guest', remaining: 0, max: 5, used: 5 }, 'en'),
      'No free attempts left today'
    );
    assert.ok(
      formatQuotaResetNote({ status: 'ready', scope: 'guest', remaining: 0 }, 'es').includes('00:00 UTC')
    );
  });

  it('enforces single-use diagnostic retry per report and guards against double taps without losing the report', () => {
    const store = useReportStore.getState();
    const reportId = 'rep-single-use-1';

    assert.strictEqual(store.beginDiagnosticRetry(reportId), true);
    // Immediate double-tap blocked synchronously
    assert.strictEqual(store.beginDiagnosticRetry(reportId), false);

    store.markDiagnosticRetryRecording(reportId);
    assert.strictEqual(useReportStore.getState().retryByReportId[reportId]?.status, 'recording');

    store.failDiagnosticRetry(reportId, 'Microphone denied');
    assert.strictEqual(useReportStore.getState().retryByReportId[reportId]?.status, 'error');

    // Recovering from error allows trying again cleanly before completion
    store.cancelDiagnosticRetry(reportId);
    assert.strictEqual(useReportStore.getState().retryByReportId[reportId]?.status, 'idle');
    assert.strictEqual(store.beginDiagnosticRetry(reportId), true);
  });

  it('labels diagnostic results as Estimated CEFR / Nivel MCER estimado and strips audio/transcript fields from analytics', () => {
    assert.strictEqual(translations.es.studentModal.cefrLevel, 'Nivel MCER estimado');
    assert.strictEqual(translations.en.studentModal.cefrLevel, 'Estimated CEFR level');
    assert.strictEqual(translations.es.studentModal.whatYouSaid, 'Dijiste:');
    assert.strictEqual(translations.en.studentModal.whatYouSaid, 'You said:');

    // Simulate consented analytics with browser globals mocked
    const events: unknown[] = [];
    (globalThis as Record<string, unknown>).window = { dataLayer: events };
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) =>
        k === COOKIE_CONSENT_STORAGE_KEY
          ? JSON.stringify({ essential: true, analytics: true, timestamp: '2026-12-11T00:00:00Z' })
          : null,
    };

    trackEvent('diagnostic_completed', {
      lang: 'es',
      cefrBand: 'B1',
      transcript: 'SHOULD BE STRIPPED',
      audio: 'SHOULD BE STRIPPED',
    } as unknown as Record<string, string>);

    assert.strictEqual(events.length, 1);
    const payload = events[0] as Record<string, unknown>;
    assert.strictEqual(payload.event, 'diagnostic_completed');
    assert.strictEqual(payload.lang, 'es');
    assert.strictEqual(payload.transcript, undefined);
    assert.strictEqual(payload.audio, undefined);
  });
});
