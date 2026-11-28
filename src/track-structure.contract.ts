/**
 * Canonical contract for Gemini multimodal track structure & hook window (`data.trackStructure`).
 *
 * Source of truth: `/contracts/track-structure.contract.ts` (root workspace).
 * Each independent repository (`backend/`, `frontend/`, `mcp/`, `agentkit/`) keeps a
 * verbatim copy so builds, Docker images, and NPM packages remain self-contained.
 * Do not diverge from this file without updating the canonical contract and all mirrors.
 */

export const TRACK_STRUCTURE_VERSION = '1.0' as const;

export type TrackStructureStatus = 'SUCCESS' | 'SKIPPED' | 'UNAVAILABLE';

export type TrackStructureSkipReason = 'PROVIDER_UNSUPPORTED' | 'TOO_SHORT';

export const TRACK_SECTION_LABELS = [
  'intro',
  'verse',
  'pre_chorus',
  'chorus',
  'bridge',
  'drop',
  'instrumental',
  'outro',
] as const;

export type TrackSectionLabel = (typeof TRACK_SECTION_LABELS)[number];

export const TRACK_SECTION_ENERGY_LEVELS = ['low', 'medium', 'high'] as const;

export type TrackSectionEnergy = (typeof TRACK_SECTION_ENERGY_LEVELS)[number];

export const TRACK_HOOK_WINDOW_LABELS = [
  'chorus',
  'drop',
  'verse',
  'bridge',
  'hook',
] as const;

export type TrackHookWindowLabel = (typeof TRACK_HOOK_WINDOW_LABELS)[number];

export interface TrackStructureSection {
  label: TrackSectionLabel;
  /** Section start time in seconds (rounded to 1 decimal place). */
  start: number;
  /** Section end time in seconds (rounded to 1 decimal place). */
  end: number;
  energy?: TrackSectionEnergy;
}

export interface TrackHookWindow {
  /** Recommended short-form clip start in seconds (TikTok / Reels / Sync cut). */
  start: number;
  /** Recommended short-form clip end in seconds (typically 15–30s window). */
  end: number;
  label: TrackHookWindowLabel;
  /** Single concise sentence explaining why this window stands out (in requested summary language). */
  reason: string;
}

export interface TrackStructure {
  version: typeof TRACK_STRUCTURE_VERSION;
  status: TrackStructureStatus;
  /** Present only when status === 'SKIPPED', otherwise null. */
  skipReason: TrackStructureSkipReason | null;
  /** Model identifier used to extract structure, null when skipped/unavailable. */
  model: string | null;
  /** Ordered, non-overlapping track sections. Empty unless status === 'SUCCESS'. */
  sections: TrackStructureSection[];
  /** Duration of the opening intro section in seconds, or null when absent. */
  introDurationSeconds: number | null;
  /** Start time in seconds of the first chorus or drop, or null when absent. */
  timeToFirstHookSeconds: number | null;
  /** Recommended 15–30s short-form / sync hook excerpt, or null when unavailable. */
  hookWindow: TrackHookWindow | null;
}
