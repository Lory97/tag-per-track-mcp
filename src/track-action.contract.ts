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
 * - `AI_BLOCKED`: the saved analysis has a confirmed AI-origin gate (sync pitch / release kit refused).
 * - `VERIFICATION_REQUIRED`: sync pitch / release kit requested on a client-supplied snapshot, whose
 *   AI gate cannot be verified server-side; send the `analysisId` of a saved analysis instead.
 */
export type TrackActionSkipReason = 'DISABLED' | 'NO_API_KEY' | 'AI_BLOCKED' | 'VERIFICATION_REQUIRED';

/**
 * - `artist_feedback` (Label pro): email from the label / A&R to the artist about a submitted demo.
 * - `sync_pitch`: licensing pitch card for music supervisors.
 * - `release_kit` (artist): self-release kit — platform title and tags, short description, editorial playlist
 *   pitch (Spotify for Artists format) and sync angle; marketplace tags are added for an instrumental.
 */
export const TRACK_ACTION_TYPES = [
  'artist_feedback',
  'sync_pitch',
  'release_kit',
] as const;

export type TrackActionType = (typeof TRACK_ACTION_TYPES)[number];

export const ARTIST_FEEDBACK_STANCES = [
  'meeting',
  'constructive',
  'pass',
] as const;

export type ArtistFeedbackStance = (typeof ARTIST_FEEDBACK_STANCES)[number];

export type TrackActionProfile = 'discovery' | 'signing' | 'artist';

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
  /** Email subject line, sync headline or platform-ready release title, null unless SUCCESS. */
  subject: string | null;
  /** Ready-to-copy email, sync pitch, or release kit (description, playlist pitch, sync angle), null unless SUCCESS. */
  body: string | null;
  /** Feedback takeaways, sync keywords, or platform / marketplace tags. */
  highlights: string[];
}
