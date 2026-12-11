# Custom Genre Co-Creation Guide (`_genre-creator`)

Load this workflow when the user requests a video format not covered by built-in genres (e.g., retro game commentary, tech reviews, pet vlogs, bedtime stories) and wants to save it as a reusable genre preset + workflow.

## Step 1: Compact 5-Dimension Interview (1–2 Turns Max)

Do **not** ask 10 separate mechanical questions. Combine the 5 dimensions below into **one clean, scannable prompt** (skip any dimension the user already answered) and offer sensible defaults:

1. **Positioning & Format**: Target platform/audience, genre slug (lowercase + hyphens, e.g. `retro-game`), default aspect ratio (`16:9` / `9:16` / `1:1`), and typical target duration (e.g. `60–120s`).
2. **Audio Drive & Models**: Primary drive mode (`dialogue-first` / `music-first` / `visual-first`) and any preferred LibTV model overrides from `config/models.json`.
3. **Narrative Structure & Quality Red Lines**: Standard act/beat structure, whether a hard-gate verification file (`fact-check.md`) is required, and whether external live/gameplay footage will be mixed with AI clips.
4. **Visuals, Subtitles & Ending**: Default visual direction, subtitle mode (`dialogue` / `lyrics` / `none`), whether `locations[]` anchors or `continuityFromPrevTail` tail-frame continuity are heavily used, and default `endingEffect` (`none` / `fade-out` / `iris-out`).
5. **External Series IP Pack (Optional)**: Whether to also initialize a blank `series-bible.json` in an **external business directory** (outside the skill repo) for recurring hosts/sets.

## Step 2: Scaffold, Customize & Self-Audit

1. Run `<skillDir>/scripts/init-genre.mjs <genre-slug> --name "<Display Name>" --ratio ... --duration ... --drive-mode ... --subtitles ... --ending ... [--init-series <external-dir>]`.
2. Enrich the generated `presets/<slug>.json` (visualStyle, `styleSuggestions[]`, subtitle styling, genre-specific `reviewChecklist[]`) and `workflows/<slug>.md` (act structure, pacing, quality red lines) with the exact rules agreed in Step 1.
3. **Genre Self-Audit (Mandatory before presenting to user)** — check all 4 items and fix any issue yourself first:
   1) **Zero-Pollution Check**: Confirm NO specific product name, brand name, account handle, or single-episode plot leaked into the reusable genre template.
   2) **Config Completeness**: Confirm `presets/<slug>.json` has real, genre-tailored `styleSuggestions[]` and `reviewChecklist[]` with zero leftover scaffold placeholder text.
   3) **Proportional Duration Flexibility**: Confirm `workflows/<slug>.md` defines narrative structure proportionally across multiple runtime tiers rather than hardcoding a single fixed second count.
   4) **Audio-Visual & Footage Red Lines**: Confirm explicit rules for preventing dense AI text garbling, preventing accidental lip-sync on voiceover-only packs (if applicable), and clear boundaries for mixing external live/screen footage (if applicable).
4. Present both audited files to the user for quick confirmation.

## Step 3: Launch First Project

Once the user confirms the new genre files, immediately run `<skillDir>/scripts/init-project.mjs <project-slug> --title "<Title>" --genre <genre-slug> [--series <external-dir>]` and enter Phase I of the standard `libtv-video-studio` pipeline.
