---
name: libtv-video-studio
description: >-
  Universal LibTV-powered video production studio supporting multiple genres
  (explainers, kids science, music videos, short dramas, brand films). Routes
  genre-specific workflows and presets on top of a unified model capability
  registry, universal storyboard schema, LibTV CLI orchestration, contact-sheet
  QA, and FFmpeg 1080P assembly.
---

# LibTV Video Studio — Universal Video Production Router

Unified production engine (`1 Base Engine + N Genre Workflows/Presets`). All model capabilities live in `config/models.json`; all genre storytelling rules live in `workflows/<genre>.md` and `presets/<genre>.json`.

## Stage 0: Pre-Flight & Genre Routing

1. **Identify or confirm `genre`**: Match user intent to an available `workflows/<genre>.md` + `presets/<genre>.json` (or use generic custom mode if no genre preset exists).
2. **Load layered configuration** (strict override order: `config/models.json#defaults` < `presets/<genre>.json#models` < `storyboard.json#models` < user override):
   - Read `config/models.json` to inspect resolved model capabilities (`durationMode`, `supportsMultiShotPack`, `supportsAudioRef`, `supportsTailFrame`, `supportedRatios`).
   - Read `workflows/<genre>.md` and `presets/<genre>.json` for genre structure, pacing, aspect ratio, audio drive mode, subtitle style, and ending effect.
3. **Confirm only unspecified parameters**: aspect ratio (`16:9` / `9:16` / `1:1`), target duration, `audioDriveMode` (`dialogue-first` / `music-first` / `visual-first`), and any model overrides.
4. **Initialize project workspace**: run `<skillDir>/scripts/init-project.mjs` to create the project directory.

---

## Phase I: Planning, Verification & Storyboard (0 AI Credits)

1. Execute the creative planning and any genre-required verification steps defined in `workflows/<genre>.md` (e.g., fact-checking, lyric beat-mapping, or dramatic beat sheet).
2. Author `<projectDir>/storyboard.json` strictly conforming to [references/storyboard-schema.md](./references/storyboard-schema.md):
   - Respect the resolved video model's `supportsMultiShotPack` and `durationMode` (`continuous` multi-shot packs vs `discrete` 1-shot packs).
   - Define `characters[]` and `locations[]` anchor sheets needed for visual continuity.
3. Run `<skillDir>/scripts/export-script-review.mjs --storyboard <projectDir>/storyboard.json` to persist `<projectDir>/plan.md` and `<projectDir>/script-review.md`.

> **🚦 HUMAN GATE 1 (Mandatory)**: Present links to `plan.md` and `script-review.md` plus the formatted review table in chat. **Do NOT invoke LibTV generation commands until the user approves the plan and storyboard.**

---

## Phase II: Visual & Vocal Anchors (Minimal Credits)

1. **Reuse or generate anchors**:
   - Reuse existing locked character/location/voice masters via `libtv upload` whenever the user requests series continuity.
   - Otherwise, generate `characters[]` and `locations[]` anchor images using the resolved `image` model (`config/models.json`), download watermark-free if account is VIP, and inspect every anchor image with `read_file`.
2. **Voice anchor audition** (when `audioDriveMode` uses TTS):
   - Generate or upload 1 reference voice per speaking character using the resolved `tts` model (`requiresAuditionBeforeBatch: true`) and **audition via `read_file`** before batch synthesis.

> **🚦 HUMAN GATE 2 (Mandatory for new anchors)**: Present newly generated character/location anchor images for user approval before batch video production.

---

## Phase III: Audio-Driven Production, QA & Final Assembly

1. **Audio preparation & timing calibration**:
   - `dialogue-first`: synthesize per-shot VO (using voice cloning if `supportsVoiceCloning: true`), download, and run `<skillDir>/scripts/prepare-audio.mjs` to calibrate slot durations and pre-mix `packAudioPath`.
   - `music-first`: generate or import `audio.masterMusicPath`, slice each pack's exact `musicStartSec`–`musicEndSec` into `packAudioPath`.
   - `visual-first`: calibrate explicit `targetDurationSec` slots plus any dialogue/SFX cues.
2. **Keyframes & LibTV video generation**:
   - For each pack: either extract the previous clip's tail frame (`continuityFromPrevTail: true`) or generate the opening keyframe with `--left` character/location refs (`refRequiresModeType` from `config/models.json`).
   - Dispatch video generation via `<skillDir>/scripts/libtv-runner.mjs` adapting automatically to `models.json` capabilities (attaching `packAudioPath` as `--left` when `supportsAudioRef: true`, clamping/snapping `videoDurationSec`).
3. **Contact-sheet visual QA**:
   - Run `<skillDir>/scripts/inspect-clips.py` and visually inspect all contact sheets with `read_file`. Re-generate only defective packs.
4. **FFmpeg final assembly & delivery QA**:
   - Run `<skillDir>/scripts/assemble-video.mjs` to mix audio (`dialogue-first` BGM ducking, `music-first` master passthrough, or `keepOriginalAudio` blend), render subtitles per `subtitles.mode`, and apply `endingEffect`.
   - Inspect extracted QA audio and video frames with `read_file` before delivering `final.mp4`, `final.srt` (if enabled), `plan.md`, and the LibTV canvas URL.

## Core References
- Model capability registry: [config/models.json](./config/models.json)
- Universal storyboard contract: [references/storyboard-schema.md](./references/storyboard-schema.md)
- Genre workflows & presets: `workflows/<genre>.md` and `presets/<genre>.json`
