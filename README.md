# libtv-video-studio

Universal LibTV-powered video production Agent Skill built on a **clean 3-layer separation** (pure text/code repo — zero bundled binary business assets):
**1 Unified Base Engine + N Genre Workflows/Presets + External User-Owned Series IP Packs**.

## Architecture

- **Layer 1 — Unified Base Engine**:
  - `SKILL.md`: Concise multi-genre router & 3-Phase / 2-Gate production pipeline
  - `config/models.json`: LibTV model capability registry (`imageModels`, `videoModels`, `ttsModels`, `musicModels`, `extraParams`) with 4-level override precedence
  - `references/`: `storyboard-schema.md`, `series-bible-schema.md`, `qa-checklist.md`, `fact-check-rubric.md`
  - `scripts/`:
    - `lib/config-utils.mjs`: Shared FFmpeg resolver, duration prober, 4-level model resolver, preset loader, and external `resolveSeries()`
    - `init-genre.mjs`: Custom genre scaffolder (`presets/<slug>.json`, `workflows/<slug>.md`, optional external `series-bible.json`)
    - `init-project.mjs`: Workspace initializer supporting `--genre`, external `--series`, `--ratio`, `--drive-mode`
    - `export-script-review.mjs`: Formats `script-review.md` & consolidated `plan.md` for Human Gate 1
    - `prepare-audio.mjs`: Multi-mode timing calibrator & pack audio pre-mixer (`vo/pack-XX-vo.wav` or `audio/pack-XX-music.wav`)
    - `libtv-runner.mjs`: Unified LibTV CLI runner with `libtv-state.json` hash-deduped uploads, tail-frame continuity, resume, & `--dry-run`
    - `inspect-clips.py`: Aspect-ratio-aware (`16:9` / `9:16` / `1:1`) OpenCV contact-sheet generator (Windows Unicode-safe)
    - `assemble-video.mjs`: Adaptive-resolution FFmpeg assembler with `tpad` anti-black-frame guard, 3-mode audio mixing, `alimiter`, subtitles, & pluggable `endingEffect`
- **Layer 2 — Built-In & Co-Created Genre Modules**:
  - `kids-science`: Ages 3–6 edutainment story-quest (`16:9`, `dialogue-first`, hard-gate fact-checking)
  - `music-video`: Song-first beat-synced MV (`16:9` / `9:16`, `music-first`, lyrics mode)
  - `short-drama`: Vertical AI drama / comic drama (`9:16`, `visual-first`, dual character/location locks & tail-frame continuity)
  - `_genre-creator`: Guided 5-dimension co-creation workflow to scaffold new reusable genres via `scripts/init-genre.mjs`
- **Layer 3 — External Business Series IP Packs**:
  - Keep character sheets, voice masters, and trademark SFX **outside** this skill repository in your own project/IP directory following `references/series-bible-schema.md`.
  - Pass `--series /path/to/my-series` directly to `init-project.mjs`, or set `LIBTV_SERIES_DIR=/path/to/all-series` and pass `--series <name>`.
