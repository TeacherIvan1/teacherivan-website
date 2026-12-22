import type {
  DiagnosticRetryResult,
  FeedbackLanguage,
  SessionReport,
} from './types';

export interface SpeechSegment {
  text: string;
  language: FeedbackLanguage;
}

const MAX_MERGED_SEGMENT_CHARS = 450;

export function resolveExplicitFeedbackLanguage(
  reportLanguage?: FeedbackLanguage | null,
  explicitLanguage?: FeedbackLanguage | null,
): FeedbackLanguage {
  const selected = explicitLanguage ?? reportLanguage;
  return selected === 'en' ? 'en' : 'es';
}

function appendSegment(
  segments: SpeechSegment[],
  rawText: string | undefined | null,
  language: FeedbackLanguage,
): void {
  const text = (rawText ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return;

  const prev = segments[segments.length - 1];
  if (
    prev &&
    prev.language === language &&
    prev.text.length + 1 + text.length <= MAX_MERGED_SEGMENT_CHARS
  ) {
    const needsPunctuation = !/[.!?:"”’)]$/.test(prev.text);
    prev.text = `${prev.text}${needsPunctuation ? '.' : ''} ${text}`;
    return;
  }

  segments.push({ text, language });
}

/**
 * Builds ordered speech segments for a diagnostic/session report so Spanish
 * explanations are marked in Spanish while learner/corrected English
 * examples stay in English for Gemini Live bilingual narration.
 */
export function buildFeedbackSpeechSegments(
  report: SessionReport,
  explicitLanguage?: FeedbackLanguage | null,
): SpeechSegment[] {
  const language = resolveExplicitFeedbackLanguage(report.feedbackLanguage, explicitLanguage);
  const isEs = language === 'es';
  const segments: SpeechSegment[] = [];

  appendSegment(segments, report.summary, language);
  appendSegment(segments, report.levelExplanation, language);

  if (report.practiceFocus) {
    const focus = report.practiceFocus;
    if (focus.mode === 'correction' && focus.originalEn && focus.correctedEn) {
      appendSegment(segments, isEs ? 'Dijiste:' : 'You said:', language);
      appendSegment(segments, focus.originalEn, 'en');
      appendSegment(segments, isEs ? 'Mejor:' : 'Better:', language);
      appendSegment(segments, focus.correctedEn, 'en');
    } else if (focus.mode === 'polite_upgrade' && focus.originalEn && focus.correctedEn) {
      appendSegment(segments, isEs ? 'Tu frase fue clara:' : 'What you said was clear:', language);
      appendSegment(segments, focus.originalEn, 'en');
      appendSegment(
        segments,
        isEs ? 'Una opción más cortés en inglés es:' : 'A more polite option is:',
        language,
      );
      appendSegment(segments, focus.correctedEn, 'en');
    } else if (focus.targetPhraseEn) {
      appendSegment(segments, isEs ? 'Frase para practicar:' : 'Practice phrase:', language);
      appendSegment(segments, focus.targetPhraseEn, 'en');
    }
    appendSegment(segments, focus.explanation, language);
  } else if (report.topErrors.length > 0) {
    const first = report.topErrors[0];
    appendSegment(segments, isEs ? 'Dijiste:' : 'You said:', language);
    appendSegment(segments, first.original, 'en');
    appendSegment(segments, isEs ? 'Forma más natural:' : 'More natural form:', language);
    appendSegment(segments, first.corrected, 'en');
    appendSegment(segments, first.explanation, language);
  }

  appendSegment(segments, report.nextExercise, language);
  return segments;
}

/**
 * Builds ordered speech segments for single-use diagnostic retry feedback.
 */
export function buildRetryFeedbackSpeechSegments(
  result: DiagnosticRetryResult,
  explicitLanguage?: FeedbackLanguage | null,
): SpeechSegment[] {
  const language = resolveExplicitFeedbackLanguage(result.feedbackLanguage, explicitLanguage);
  const isEs = language === 'es';
  const segments: SpeechSegment[] = [];

  appendSegment(segments, result.feedback, language);
  if (result.modelAnswerEn?.trim()) {
    appendSegment(segments, isEs ? 'Modelo en inglés:' : 'Model answer:', language);
    appendSegment(segments, result.modelAnswerEn, 'en');
  }
  return segments;
}
