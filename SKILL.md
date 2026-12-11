---
name: libtv-video-studio
version: 1.0.0
description: >-
  Universal LibTV-powered video production studio supporting multiple genres
  (kids-science, music-video, short-drama, and user co-created genres). Separates
  the base engine from genre workflows/presets and external business series IP
  packs.
---

# LibTV Video Studio — Universal Video Production Router

Three-layer separation: **Base Engine** (`config/`, `references/`, `scripts/`) + **Genre Layer** (`workflows/<genre>.md`, `presets/<genre>.json`) + **External Series IP Layer** (`--series <external-path>` or `LIBTV_SERIES_DIR`, never stored inside this skill repo).

## Stage 0: Flexible Entry, Genre Routing & Pre-Flight

1. **Flexible Entry (Halfway Jump-In)**: Support starting from a raw idea **or** jumping directly into the matching phase when the user already supplies a finished script, MP3/WAV song/VO, or pre-generated clips.
2. **Match genre**:
   - **Built-in / existing genre** (`kids-science`, `music-video`, `short-drama`, or custom): load `workflows/<genre>.md` + `presets/<genre>.json` + [config/models.json](./config/models.json) (precedence: `defaults` < `preset` < `storyboard` < user override).
   - **Unmatched genre / new format**: ask whether the user wants a **one-off project (`generic`)** or to **co-create a reusable genre via [workflows/_genre-creator.md](./workflows/_genre-creator.md)** (`scripts/init-genre.mjs`).
3. **1-Turn Pre-Flight Checklist** (ask **only** unspecified items in a single concise message):
   - **Visual style (`visualStyle`)**: If no `--series` and no user-specified style, list `preset.styleSuggestions[]` for quick selection or custom input (if `--series` is set, inherit silently without re-asking).
   - **Cast & voice tone** (only when no `--series`): 1-line check on whether on-screen characters are needed, count, and vocal vibe.
   - **Language, subtitles & BGM**: `language` (`zh`/`en`/`ja`/`ko`), hard subtitles (`on`/`off`), BGM mood/style (or user-supplied audio).
   - **Format & overrides**: aspect ratio (`16:9`/`9:16`/`1:1`), target duration, external `--series` path/name ([series-bible-schema.md](./references/series-bible-schema.md)), and model overrides.
4. **Initialize workspace**: run `<skillDir>/scripts/init-project.mjs <slug> --title "<Title>" --genre <genre> [--series ...] [--ratio ...] [--duration ...] [--style ...] [--lang ...] [--no-subtitles]`.

---

## Phase I: Planning, Verification & Storyboard (0 AI Credits)

1. Execute genre planning and mandatory pre-gates in `workflows/<genre>.md` (e.g., [fact-check-rubric.md](./references/fact-check-rubric.md) for knowledge genres, song-first audition gate for `music-video`, or cast/location sheets for `short-drama`).
2. Author `<projectDir>/storyboard.json` conforming to [references/storyboard-schema.md](./references/storyboard-schema.md) and the resolved video model's `supportsMultiShotPack` / `durationMode`.
3. Run `<skillDir>/scripts/export-script-review.mjs --storyboard <projectDir>/storyboard.json` to persist `plan.md` and `script-review.md`.
4. **Pre-Gate Self-Audit (Mandatory before Gate 1)**:
   - **Machine Hard Audit**: Check `export-script-review.mjs` output (`audit.warnings`); fix every `WARN` and re-export until `PASS`.
   - **Director Content Self-Review**: Switch to a tough reviewer mindset and verify: (a) the first 3–6s hook is sharp with zero filler; (b) every `visualBeat` is concrete and cinematic (replace generic stock metaphors); (c) CTA search terms, brand/repo names use exact searchable names with zero invented facts/stats. Fix any weakness before presenting to the user.

> **🚦 HUMAN GATE 1 (Mandatory)**: Present links to `plan.md` & `script-review.md` plus the formatted review table. **Do NOT invoke LibTV generation commands until approved.**

---

## Phase II: Visual & Vocal Anchors (Minimal Credits)

1. **Reuse or generate anchors**: With `--series`, run `<skillDir>/scripts/libtv-runner.mjs upload-anchors --storyboard <projectDir>/storyboard.json` (hash-deduped). Otherwise generate `characters[]` and `locations[]` sheets via the resolved `image` model and inspect every image with `read_file`.
2. **Voice anchor audition** (when using TTS): Generate or upload 1 reference voice per speaking character (`requiresAuditionBeforeBatch: true`) and **audition via `read_file`** before batch synthesis.

> **🚦 HUMAN GATE 2 (Mandatory for new anchors)**: Present newly generated character/location sheets for user approval before batch video production.

---

## Phase III: Audio-Driven Production, QA & Delivery

1. **Audio & timing calibration**: Prepare per-shot VO or `masterMusicPath`. For `Seed Audio 1.5`, pass language/expression strictly via `-s` params (never embed metadata like `语种：中文` inside the spoken text), add spoken spacing for English acronyms/hyphens (`M V`, `libtv video studio`) while keeping `subtitleLines` exact (`MV`, `libtv-video-studio`), and audition **every** generated VO clip completely via `read_file` for leaked instructions, English mispronunciations, and polyphones. In `dialogue-first` / `visual-first`, generate instrumental BGM via `Mureka V8` (`scene=Music`, `instrumental=1`) if enabled with no local file. Run `<skillDir>/scripts/prepare-audio.mjs --storyboard <projectDir>/storyboard.json`.
2A. **Opening Keyframes & Review Gate**: Run `<skillDir>/scripts/libtv-runner.mjs run-pack --all --keyframes-only --storyboard <projectDir>/storyboard.json` (skips `continuityFromPrevTail: true` packs safely), inspect every downloaded keyframe with `read_file`, and present them to the user for confirmation. Re-generate any rejected keyframe with `--pack <id> --keyframes-only --force`. **Do NOT start video generation until keyframes are approved.**
2B. **Batch Video Generation**: Once keyframes are approved, run `<skillDir>/scripts/libtv-runner.mjs run-pack --all --storyboard <projectDir>/storyboard.json` (automatically reuses cached keyframes, extracts tail frames where `continuityFromPrevTail: true`, and generates videos; verify with `--dry-run` first).
3. **Contact-sheet visual QA**: Run `<skillDir>/scripts/inspect-clips.py <projectDir>/clips --out <projectDir>/qa-sheets` and inspect all sheets via `read_file`. Re-generate only defective packs.
4. **FFmpeg final assembly & QA**: Run `<skillDir>/scripts/assemble-video.mjs --storyboard <projectDir>/storyboard.json --out <projectDir>/final.mp4`, then verify against [references/qa-checklist.md](./references/qa-checklist.md) (audition QA audio + inspect QA frames via `read_file`).
5. **IP Graduation Loop**: After delivering `final.mp4`, if no `--series` was used and new character/location/voice anchors were created, ask whether the user wants to export these approved masters into an external directory (`series-bible.json`) for 0-credit reuse in future episodes.

## Core References
- Model registry: [config/models.json](./config/models.json)
- Schemas: [references/storyboard-schema.md](./references/storyboard-schema.md) · [references/series-bible-schema.md](./references/series-bible-schema.md)
- QA & verification: [references/qa-checklist.md](./references/qa-checklist.md) · [references/fact-check-rubric.md](./references/fact-check-rubric.md)
- Genres & co-creation: `workflows/{kids-science,music-video,short-drama,_genre-creator}.md` & `presets/<genre>.json`
