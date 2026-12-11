---
name: libtv-video-studio
description: >-
  Universal LibTV-powered video production studio supporting multiple genres
  (kids-science, music-video, short-drama, and custom projects). Routes layered
  genre workflows/presets and optional series IP packs on top of a unified model
  capability registry, universal storyboard schema, LibTV CLI runner, visual QA,
  and FFmpeg assembly.
---

# LibTV Video Studio — Universal Video Production Router

Three-layer architecture: **Base Engine** (`config/`, `references/`, `scripts/`) + **Genre Methodology** (`workflows/<genre>.md`, `presets/<genre>.json`) + **Optional Series IP Packs** (`series/<name>/series-bible.json`).

## Built-In Genres & Optional Series Layer

- **Built-in genres**: `kids-science` (16:9 `dialogue-first` edutainment), `music-video` (16:9/9:16 `music-first` beat-synced MV), `short-drama` (9:16 `visual-first` vertical drama/comic drama).
- **Optional `--series <name>`**: Loads recurring `characters[]`, `locations[]`, cloned voice anchors, `visualStyle`, `ipRituals`, and `endingEffect` from `series/<name>/series-bible.json` (e.g., `series/xiaodouya/`), automatically copying master assets into the new project workspace.

## Stage 0: Pre-Flight & Genre Routing

1. **Identify `genre` & optional `series`**: Match user intent to `workflows/<genre>.md` + `presets/<genre>.json`, and check whether a reusable `series/<name>/` pack applies.
2. **Load layered config** (precedence: `config/models.json#defaults` < `presets/<genre>.json#models` < `storyboard.json#models` < user override):
   - Read `config/models.json` for resolved model capabilities (`durationMode`, `supportsMultiShotPack`, `supportsAudioRef`, `supportsTailFrame`, `supportedRatios`, `extraParams`).
   - Read `workflows/<genre>.md` and `presets/<genre>.json` for structure, pacing, subtitles, and ending defaults.
3. **Confirm only unspecified items**: aspect ratio (`16:9` / `9:16` / `1:1`), target duration, `audioDriveMode`, `--series`, and model overrides.
4. **Initialize workspace**: run `<skillDir>/scripts/init-project.mjs <slug> --title "<Title>" --genre <genre> [--series <name>] [--ratio ...] [--duration ...]`.

---

## Phase I: Planning, Verification & Storyboard (0 AI Credits)

1. Execute genre planning and any mandatory verification in `workflows/<genre>.md` (e.g., `references/fact-check-rubric.md` for `kids-science`, song beat-map for `music-video`, or cast/location sheet for `short-drama`).
2. Author `<projectDir>/storyboard.json` conforming to [references/storyboard-schema.md](./references/storyboard-schema.md) and the resolved video model's `supportsMultiShotPack` / `durationMode`.
3. Run `<skillDir>/scripts/export-script-review.mjs --storyboard <projectDir>/storyboard.json` to persist `plan.md` and `script-review.md`.

> **🚦 HUMAN GATE 1 (Mandatory)**: Present links to `plan.md` & `script-review.md` plus the formatted review table in chat. **Do NOT invoke LibTV generation commands until the user approves.**

---

## Phase II: Visual & Vocal Anchors (Minimal Credits)

1. **Reuse or generate anchors**: If `--series` was used, run `<skillDir>/scripts/libtv-runner.mjs upload-anchors --storyboard <projectDir>/storyboard.json` to upload locked masters (hash-deduped). Otherwise generate new `characters[]` and `locations[]` sheets using the resolved `image` model and inspect every image via `read_file`.
2. **Voice anchor audition** (when using TTS): Generate or upload 1 reference voice per speaking character (`requiresAuditionBeforeBatch: true`) and **audition via `read_file`** before batch synthesis.

> **🚦 HUMAN GATE 2 (Mandatory for new anchors)**: Present newly generated character/location sheets for user approval before batch video production.

---

## Phase III: Audio-Driven Production, QA & Final Assembly

1. **Audio & timing calibration**: Prepare per-shot VO or `masterMusicPath`, then run `<skillDir>/scripts/prepare-audio.mjs --storyboard <projectDir>/storyboard.json` to validate durations, compute `videoDurationSec`, and export each pack's `packAudioPath`.
2. **Keyframes & LibTV video generation**: Run `<skillDir>/scripts/libtv-runner.mjs run-pack --all --storyboard <projectDir>/storyboard.json` (use `--dry-run` first to verify commands; supports `--pack <id>`, `--force`, and `continuityFromPrevTail: true`).
3. **Contact-sheet visual QA**: Run `<skillDir>/scripts/inspect-clips.py <projectDir>/clips --out <projectDir>/qa-sheets` and visually inspect all sheets via `read_file`. Re-generate only defective packs.
4. **FFmpeg final assembly & delivery QA**: Run `<skillDir>/scripts/assemble-video.mjs --storyboard <projectDir>/storyboard.json --out <projectDir>/final.mp4`, then verify against [references/qa-checklist.md](./references/qa-checklist.md) (audition QA audio + inspect QA frames via `read_file`) before delivering.

## Core References
- Model registry: [config/models.json](./config/models.json)
- Universal schema: [references/storyboard-schema.md](./references/storyboard-schema.md)
- Delivery QA & fact-check rubrics: [references/qa-checklist.md](./references/qa-checklist.md) · [references/fact-check-rubric.md](./references/fact-check-rubric.md)
- Genres: `workflows/{kids-science,music-video,short-drama}.md` & `presets/{kids-science,music-video,short-drama}.json`
- Series IP packs: `series/<name>/series-bible.json` (built-in example: `series/xiaodouya/`)
