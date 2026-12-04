/**
 * Server-Side Voice Transcript Sanitizer
 * -------------------------------------------------------------
 * Strips cross-script STT hallucinations (Arabic, Cyrillic, CJK, Kana,
 * Hangul, Hebrew, Devanagari, Thai, Greek) and stray bracketed acoustic
 * noise tokens before scoring WPM or sending transcripts to Gemini reports.
 */

const CROSS_SCRIPT_REGEX =
  /[\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0900-\u097F\u0E00-\u0E7F\u3000-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFB50-\uFDFF\uFE70-\uFEFF\u200B-\u200F\uFEFF\uFFFD]/g;

const ACOUSTIC_ARTIFACT_REGEX =
  /(?:<noise>|\[noise\]|\[inaudible\]|\[unintelligible\]|\[music\]|\[silence\]|\[applause\]|\(inaudible\)|\(foreign\))/gi;

export function sanitizeTranscriptText(rawText: string): string {
  if (!rawText || typeof rawText !== 'string') return '';

  return rawText
    .replace(CROSS_SCRIPT_REGEX, '')
    .replace(ACOUSTIC_ARTIFACT_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
