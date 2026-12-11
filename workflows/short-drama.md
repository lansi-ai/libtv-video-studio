# Genre Workflow: AI Short Drama / Comic Drama (`short-drama`)

Default configuration: `audioDriveMode: "visual-first"`, `aspectRatio: "9:16"` (vertical), `subtitles.mode: "dialogue"`, `endingEffect: "none"`.

## 1. High-Retention Vertical Drama Structure
- **0–3s Instant Conflict Hook**: Open *in media res* on peak emotion, confrontation, secret reveal, or visual shock — zero slow exposition.
- **Dense Escalation & Twists**: Deliver a micro-turn or emotional shift every `10–15s` across tight 60–120s episodes.
- **Hard Cliffhanger Ending**: Cut sharply on a shocking reveal, unanswered question, or dramatic reaction (`endingEffect: "none"` for snappy vertical feed retention).

## 2. Mandatory Dual Anchors (`characters[]` + `locations[]`)
- **Multi-Character Lock**: Define every recurring character in `characters[]` with distinct wardrobe silhouettes, age/expression cues, and separate cloned voice anchors (`Seed Audio 1.5`, auditioned before batch).
- **Multi-Location Lock**: Define every recurring room/street/office set in `locations[]` and attach `useLocations[]` on every pack so backgrounds, lighting direction, and props never drift across cuts.
- **Serialized Episodes**: For multi-episode series, store shared cast and set sheets under `series/<dramaSlug>/series-bible.json` and initialize episodes with `--series <dramaSlug>`.

## 3. Cinematic Continuity, Shot-Reverse-Shot & Hybrid Audio
- **Shot-Reverse-Shot & Eyelines**: Explicitly state camera angle, over-the-shoulder framing, and left/right eyeline direction in each `visualBeat` to maintain clear spatial geography.
- **Tail-Frame Continuity**: Set `continuityFromPrevTail: true` on consecutive packs inside the same continuous action or room beat so `libtv-runner.mjs` extracts the previous clip's last frame as the next pack's exact starting frame.
- **Hybrid Dialogue + Silent Reaction + SFX**:
  - Combine spoken dialogue shots (`audioPath` + optional `targetDurationSec` minimum hold), silent reaction/action beats (`speaker: null`, `narration: null`, explicit `targetDurationSec`), concrete `sfxCue` notes (door slam, footsteps, heartbeat), and optional `keepOriginalAudio: true` for native ambient/foley audio from the video model.
  - Keep vertical `9:16` subtitles crisp (`<= 12` chars/line, `marginV >= 150` above platform UI overlays).
