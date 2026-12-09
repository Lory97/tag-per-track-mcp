# Changelog

All notable changes to `tag-per-track-mcp` are documented in this file.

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
