# Changelog

All notable changes to `libtv-video-studio` are documented in this file.
This project follows [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`).

## [1.0.0] - 2026-12-11

### Added
- **Unified Base Engine (`config/`, `references/`, `scripts/`)**:
  - `config/models.json`: LibTV model capability registry (`Lib Image 2.6 Pro`, `MAGI-2`, `Seed Audio 1.5`, `Mureka V8`, plus `single-shot-discrete-template`) with 4-level override precedence and `extraParams` passthrough.
  - `references/storyboard-schema.md`: Universal `storyboard.json` contract supporting `dialogue-first`, `music-first`, and `visual-first`, multi-aspect ratios (`16:9` / `9:16` / `1:1`), `language`, `characters[]` & `locations[]`, `source: "ai" | "local"`, `transitionToNext`, and pluggable `endingEffect`.
  - `scripts/init-project.mjs`, `init-genre.mjs`, `export-script-review.mjs` (with 5-rule Pre-Gate Hard Audit), `prepare-audio.mjs`, `libtv-runner.mjs` (with `--dry-run`, `--keyframes-only` review gate, `libtv-state.json` resume, tail-frame continuity, and `source: "local"` protection), `inspect-clips.py` (aspect-ratio-aware & Windows Unicode-safe), and `assemble-video.mjs` (zero-drift `xfade`, `tpad` anti-black-frame guard, 3-mode audio mixing, `alimiter`, cross-platform subtitles, and pluggable endings).
- **Built-In Genres & Co-Creation (`workflows/`, `presets/`)**:
  - `kids-science`, `music-video` (with song-first audition gate), `short-drama`, each with curated `styleSuggestions[]` and `reviewChecklist[]`.
  - `_genre-creator`: Guided 5-dimension co-creation workflow + Genre Self-Audit to scaffold reusable custom genres.
- **External Business Asset Separation**:
  - `references/series-bible-schema.md` + external `--series <path|name>` and `LIBTV_SERIES_DIR` resolution; zero bundled binary media assets inside the skill repository.
