import { create } from 'zustand';
import {
  SessionReport,
  ReportRequestPayload,
  DiagnosticRetryResult,
  FeedbackLanguage,
} from './types';
import {
  requestReportGeneration,
  requestDiagnosticRetryFeedback,
  isSessionTooShort,
  calculateClientStats,
} from './reportService';
import {
  saveReportToIndexedDB,
  getAllReportsFromIndexedDB,
  deleteReportFromIndexedDB,
  deleteAllReportsFromIndexedDB,
} from './reportStorage';
import { useLanguageStore } from '../i18n/languageStore';
import { trackEvent } from '../../utils/analytics';

export type DiagnosticRetryStatus =
  | 'idle'
  | 'starting'
  | 'recording'
  | 'processing'
  | 'completed'
  | 'error';

export interface DiagnosticRetryEntry {
  status: DiagnosticRetryStatus;
  answerText?: string;
  result?: DiagnosticRetryResult;
  error?: string;
}

interface ReportState {
  reportsEnabled: boolean;
  currentReport: SessionReport | null;
  isGenerating: boolean;
  isModalOpen: boolean;
  error: string | null;
  isRateLimited: boolean;
  tooShortNotice: string | null;
  lastPayload: ReportRequestPayload | null;
  savedReports: SessionReport[];
  isHistoryOpen: boolean;
  retryByReportId: Record<string, DiagnosticRetryEntry>;

  // Actions
  setReportsEnabled: (enabled: boolean) => void;
  setModalOpen: (open: boolean) => void;
  loadSavedReports: () => Promise<void>;
  generateReport: (payload: ReportRequestPayload) => Promise<void>;
  retryGeneration: () => Promise<void>;
  dismissReport: () => void;
  deleteReport: (id: string) => Promise<void>;
  deleteAllReports: () => Promise<void>;
  setHistoryOpen: (open: boolean) => void;
  viewReport: (report: SessionReport) => void;

  // Single-use Diagnostic Retry Actions
  beginDiagnosticRetry: (reportId: string) => boolean;
  markDiagnosticRetryRecording: (reportId: string) => void;
  submitDiagnosticRetry: (reportId: string, answerText: string) => Promise<void>;
  failDiagnosticRetry: (reportId: string, errorMessage: string) => void;
  cancelDiagnosticRetry: (reportId: string) => void;
}

const SETTINGS_KEY = 'gemini_live_reports_enabled';

function getStoredReportsEnabled(): boolean {
  try {
    const val = localStorage.getItem(SETTINGS_KEY);
    if (val !== null) {
      return val === 'true';
    }
  } catch {}
  return true;
}

