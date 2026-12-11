# libtv-video-studio

Universal LibTV-powered video production Agent Skill built on a **3-layer architecture**:
**1 Unified Base Engine + N Genre Workflows/Presets + Optional Series IP Asset Packs**.

## Architecture

- **Layer 1 — Unified Base Engine**:
  - `SKILL.md`: Concise multi-genre router & 3-Phase / 2-Gate production pipeline
  - `config/models.json`: LibTV model capability registry (`imageModels`, `videoModels`, `ttsModels`, `musicModels`, `extraParams`) with 4-level override precedence
  - `references/`: `storyboard-schema.md` (`dialogue-first`, `music-first`, `visual-first`), `qa-checklist.md`, `fact-check-rubric.md`
  - `scripts/`:
    - `lib/config-utils.mjs`: Shared FFmpeg resolver, duration prober, 4-level model resolver, preset & series loaders
    - `init-project.mjs`: Workspace initializer supporting `--genre`, `--series`, `--ratio`, `--drive-mode`
    - `export-script-review.mjs`: Formats `script-review.md` & consolidated `plan.md` for Human Gate 1
    - `prepare-audio.mjs`: Multi-mode timing calibrator & pack audio pre-mixer (`vo/pack-XX-vo.wav` or `audio/pack-XX-music.wav`)
    - `libtv-runner.mjs`: Unified LibTV CLI runner with `libtv-state.json` hash-deduped uploads, tail-frame continuity, resume, & `--dry-run`
    - `inspect-clips.py`: Aspect-ratio-aware (`16:9` / `9:16` / `1:1`) OpenCV contact-sheet generator (Windows Unicode-safe)
    - `assemble-video.mjs`: Adaptive-resolution FFmpeg assembler with `tpad` anti-black-frame guard, 3-mode audio mixing, `alimiter`, subtitles, & pluggable `endingEffect`
- **Layer 2 — Built-In Genre Workflows & Presets**:
  - `kids-science`: Ages 3–6 edutainment story-quest (`16:9`, `dialogue-first`, hard-gate fact-checking)
  - `music-video`: Song-first beat-synced MV (`16:9` / `9:16`, `music-first`, lyrics mode)
  - `short-drama`: Vertical AI drama / comic drama (`9:16`, `visual-first`, dual character/location locks & tail-frame continuity)
- **Layer 3 — Optional Series IP Packs (`series/`)**:
  - `series/xiaodouya/`: Complete recurring IP pack (dual 2K character sheets, locked `Seed Audio 1.5` voice masters, trademark `sfx-ding.wav`, and `iris-out` ending config). Pass `--series xiaodouya` to `init-project.mjs` to inherit automatically.
