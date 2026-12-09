/**
 * Canonical contract for AI-enriched A&R recommendations (`arEvaluation.narrative`).
 *
 * Source of truth: `/contracts/ar-recommendation.contract.ts` (root workspace).
 * Each independent repository (`backend/`, `frontend/`, `mcp/`, `agentkit/`) keeps a
 * verbatim copy so builds, Docker images, and NPM packages remain self-contained.
 * Do not diverge from this file without updating the canonical contract and all mirrors.
 */

export const AR_RECOMMENDATION_VERSION = '1.0' as const;

/**
 * `PENDING`: the analysis was saved and the narrative is generated on demand, outside the paid request:
 * fetch it with `POST /api/analyses/{analysisId}/narrative` (web sessions). Analyses sent with
 * `x-no-persist`, Studio API keys and x402 payments still receive it in the analysis response.
 */
export type ArRecommendationStatus = 'SUCCESS' | 'SKIPPED' | 'FALLBACK' | 'PENDING';

export type ArRecommendationSkipReason = 'DISABLED' | 'NO_API_KEY' | 'AI_BLOCKED' | 'OPT_OUT';

export type ArRecommendationLanguage = 'fr' | 'en';

export interface ArProfileRecommendationCopy {
  /** 2–3 concise, factual A&R sentences tailored to the track & profile. */
  summary: string;
  /** Exactly 2 concrete, actionable next steps for this profile. */
  actionPoints: [string, string];
  /**
   * Artist profile only: where the track can find its audience (kinds of playlists, listening contexts, sync).
   * Never a prediction of streams, charts or revenue. Absent on narratives generated before it existed.
   */
  audience?: string;
}

export interface ArProfileBilingualRecommendation {
  fr: ArProfileRecommendationCopy;
  en: ArProfileRecommendationCopy;
}

export interface ArNarrativeRecommendations {
  version: typeof AR_RECOMMENDATION_VERSION;
  status: ArRecommendationStatus;
  /** Present only when status === 'SKIPPED', otherwise null. */
  skipReason: ArRecommendationSkipReason | null;
  /** Model identifier actually used (e.g. 'gemini-3.5-flash-lite'), null when not called. */
  model: string | null;
  /**
   * Deterministic fingerprint of the A&R decision state (tier | aiGate | monthlyListeners | recommendation codes of
   * discovery, signing and artist).
   * Clients render `profiles` only when `stateKey` matches the current evaluation state,
   * otherwise they transparently fall back to the legacy template.
   */
  stateKey: string;
  /**
   * True when a regeneration (e.g. after an artist link change) failed and the previous SUCCESS copy was kept.
   * Its `stateKey` then no longer matches the current evaluation: clients show the legacy template and a
   * discreet "refresh" hint instead of the stale copy. Absent otherwise.
   */
  stale?: boolean;
  /** Present only when status === 'SUCCESS', otherwise null. */
  profiles: {
    discovery: ArProfileBilingualRecommendation;
    signing: ArProfileBilingualRecommendation;
    artist: ArProfileBilingualRecommendation;
  } | null;
}

export interface ArRecommendationStateInput {
  tier: string;
  /** An instrumental adds a segment: the narrative must not speak of a voice or lyrics */
  audioType?: string;
  aiGate: { blocked: boolean; suspected?: boolean };
  metrics?: { monthlyListeners: number | null };
  profiles: {
    discovery: { recommendation: string };
    signing: { recommendation: string };
    artist: { recommendation: string };
  };
}

/**
 * Computes a stable state fingerprint for an A&R evaluation so clients can verify
 * whether stored narrative copy is still aligned with the active score & artist stats.
 */
export function computeArRecommendationStateKey(ev: ArRecommendationStateInput): string {
  const gate = ev.aiGate.blocked ? 'blocked' : ev.aiGate.suspected ? 'suspected' : 'ok';
  const listeners =
    typeof ev.metrics?.monthlyListeners === 'number' && Number.isFinite(ev.metrics.monthlyListeners)
      ? String(ev.metrics.monthlyListeners)
      : 'none';
  return [
    ev.tier,
    gate,
    listeners,
    ev.profiles.discovery.recommendation,
    ev.profiles.signing.recommendation,
    ev.profiles.artist.recommendation,
    // Only instrumentals add a segment, so the keys of the narratives already stored for sung tracks do not change
    ...(ev.audioType === 'instrumental' ? ['instrumental'] : []),
  ].join('|');
}
