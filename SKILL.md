---
name: libtv-video-studio
description: >-
  Universal LibTV-powered video production studio supporting multiple genres
  (kids-science, music-video, short-drama, and user co-created genres). Separates
  the base engine from genre workflows/presets and external business series IP
  packs.
---

# LibTV Video Studio — Universal Video Production Router

Three-layer separation: **Base Engine** (`config/`, `references/`, `scripts/`) + **Genre Layer** (`workflows/<genre>.md`, `presets/<genre>.json`) + **External Series IP Layer** (`--series <external-path>` or `LIBTV_SERIES_DIR`, never stored inside this skill repo).

## Stage 0: Pre-Flight & Genre Routing

1. **Match genre**:
   - **Hits built-in genre** (`kids-science`, `music-video`, `short-drama`, or an already-created custom genre): load `workflows/<genre>.md` + `presets/<genre>.json`.
   - **New / unmatched genre or user asks to create a new format**: ask whether the user wants a **one-off project (`generic`)** or to **co-create a reusable genre via [workflows/_genre-creator.md](./workflows/_genre-creator.md)** (using `<skillDir>/scripts/init-genre.mjs`).
2. **Load layered config** (precedence: `config/models.json#defaults` < `presets/<genre>.json#models` < `storyboard.json#models` < user override):
   - Read [config/models.json](./config/models.json) for model capabilities (`durationMode`, `supportsMultiShotPack`, `supportsAudioRef`, `supportsTailFrame`, `supportedRatios`, `extraParams`).
3. **Confirm only unspecified parameters**: aspect ratio (`16:9` / `9:16` / `1:1`), target duration, `audioDriveMode`, external `--series` path/name (see [references/series-bible-schema.md](./references/series-bible-schema.md)), and model overrides.
4. **Initialize project**: run `<skillDir>/scripts/init-project.mjs <slug> --title "<Title>" --genre <genre> [--series <external-path-or-name>] [--ratio ...] [--duration ...]`.

---

## Phase I: Planning, Verification & Storyboard (0 AI Credits)

1. Execute genre planning and any mandatory verification in `workflows/<genre>.md` (e.g., [references/fact-check-rubric.md](./references/fact-check-rubric.md) for knowledge genres, beat-mapping for `music-video`, or cast/set sheets for `short-drama`).
2. Author `<projectDir>/storyboard.json` conforming to [references/storyboard-schema.md](./references/storyboard-schema.md) and the resolved video model's `supportsMultiShotPack` / `durationMode`.
3. Run `<skillDir>/scripts/export-script-review.mjs --storyboard <projectDir>/storyboard.json` to persist `plan.md` and `script-review.md`.

> **🚦 HUMAN GATE 1 (Mandatory)**: Present links to `plan.md` & `script-review.md` plus the formatted review table in chat. **Do NOT invoke LibTV generation commands until the user approves.**

---

## Phase II: Visual & Vocal Anchors (Minimal Credits)

1. **Reuse or generate anchors**: If `--series` was used, run `<skillDir>/scripts/libtv-runner.mjs upload-anchors --storyboard <projectDir>/storyboard.json` (hash-deduped). Otherwise generate new `characters[]` and `locations[]` sheets using the resolved `image` model and inspect every image via `read_file`.
2. **Voice anchor audition** (when using TTS): Generate or upload 1 reference voice per speaking character (`requiresAuditionBeforeBatch: true`) and **audition via `read_file`** before batch synthesis.

> **🚦 HUMAN GATE 2 (Mandatory for new anchors)**: Present newly generated character/location sheets for user approval before batch video production.

---

## Phase III: Audio-Driven Production, QA & Final Assembly

1. **Audio & timing calibration**: Prepare per-shot VO or `masterMusicPath`, then run `<skillDir>/scripts/prepare-audio.mjs --storyboard <projectDir>/storyboard.json` to validate durations, compute `videoDurationSec`, and export each pack's `packAudioPath`.
2. **Keyframes & LibTV video generation**: Run `<skillDir>/scripts/libtv-runner.mjs run-pack --all --storyboard <projectDir>/storyboard.json` (verify with `--dry-run` first; supports `--pack <id>`, `--force`, and `continuityFromPrevTail: true`).
3. **Contact-sheet visual QA**: Run `<skillDir>/scripts/inspect-clips.py <projectDir>/clips --out <projectDir>/qa-sheets` and visually inspect all sheets via `read_file`. Re-generate only defective packs.
4. **FFmpeg final assembly & delivery QA**: Run `<skillDir>/scripts/assemble-video.mjs --storyboard <projectDir>/storyboard.json --out <projectDir>/final.mp4`, then verify against [references/qa-checklist.md](./references/qa-checklist.md) (audition QA audio + inspect QA frames via `read_file`) before delivering.

## Core References
- Model registry: [config/models.json](./config/models.json)
- Schemas: [references/storyboard-schema.md](./references/storyboard-schema.md) · [references/series-bible-schema.md](./references/series-bible-schema.md)
- QA & verification: [references/qa-checklist.md](./references/qa-checklist.md) · [references/fact-check-rubric.md](./references/fact-check-rubric.md)
- Genres & co-creation: `workflows/{kids-science,music-video,short-drama,_genre-creator}.md` & `presets/<genre>.json`
