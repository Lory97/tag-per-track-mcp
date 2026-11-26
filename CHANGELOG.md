# Changelog

All notable changes to `tag-per-track-mcp` are documented in this file.

## [1.7.0] - Unreleased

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