export const useReportStore = create<ReportState>((set, get) => ({
  reportsEnabled: getStoredReportsEnabled(),
  currentReport: null,
  isGenerating: false,
  isModalOpen: false,
  error: null,
  isRateLimited: false,
  tooShortNotice: null,
  lastPayload: null,
  savedReports: [],
  isHistoryOpen: false,
  retryByReportId: {},

  setReportsEnabled: (enabled: boolean) => {
    try {
      localStorage.setItem(SETTINGS_KEY, String(enabled));
    } catch {}
    set({ reportsEnabled: enabled });
  },

  setModalOpen: (open: boolean) => {
    set({ isModalOpen: open });
  },

  loadSavedReports: async () => {
    const reports = await getAllReportsFromIndexedDB();
    set({ savedReports: reports });
  },

  generateReport: async (payload: ReportRequestPayload) => {
    if (!get().reportsEnabled) {
      return;
    }

    const lang: FeedbackLanguage =
      payload.feedbackLanguage || useLanguageStore.getState().lang || 'es';
    const isEs = lang === 'es';
    const normalizedPayload: ReportRequestPayload = {
      ...payload,
      feedbackLanguage: lang,
    };

    set({
      lastPayload: normalizedPayload,
      isGenerating: true,
      isModalOpen: true,
      error: null,
      isRateLimited: false,
      tooShortNotice: null,
    });

    // Check early on client
    const stats = calculateClientStats(normalizedPayload.turns, normalizedPayload.durationSeconds);
    if (isSessionTooShort(stats.learnerTurns, stats.learnerWords)) {
      set({
        isGenerating: false,
        tooShortNotice: isEs
          ? 'La muestra fue demasiado corta para generar un diagnóstico completo. Habla al menos 2 turnos (8 o más palabras en total) para recibir tu análisis.'
          : 'This sample was too short to generate a full report. Speak for at least 2 conversational turns (8+ words) to receive personalized feedback.',
      });
      return;
    }

    const response = await requestReportGeneration(normalizedPayload);

    if (response.rateLimited) {
      set({
        isGenerating: false,
        isRateLimited: true,
        error:
          response.error ||
          (isEs
            ? 'Alcanzaste temporalmente el límite de generación. Espera unos segundos e intenta de nuevo.'
            : 'Rate limit reached temporarily. Please wait a moment and click Retry.'),
      });
      return;
    }

    if (!response.success || response.error) {
      set({
        isGenerating: false,
        error:
          response.error ||
          (isEs
            ? 'No pudimos generar el reporte de esta sesión. Intenta de nuevo.'
            : 'Failed to generate the report from this session. Please try again.'),
      });
      return;
    }

    if (response.tooShort) {
      set({
        isGenerating: false,
        tooShortNotice:
          response.message ||
          (isEs
            ? 'La muestra fue demasiado corta para generar un reporte detallado. Habla unos turnos más en inglés para recibir feedback.'
            : 'This session was too short to generate a detailed report. Speak for a couple more turns to receive feedback.'),
      });
      return;
    }

    if (response.report) {
      await saveReportToIndexedDB(response.report);
      const updatedReports = await getAllReportsFromIndexedDB();

      trackEvent('diagnostic_completed', {
        lang: response.report.feedbackLanguage || lang,
        cefrBand: response.report.cefrLevel || 'B1',
        transcriptConfidence: response.report.transcriptConfidence || 'high',
      });

      set({
        isGenerating: false,
        currentReport: response.report,
        savedReports: updatedReports,
        error: null,
      });
    }
  },

  retryGeneration: async () => {
    const { lastPayload } = get();
    if (lastPayload) {
      await get().generateReport(lastPayload);
    }
  },

  dismissReport: () => {
    set({
      isModalOpen: false,
      currentReport: null,
      error: null,
      tooShortNotice: null,
      isRateLimited: false,
    });
  },

  deleteReport: async (id: string) => {
    await deleteReportFromIndexedDB(id);
    const updated = await getAllReportsFromIndexedDB();
    set((state) => ({
      savedReports: updated,
      currentReport: state.currentReport?.id === id ? null : state.currentReport,
    }));
  },

  deleteAllReports: async () => {
    await deleteAllReportsFromIndexedDB();
    set({
      savedReports: [],
      currentReport: null,
    });
  },

  setHistoryOpen: (open: boolean) => {
    set({ isHistoryOpen: open });
  },

  viewReport: (report: SessionReport) => {
    set({
      currentReport: report,
      isModalOpen: true,
      tooShortNotice: null,
      error: null,
    });
  },

  beginDiagnosticRetry: (reportId: string): boolean => {
    const existing = get().retryByReportId[reportId];
    if (
      existing &&
      (existing.status === 'starting' ||
        existing.status === 'recording' ||
        existing.status === 'processing' ||
        existing.status === 'completed')
    ) {
      return false;
    }
    set((state) => ({
      retryByReportId: {
        ...state.retryByReportId,
        [reportId]: { status: 'starting' },
      },
    }));
    return true;
  },

  markDiagnosticRetryRecording: (reportId: string) => {
    const existing = get().retryByReportId[reportId];
    if (!existing || existing.status === 'completed') return;
    set((state) => ({
      retryByReportId: {
        ...state.retryByReportId,
        [reportId]: { ...existing, status: 'recording', error: undefined },
      },
    }));
  },

  submitDiagnosticRetry: async (reportId: string, answerText: string) => {
    const existing = get().retryByReportId[reportId];
    if (existing?.status === 'processing' || existing?.status === 'completed') {
      return;
    }

    const report =
      get().currentReport?.id === reportId
        ? get().currentReport
        : get().savedReports.find((r) => r.id === reportId) || null;
    if (!report) return;

    const feedbackLanguage: FeedbackLanguage =
      report.feedbackLanguage || useLanguageStore.getState().lang || 'es';
    const isEs = feedbackLanguage === 'es';
    const cleanAnswer = answerText.trim();
    const focus = report.practiceFocus;

    if (!focus) return;

    set((state) => ({
      retryByReportId: {
        ...state.retryByReportId,
        [reportId]: {
          status: 'processing',
          answerText: cleanAnswer,
        },
      },
    }));

    const response = await requestDiagnosticRetryFeedback({
      targetPhraseEn: focus.targetPhraseEn,
      originalEn: focus.originalEn,
      correctedEn: focus.correctedEn,
      followUpQuestionEn: focus.followUpQuestionEn,
      learnerAnswerEn: cleanAnswer,
      feedbackLanguage,
    });

    if (!response.success || !response.result) {
      set((state) => ({
        retryByReportId: {
          ...state.retryByReportId,
          [reportId]: {
            status: 'error',
            answerText: cleanAnswer,
            error:
              response.error ||
              (isEs
                ? 'No pudimos evaluar esa respuesta. Revisa tu conexión e inténtalo de nuevo.'
                : 'We could not evaluate that answer. Check your connection and try again.'),
          },
        },
      }));
      return;
    }

    trackEvent('diagnostic_retry_completed', {
      lang: feedbackLanguage,
      appliedTarget: response.result.appliedTarget,
    });

    set((state) => ({
      retryByReportId: {
        ...state.retryByReportId,
        [reportId]: {
          status: 'completed',
          answerText: cleanAnswer,
          result: response.result,
        },
      },
    }));
  },

  failDiagnosticRetry: (reportId: string, errorMessage: string) => {
    const existing = get().retryByReportId[reportId];
    if (existing?.status === 'completed') return;
    set((state) => ({
      retryByReportId: {
        ...state.retryByReportId,
        [reportId]: {
          status: 'error',
          answerText: existing?.answerText,
          error: errorMessage,
        },
      },
    }));
  },

  cancelDiagnosticRetry: (reportId: string) => {
    const existing = get().retryByReportId[reportId];
    if (!existing || existing.status === 'completed' || existing.status === 'processing') return;
    set((state) => ({
      retryByReportId: {
        ...state.retryByReportId,
        [reportId]: { status: 'idle' },
      },
    }));
  },
}));

if (typeof window !== 'undefined') {
  (window as unknown as { useReportStore: typeof useReportStore }).useReportStore = useReportStore;
}
