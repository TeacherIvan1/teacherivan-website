/**
 * Transcript Cleaner, Cross-Script Guard & Phonetic Normalizer
 * -------------------------------------------------------------
 * Provides:
 * 1. stripCrossScriptNoise: Removes stray foreign-script STT hallucinations
 *    (Arabic, Cyrillic, CJK, Kana, Hangul, Hebrew, Devanagari, Thai, Greek)
 *    and acoustic noise tags while preserving English & Spanish Latin text.
 * 2. cleanTranscript: Sanitizes cross-script artifacts and corrects common STT
 *    phonetic slips / brand terms before UI display or report evaluation.
 * 3. mergeTranscriptionChunks: Overlap-aware streaming chunk merger that prevents
 *    cross-script noise injection and adjacent duplicate words.
 */

const CROSS_SCRIPT_REGEX =
  /[\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0900-\u097F\u0E00-\u0E7F\u3000-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFB50-\uFDFF\uFE70-\uFEFF\u200B-\u200F\uFEFF\uFFFD]/g;

const ACOUSTIC_ARTIFACT_REGEX =
  /(?:<noise>|\[noise\]|\[inaudible\]|\[unintelligible\]|\[music\]|\[silence\]|\[applause\]|\(inaudible\)|\(foreign\))/gi;

/**
 * Strips foreign-script hallucinations and acoustic artifact markers while preserving
 * valid English & Spanish characters (including áéíóúüñ¿¡) and punctuation.
 */
export function stripCrossScriptNoise(rawText: string): string {
  if (!rawText) return '';

  const hadTrailingSpace = /\s$/.test(rawText);
  const hadLeadingSpace = /^\s/.test(rawText);

  let cleaned = rawText
    .replace(CROSS_SCRIPT_REGEX, '')
    .replace(ACOUSTIC_ARTIFACT_REGEX, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (!cleaned) return '';

  if (hadLeadingSpace) cleaned = ` ${cleaned}`;
  if (hadTrailingSpace) cleaned = `${cleaned} `;
  return cleaned;
}

/**
 * Corrects common STT phonetic slips, strips cross-script noise, and normalizes brand terms.
 */
export function cleanTranscript(rawText: string): string {
  if (!rawText) return '';

  let cleaned = stripCrossScriptNoise(rawText);
  if (!cleaned) return '';

  // 1. Official Brand Lockup & Teacher Ivan variants
  cleaned = cleaned.replace(/teacher\s+english\s+classes/gi, 'Teacher Ivan English Classes');
  cleaned = cleaned.replace(/teacher\s+i\s+van\b/gi, 'Teacher Ivan');
  cleaned = cleaned.replace(/teacher\s+evan\b/gi, 'Teacher Ivan');
  cleaned = cleaned.replace(/teacher\s+iban\b/gi, 'Teacher Ivan');
  cleaned = cleaned.replace(/tutor\s+ivan\b/gi, 'Teacher Ivan');
  cleaned = cleaned.replace(/profe\s+ivan\b/gi, 'Teacher Ivan');

  // 2. Geographic & City context (Sucre, Bolivia)
  cleaned = cleaned.replace(/\bsukra\b/gi, 'Sucre');
  cleaned = cleaned.replace(/\bsucre\s+bolivia\b/gi, 'Sucre, Bolivia');
  cleaned = cleaned.replace(/\bplaza\s+25\s+de\s+mayo\b/gi, 'Plaza 25 de Mayo');

  // 3. Methodology & Acoustic terms
  cleaned = cleaned.replace(/\bbichronous\b/gi, 'bichronous');

  return cleaned;
}

/**
 * Merges an incoming transcription chunk with existing interim text
 * while stripping cross-script hallucinations and resolving STT stream overlaps.
 */
export function mergeTranscriptionChunks(existing: string, incoming: string): string {
  const safeIncoming = stripCrossScriptNoise(incoming);
  if (!safeIncoming || !safeIncoming.trim()) return existing;
  if (!existing) return safeIncoming;

  // If incoming already contains the entire existing text as a prefix
  if (safeIncoming.startsWith(existing)) {
    return safeIncoming;
  }

  // If existing already ends with incoming
  if (existing.endsWith(safeIncoming)) {
    return existing;
  }

  // Check for partial character-level suffix-to-prefix overlap between existing and incoming
  const maxOverlap = Math.min(existing.length, safeIncoming.length);
  for (let k = maxOverlap; k > 0; k--) {
    if (existing.slice(-k) === safeIncoming.slice(0, k)) {
      return existing + safeIncoming.slice(k);
    }
  }

  // Check for duplicate boundary word when chunks arrive with space prefix (e.g., "Hello world" + " world!")
  const existingWords = existing.trimEnd().split(/\s+/);
  const incomingTrimmed = safeIncoming.trimStart();
  const firstIncomingWord = incomingTrimmed.split(/\s+/)[0];
  const lastExistingWord = existingWords[existingWords.length - 1];
  if (
    lastExistingWord &&
    firstIncomingWord &&
    lastExistingWord.toLowerCase() === firstIncomingWord.toLowerCase() &&
    existingWords.length > 0 &&
    firstIncomingWord.length > 2
  ) {
    const rest = incomingTrimmed.slice(firstIncomingWord.length);
    if (rest.startsWith(' ') || rest === '' || /^[.,!?]/.test(rest)) {
      return existing.trimEnd() + rest;
    }
  }

  // Clean boundary concatenation
  return existing + safeIncoming;
}
