export const DEFAULT_STT_ENDPOINTING_MS = 1500;
export const DEFAULT_UTTERANCE_END_MS = 1500;
export const INCOMPLETE_CLAUSE_GRACE_MS = 650;

const FILLER_WORDS = new Set([
  'um',
  'uh',
  'uhh',
  'uhm',
  'erm',
  'er',
  'hmm',
  'hm',
  'ah',
  'mm',
  'mhm',
  'uh-huh',
  'eh',
]);

const INCOMPLETE_TRAILING_WORDS = new Set([
  'i',
  'we',
  'they',
  'he',
  'she',
  'it',
  'you',
  'and',
  'but',
  'or',
  'so',
  'because',
  'that',
  'which',
  'who',
  'when',
  'while',
  'if',
  'although',
  'though',
  'since',
  'unless',
  'until',
  'before',
  'after',
  'to',
  'for',
  'with',
  'from',
  'in',
  'on',
  'at',
  'of',
  'by',
  'about',
  'the',
  'a',
  'an',
  'my',
  'our',
  'their',
  'his',
  'her',
  'your',
  'like',
  'uh',
  'um',
  'uhh',
  'erm',
]);

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/[^\p{L}\p{N}'-]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Returns true if the transcript snippet only contains background noise tags,
 * punctuation, or brief hesitation fillers ("um", "uh", "hmm") that should not trigger a reply.
 */
export function isFillerOrNoiseOnly(text: string): boolean {
  const cleaned = text.replace(/\[[^\]]+\]/g, ' ').trim();
  if (!cleaned) return true;
  const words = tokenizeWords(cleaned);
  if (words.length === 0) return true;
  return words.every((w) => FILLER_WORDS.has(w));
}

/**
 * Detects whether a pause looks mid-thought (no sentence-ending punctuation and
 * ending on a pronoun, conjunction, article, preposition, or ellipsis).
 */
export function looksLikeIncompleteClause(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/\.\.\.$/.test(trimmed)) return true;
  if (/[.!?]["')\]]*$/.test(trimmed)) return false;

  const words = tokenizeWords(trimmed);
  if (words.length === 0) return false;
  const lastWord = words[words.length - 1];
  return INCOMPLETE_TRAILING_WORDS.has(lastWord);
}

export interface TranscriptResultInput {
  text: string;
  isFinal: boolean;
  speechFinal?: boolean;
  fromFinalize?: boolean;
  isTutorPlaying?: boolean;
}

export interface VoiceTurnAccumulatorOptions {
  incompleteGraceMs?: number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
  onInterim?: (caption: string) => void;
  onInterrupt?: () => void;
  onCommit: (text: string, sttFinalMs: number) => void;
}

/**
 * Buffers streaming STT segments across brief mid-sentence pauses and fillers
 * so the tutor waits until a learner genuinely completes their thought.
 */
export class VoiceTurnAccumulator {
  private segments: string[] = [];
  private interim = '';
  private utteranceStartAt: number | null = null;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly incompleteGraceMs: number;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  private readonly clearTimer: (id: ReturnType<typeof setTimeout>) => void;

  constructor(private readonly options: VoiceTurnAccumulatorOptions) {
    this.incompleteGraceMs = options.incompleteGraceMs ?? INCOMPLETE_CLAUSE_GRACE_MS;
    this.now = options.now ?? (() => Date.now());
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));
  }

  private cancelGraceTimer(): void {
    if (this.graceTimer !== null) {
      this.clearTimer(this.graceTimer);
      this.graceTimer = null;
    }
  }

  private buildPendingText(): string {
    return [...this.segments, this.interim].join(' ').replace(/\s+/g, ' ').trim();
  }

  private commitNow(): void {
    this.cancelGraceTimer();
    const text = this.buildPendingText().slice(0, 3000);
    const sttFinalMs =
      this.utteranceStartAt !== null ? Math.max(0, this.now() - this.utteranceStartAt) : 0;
    this.segments = [];
    this.interim = '';
    this.utteranceStartAt = null;
    if (!text || isFillerOrNoiseOnly(text)) {
      return;
    }
    this.options.onCommit(text, sttFinalMs);
  }

  private scheduleCommitWithGrace(): void {
    const pending = this.buildPendingText();
    if (!pending || isFillerOrNoiseOnly(pending)) {
      return;
    }
    if (this.incompleteGraceMs <= 0) {
      this.commitNow();
      return;
    }
    this.cancelGraceTimer();
    this.graceTimer = this.setTimer(() => {
      this.graceTimer = null;
      this.commitNow();
    }, this.incompleteGraceMs);
  }

  public onSpeechStarted(): void {
    this.cancelGraceTimer();
    if (this.utteranceStartAt === null) {
      this.utteranceStartAt = this.now();
    }
  }

  public onTranscriptResult(input: TranscriptResultInput): void {
    const text = (input.text || '').trim();
    if (text) {
      this.cancelGraceTimer();
      if (this.utteranceStartAt === null) {
        this.utteranceStartAt = this.now();
      }
      if (input.isTutorPlaying) {
        const words = tokenizeWords(text).filter((w) => !FILLER_WORDS.has(w));
        if (words.length >= 2) {
          this.options.onInterrupt?.();
        }
      }
    }

    if (input.isFinal) {
      if (text) {
        this.segments.push(text);
      }
      this.interim = '';
    } else {
      this.interim = text;
    }

    const caption = this.buildPendingText();
    if (caption && !isFillerOrNoiseOnly(caption)) {
      this.options.onInterim?.(caption);
    }

    if (input.fromFinalize) {
      this.commitNow();
      return;
    }

    if (input.speechFinal) {
      if (!caption || isFillerOrNoiseOnly(caption)) {
        // Keep waiting in case the learner follows a filler ("um...") with a real answer
        if (this.segments.length === 0 && !this.interim) {
          this.utteranceStartAt = null;
        }
        return;
      }
      if (looksLikeIncompleteClause(caption)) {
        this.scheduleCommitWithGrace();
      } else {
        this.commitNow();
      }
    }
  }

  public onUtteranceEnd(): void {
    const pending = this.buildPendingText();
    if (!pending || isFillerOrNoiseOnly(pending)) {
      this.clear();
      return;
    }
    if (looksLikeIncompleteClause(pending) && this.graceTimer === null) {
      this.scheduleCommitWithGrace();
      return;
    }
    this.commitNow();
  }

  public onManualFinalize(): void {
    this.commitNow();
  }

  public hasPendingSpeech(): boolean {
    const pending = this.buildPendingText();
    return pending.length > 0 && !isFillerOrNoiseOnly(pending);
  }

  public clear(): void {
    this.cancelGraceTimer();
    this.segments = [];
    this.interim = '';
    this.utteranceStartAt = null;
  }

  public dispose(): void {
    this.clear();
  }
}
