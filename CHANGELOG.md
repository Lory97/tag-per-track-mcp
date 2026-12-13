# Changelog

All notable changes to `tag-per-track-mcp` are documented in this file.

## [Unreleased]

### Changed
- Aligned with A&R scoring 2.4 of the API: the `analyze_audio` description, the A&R qualification prompt and the README tell agents to judge the AI origin from the graded `arEvaluation.aiGate` instead of the raw `ai_detection.verdict` (a human track can come back `AI_GENERATED` raw and only "possible AI" once graded). README thresholds updated: confirmed from 85 %, or from 70 % with a generator scoring 60 % or more.
- `generatorScore` added to the AI detection type.
- The version fallback used when `package.json` cannot be read is now `0.0.0`.

## [1.8.1] - 2026-12-13

Security and trust release: no change to the tools' arguments, results or prices.

### Security
- `@modelcontextprotocol/sdk` 1.29.0 → 1.32.2 and `zod` 4.3.6 → 4.6.7, which fix the advisories reported against them (memory exhaustion on large requests and constrained collections, request size limits, task and OAuth issues). `npm audit fix` also raised `viem` to 2.58.13 (`ws` 8.23.1) and the transitive `hono`, `@hono/node-server`, `proxy-addr`, `qs`. `npm audit --omit=dev` reports 0 vulnerabilities.
- `MAX_SPENDING_USDC=Infinity` now falls back to the 0.50 USDC default instead of throwing at payment time.
- **A malformed wallet private key is refused** (anything but `0x` followed by 64 hex characters). The server still starts and logs the error, so the tools stay discoverable, but `analyze_audio`, `analyze_audio_with_lyrics`, `analyze_audio_batch` and `triage_demo_folder` (dry run included) return a clear error without sending any request. A Studio API key, when set, still takes priority. Before, the key only raised a startup warning and failed at signing time, after the first call to the API.

### Added
- **Tool annotations** (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) on the 5 tools. The analyses are marked as neither read-only nor idempotent since every call spends credits or USDC; `lookup_artist_stats` is read-only and idempotent. `manifest.json` does not carry them: the MCPB tool schema only accepts `name` and `description`.
- **Tests** (`npm test`, vitest, offline): `tools/list` (5 tools, annotations, valid input schemas, price unit per auth mode), paid tools refusing a malformed key before any request, pricing notes, private key format and auth priority, track hints, pinned `payTo` and USDC contract, `MAX_SPENDING_USDC` cap.
- README: the wallet private key never leaves the machine; it only signs the x402 payment locally.

### Changed
- `src/index.ts` is now only the stdio entry point; the server and its handlers live in `src/server.ts`, the auth resolution in `src/auth.ts`. The payment checks of `src/x402.ts` are exported (`assertPinnedRecipient`, `assertApprovedAsset`, `assertWithinSpendingCap`) with unchanged messages.

## [1.8.0] - 2026-12-09

Aligned with A&R scoring v2.3 of the API (Label and Artist readings, declared audio type).

### Changed
- **`beatmaker` profile replaced by `artist`**: `ArProfile` is now `discovery` | `signing` | `artist`. The `artist` profile is the pre-release check of an artist's own track (production 0.55, listening 0.45; streaming traction and loyalty never weigh) with the recommendation codes `ready_to_release`, `polish`, `fix_master` and `boost_energy`.
- `triage_demo_folder` and the `triage_demos` prompt accept `profile: "artist"`; `auto` now reads `artist` for instrumentals (`suggestedProfile`). `beatmaker`, which the API no longer scores, is read as `artist` so clients holding the 1.7.0 tool list still get a ranking.
- Narrative contract synced: `artist` entry with the optional `audience` line, `PENDING` status, `stale` flag and the instrumental segment of `stateKey`.
- Track action contract synced: `release_kit` replaces `beatmaker_pack`, `VERIFICATION_REQUIRED` skip reason.

### Added
- **Declared audio type**: optional `audioType` (`auto` | `vocal` | `instrumental`) on `analyze_audio`, `analyze_audio_with_lyrics`, `analyze_audio_batch` (batch-level and per track) and `triage_demo_folder` (whole folder). A declared type wins over the voice detection; it never changes the score.
- `arEvaluation.audioTypeSource` (`declared`, `title` or `detected`) typed, and `audio.audioTypeSource` in the compact triage report.
- **`prerelease_check` prompt**: an artist checks their own unreleased track (verdict, frank opinion, mix and master fixes when needed, where the track can find its audience).

## [1.7.0] - 2026-11-26

### Added
- **Structured `lyricsAnalysis` support (`v1.0` contract)**:
  - Added canonical `LyricsAnalysis` TypeScript contract (`src/lyrics-analysis.contract.ts`) and typed `AudioAnalysisResult.lyricsAnalysis` in `src/x402.ts`.
  - Preserved full `lyricsAnalysis` payloads in `analyze_audio_with_lyrics` and `analyze_audio` (when `extractLyrics: true`), covering local lexical metrics (`wordCount`, `uniqueWordCount`, `vocabularyRichness`, `repetitionRatio`, `hookCandidates`, `wordsPerMinute`, `language`) and semantic analysis (`themes`, `polarity`, `emotions`, `explicitContent`, `narrativePerspective`, `summary`, `languageMix`).
  - Added compact `lyricsAnalysis` summaries (`status`, `themes`, `polarity`, `explicitLevel`, `vocabularyRichness`, `summary`) to `triage_demo_folder` track entries when `extractLyrics: true`.
- **Tool descriptions & manifest sync**:
  - Updated `analyze_audio_with_lyrics`, `analyze_audio`, and `triage_demo_folder` tool descriptions in `src/index.ts` and synchronized `manifest.json`.
  - Documented `lyricsAnalysis` fields and behavior in `README.md`.

## [1.6.4] - 2026-11-08

### Changed
- Dropped Smithery integration following service shutdown and updated A&R prompt wording.
- Added release helper script (`scripts/release.sh`) and documented `lyricsInfo` and nullable Spotify `popularity`.
