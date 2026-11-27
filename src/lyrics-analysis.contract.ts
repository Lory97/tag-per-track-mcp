/**
 * Canonical contract for `lyricsAnalysis` returned by `POST /api/analyze-with-lyrics`.
 *
 * Source of truth: `/contracts/lyrics-analysis.contract.ts` (root workspace).
 * Each independent repository (`backend/`, `frontend/`, `mcp/`, `agentkit/`) keeps a
 * verbatim copy so builds, Docker images, and NPM packages remain self-contained.
 * Do not diverge from this file without updating the canonical contract and all mirrors.
 */

export const LYRICS_ANALYSIS_VERSION = '1.0' as const;

export type TranscriptionProviderName = 'whisper' | 'gemini-transcribe' | 'gemini-multimodal';

export type LyricsReliability = 'high' | 'approximate' | 'none';

/**
 * Transcription metadata returned alongside `lyrics` and `lyricsAnalysis`.
 *
 * Language normalization:
 * - Standard languages keep lowercase provider names (e.g. "french", "english", "spanish").
 * - French-based Creoles are normalized to stable ISO codes: "gcf" (Guadeloupean/Martinican),
 *   "gcr" (Guianese), "ht" (Haitian), "rcf" (Réunion), "crs" (Seychellois), "mfe" (Mauritian),
 *   and "cpf" (generic French-based Creole when no regional variety is identified).
 *
 * Reliability capping:
 * - Capped to "approximate" when the detected language is a Creole or when multiple languages
 *   are mixed (`languageMix.length > 1`).
 */
export interface LyricsInfo {
  language: string | null;
  reliability: LyricsReliability;
  avgLogprob: number | null;
  /** Transcription provider actually used to produce the lyrics (primary or fallback). */
  provider?: TranscriptionProviderName;
  /** True when the primary transcription provider failed and the fallback provider succeeded. */
  fallbackUsed?: boolean;
}

export type LyricsAnalysisStatus = 'SUCCESS' | 'SKIPPED' | 'UNAVAILABLE';

export type LyricsSkipReason = 'INSTRUMENTAL' | 'EMPTY_LYRICS' | 'TOO_SHORT';

export const LYRICS_THEME_CODES = [
  'love',
  'heartbreak',
  'party',
  'faith',
  'struggle',
  'social',
  'money',
  'home',
  'nature',
  'self_empowerment',
  'nostalgia',
  'desire',
  'friendship',
  'other',
] as const;

export type LyricsThemeCode = (typeof LYRICS_THEME_CODES)[number];

export const LYRICS_EMOTION_CODES = [
  'joy',
  'sadness',
  'anger',
  'desire',
  'hope',
  'melancholy',
  'confidence',
  'nostalgia',
  'vulnerability',
  'euphoria',
  'tension',
  'serenity',
] as const;

export type LyricsEmotionCode = (typeof LYRICS_EMOTION_CODES)[number];

export type LyricsPolarityLabel = 'negative' | 'neutral' | 'positive';

export type LyricsExplicitLevel = 'none' | 'mild' | 'strong';

export type LyricsNarrativePerspective =
  | 'first_person'
  | 'second_person'
  | 'third_person'
  | 'mixed';

export type LyricsSummaryLanguage = 'fr' | 'en';

export interface LyricsHookCandidate {
  /** Normalized line or repeated fragment (casing/punctuation kept from first occurrence). */
  text: string;
  /** Number of occurrences (>= 3). */
  count: number;
}

export interface LyricsLocalMetrics {
  /** Total word count (Unicode word tokenization handling apostrophes and hyphens). */
  wordCount: number;
  /** Number of unique lowercased words. */
  uniqueWordCount: number;
  /** Type-token ratio scaled to 0-100 (rounded integer; 0 when wordCount === 0). */
  vocabularyRichness: number;
  /** Share of repeated lines/fragments scaled to 0-100 (rounded integer; 0 when empty). */
  repetitionRatio: number;
  /** Lines or fragments repeated at least 3 times (up to 5, sorted by count desc). */
  hookCandidates: LyricsHookCandidate[];
  /** Words per minute computed from track duration (rounded integer; null if duration unavailable/<= 0). */
  wordsPerMinute: number | null;
  /** Language detected by the transcription provider (same value as lyricsInfo.language). */
  language: string | null;
}

export interface LyricsSemanticAnalysis {
  /** 1 to 5 theme codes from LYRICS_THEME_CODES (translated client-side). */
  themes: LyricsThemeCode[];
  polarity: {
    /** Continuous sentiment polarity in [-1, 1], rounded to 2 decimals. */
    score: number;
    label: LyricsPolarityLabel;
  };
  /** 1 to 3 dominant emotion codes from LYRICS_EMOTION_CODES (translated client-side). */
  emotions: LyricsEmotionCode[];
  explicitContent: {
    isExplicit: boolean;
    level: LyricsExplicitLevel;
  };
  narrativePerspective: LyricsNarrativePerspective;
  /** One-sentence summary in the requested user language (FR or EN). */
  summary: string;
  /**
   * ISO language codes present when multiple languages coexist (e.g. ["gcf", "fr", "en"]).
   * Empty array [] when monolingual.
   * Creole conventions: "gcf" (Guadeloupean/Martinican Creole), "gcr" (Guianese Creole), "ht" (Haitian Creole).
   */
  languageMix: string[];
}

export interface LyricsAnalysis {
  version: typeof LYRICS_ANALYSIS_VERSION;
  status: LyricsAnalysisStatus;
  /** Present only when status === 'SKIPPED', otherwise null. */
  skipReason: LyricsSkipReason | null;
  /** Language used for `semantic.summary` ('fr' | 'en'). */
  summaryLanguage: LyricsSummaryLanguage;
  /** Always computed locally without AI, even when status === 'SKIPPED' or 'UNAVAILABLE'. */
  metrics: LyricsLocalMetrics;
  /** Present only when status === 'SUCCESS', otherwise null. */
  semantic: LyricsSemanticAnalysis | null;
}
