/**
 * Canonical contract for Gemini 1-click track actions (`POST /api/copilot/track-action`).
 *
 * Source of truth: `/contracts/track-action.contract.ts` (root workspace).
 * Each independent repository (`backend/`, `frontend/`, `mcp/`, `agentkit/`) keeps a
 * verbatim copy so builds, Docker images, and NPM packages remain self-contained.
 * Do not diverge from this file without updating the canonical contract and all mirrors.
 */

export const TRACK_ACTION_VERSION = '1.0' as const;

export type TrackActionStatus = 'SUCCESS' | 'FALLBACK' | 'SKIPPED';

/**
 * - `AI_BLOCKED`: the saved analysis has a confirmed AI-origin gate (sync pitch / beatmaker pack refused).
 * - `VERIFICATION_REQUIRED`: sync pitch / beatmaker pack requested on a client-supplied snapshot, whose
 *   AI gate cannot be verified server-side; send the `analysisId` of a saved analysis instead.
 */
export type TrackActionSkipReason = 'DISABLED' | 'NO_API_KEY' | 'AI_BLOCKED' | 'VERIFICATION_REQUIRED';

export const TRACK_ACTION_TYPES = [
  'artist_feedback',
  'sync_pitch',
  'beatmaker_pack',
] as const;

export type TrackActionType = (typeof TRACK_ACTION_TYPES)[number];

export const ARTIST_FEEDBACK_STANCES = [
  'meeting',
  'constructive',
  'pass',
] as const;

export type ArtistFeedbackStance = (typeof ARTIST_FEEDBACK_STANCES)[number];

export type TrackActionProfile = 'discovery' | 'signing' | 'beatmaker';

export type TrackActionLanguage = 'fr' | 'en';

export interface TrackActionResult {
  version: typeof TRACK_ACTION_VERSION;
  status: TrackActionStatus;
  /** Present only when status === 'SKIPPED', otherwise null. */
  skipReason: TrackActionSkipReason | null;
  /** Model identifier used (e.g. 'gemini-3.5-flash-lite'), null when not called. */
  model: string | null;
  actionType: TrackActionType;
  /** Present only for `artist_feedback`, otherwise null. */
  stance: ArtistFeedbackStance | null;
  lang: TrackActionLanguage;
  /** Suggested email subject line or pitch/pack header, null unless SUCCESS. */
  subject: string | null;
  /** Ready-to-copy message, sync pitch, or marketplace description, null unless SUCCESS. */
  body: string | null;
  /** Structured keywords, scene placements, or beat title/tag suggestions. */
  highlights: string[];
}
