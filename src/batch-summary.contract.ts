/**
 * Canonical contract for Gemini executive EP / Album batch summary & tracklist sequencing.
 *
 * Source of truth: `/contracts/batch-summary.contract.ts` (root workspace).
 * Each independent repository (`backend/`, `frontend/`, `mcp/`, `agentkit/`) keeps a
 * verbatim copy so builds, Docker images, and NPM packages remain self-contained.
 * Do not diverge from this file without updating the canonical contract and all mirrors.
 */

export const BATCH_SUMMARY_VERSION = '1.0' as const;

export type BatchSummaryStatus = 'SUCCESS' | 'FALLBACK' | 'SKIPPED';

export type BatchSummarySkipReason = 'DISABLED' | 'NO_API_KEY' | 'INSUFFICIENT_TRACKS';

export type BatchSummaryProfile = 'discovery' | 'signing' | 'beatmaker';

export type BatchSummaryLanguage = 'fr' | 'en';

export const TRACKLIST_ROLES = [
  'opener',
  'lead_single',
  'momentum',
  'breather',
  'closer',
  'bonus_or_cut',
] as const;

export type TracklistRole = (typeof TRACKLIST_ROLES)[number];

export const COHESION_LEVELS = ['high', 'medium', 'low'] as const;

export type CohesionLevel = (typeof COHESION_LEVELS)[number];

export interface BatchSequencingItem {
  trackId: string;
  role: TracklistRole;
  /** Single concise sentence justifying the track's position/role. */
  note: string;
}

export interface BatchLeadSinglePick {
  trackId: string;
  /** Concise rationale for choosing this track as lead single. */
  rationale: string;
}

export interface BatchProjectCohesion {
  level: CohesionLevel;
  /** Concise assessment of sonic/tempo/mood/production cohesion across the batch. */
  note: string;
}

export interface BatchProjectSummary {
  version: typeof BATCH_SUMMARY_VERSION;
  status: BatchSummaryStatus;
  /** Present only when status === 'SKIPPED', otherwise null. */
  skipReason: BatchSummarySkipReason | null;
  /** Model identifier used (e.g. 'gemini-3.5-flash-lite'), null when not called. */
  model: string | null;
  profile: BatchSummaryProfile;
  lang: BatchSummaryLanguage;
  /** Single-sentence listening-committee headline, null unless SUCCESS. */
  headline: string | null;
  cohesion: BatchProjectCohesion | null;
  /** Recommended lead single (never an AI-blocked track), null if all blocked or not SUCCESS. */
  leadSinglePick: BatchLeadSinglePick | null;
  /** Ordered tracklist recommendation covering each submitted track exactly once. */
  recommendedTracklist: BatchSequencingItem[];
  /** 2–3 concrete project strengths. */
  strengths: string[];
  /** 1–3 concrete project risks / watchpoints. */
  risks: string[];
  /** Single concrete A&R next step. */
  nextStep: string | null;
}
