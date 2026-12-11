# Universal `storyboard.json` Schema (`libtv-video-studio`)

`storyboard.json` is the single source of truth shared by all genres (`dialogue-first`, `music-first`, `visual-first` / `story-continuity`) and all LibTV video models (continuous multi-shot packs and discrete single-shot clips).

## 1. Supported Content Modes (`audioDriveMode`)

| Mode | Typical Genres | Timing Source | Audio Mix Strategy |
|---|---|---|---|
| `dialogue-first` | Explainers, kids science, talking-head, narration | Per-shot TTS (`vo/shot-XX.wav`) + `padBeforeSec`/`padAfterSec` | Studio VO primary + looping `bgmPath` with automatic vocal ducking |
| `music-first` | Music Videos (MV), lyric films, brand montage | Full master track (`audio.masterMusicPath`) sliced by `musicStartSec`–`musicEndSec` | Master music passthrough (`1:1`), optional `keepOriginalAudio` SFX blend |
| `visual-first` | Short dramas, anime/comic dramas (`9:16`), silent cinema | Explicit `targetDurationSec` (or mixed dialogue + silent/action beats) | Per-shot dialogue + `sfxCue` / optional native video audio (`keepOriginalAudio`) + subtle BGM |

---

## 2. Top-Level Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `projectSlug` | `string` | Yes | URL-safe project folder identifier (e.g., `summer-rain-mv`). |
| `title` | `string` | Yes | Human-readable project title. |
| `genre` | `string` | Yes | Matches `workflows/<genre>.md` and `presets/<genre>.json` (e.g., `kids-science`, `music-video`, `short-drama`). |
| `language` | `"zh" \| "en" \| "ja" \| "ko"` | No | Primary narration/lyric language (default `"zh"`). Used for `Seed Audio 1.5` TTS language selection and default subtitle line-wrap width (`en` defaults to wider char limits). |
| `aspectRatio` | `"16:9" \| "9:16" \| "1:1"` | Yes | Output canvas aspect ratio; must be supported by the resolved image & video models in `config/models.json`. |
| `fps` | `number` | No | Output frame rate (default `25`). |
| `targetDurationSec` | `number` | Yes | Target total runtime in seconds. |
| `audioDriveMode` | `"dialogue-first" \| "music-first" \| "visual-first"` | Yes | Controls how pack/shot durations and final audio mixing are calculated. |
| `models` | `object` | No | Per-project model overrides (`{ image?, video?, tts?, music? }`) referencing keys in `config/models.json`. |
| `visualStyle` | `string` | Yes | Unified art direction, lighting, lens, and anti-text rules prepended to image/video prompts. |
| `characters` | `Character[]` | No | Optional recurring character anchors (`id`, `name`, `libtvNodeName`, `assetPath?`, `description`, `voice?`). Omit for scenery/abstract projects. |
| `locations` | `Location[]` | No | Optional scene/set anchors (`id`, `name`, `libtvNodeName`, `assetPath?`, `description`) for multi-shot environment continuity. |
| `audio` | `AudioConfig` | Yes | Master audio configuration (see Section 3). |
| `subtitles` | `SubtitleConfig` | Yes | `{ enabled: boolean, mode: "dialogue" \| "lyrics" \| "none", fontName?, fontSize?, maxCharsPerLine?, marginV? }`. |
| `endingEffect` | `EndingEffect` | No | `{ type: "none" \| "fade-out" \| "iris-out", durationSec?, cx?, cy?, sfxPath?, sfxOffsetFromTailSec? }`. Defaults to `{ "type": "none" }`. `sfxOffsetFromTailSec` (seconds) controls when the ending SFX triggers relative to the start of the ending tail. |
| `packs` | `Pack[]` | Yes | Ordered list of video generation units (multi-shot packs for continuous models, or 1-shot packs for discrete models). |

---

## 3. `audio` Configuration

Supports both **VO + BGM ducking** (`dialogue-first` / `visual-first`) and **Master Music passthrough** (`music-first`):

- `dialogue-first` / `visual-first` fields:
  - `padBeforeSec` (default `0.15`), `padAfterSec` (default `0.25`)
  - `bgmPath` (optional local path), `bgmVolume` (default `0.16`), `duckBgm` (default `true`)
  - `voices`: map of `speakerId -> { refAudioPath?, libtvNodeName?, expression?, promptPrefix? }`
- `music-first` fields:
  - `masterMusicPath`: path to the full master audio track (e.g., `./audio/master.mp3`)
  - `masterVolume`: default `1.0`
  - `bpm`: optional tempo metadata for beat-grid alignment

---

## 4. `packs[]` & `shots[]` Specification

### `Pack` (Video Generation Unit)
- When the resolved video model has `supportsMultiShotPack: true` (`durationMode: "continuous"`), group `2–6` consecutive same-scene shots into a `10–30s` pack.
- When `supportsMultiShotPack: false` (`durationMode: "discrete"`, e.g., `[5, 10]`), each pack holds **1 shot** (`shots.length === 1`) and `videoDurationSec` snaps to the smallest `supportedDurations` value `>= packDurationSec`.

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Unique pack ID (`pack-01`, `pack-02`, ...). |
| `source` | `"ai" \| "local"` | Optional (default `"ai"`). Use `"local"` for screen recordings, Playwright/HTML-rendered UI typing/progress animations, or user-supplied footage; `libtv-runner.mjs` skips AI generation for `"local"` packs and never overwrites `clipPath`. |
| `transitionToNext` | `object` | Optional `{ "type": "none" \| "fadewhite" \| "zoomin" \| "smoothleft" \| "dissolve" \| "wipeleft", "durationSec": 0.4 }` controlling the `xfade` transition into the next pack (zero audio/subtitle drift). |
| `title` | `string` | Short section/beat label. |
| `acts` | `string[]` | Optional narrative/musical tags (e.g., `["verse-1"]`, `["hook"]`, `["scene-2"]`). |
| `useCharacters` | `string[]` | Character IDs from `characters[]` to attach as `--left` image references. |
| `useLocations` | `string[]` | Location IDs from `locations[]` to attach as `--left` image references. |
| `continuityFromPrevTail` | `boolean` | If `true`, extract the previous pack's final frame as this pack's opening keyframe instead of generating a new image. |
| `imagePrompt` | `string` | Opening keyframe prompt (ignored if `continuityFromPrevTail: true`). |
| `videoPrompt` | `string` | Final assembled video prompt (may embed calibrated `timecodedBeats`). |
| `clipPath` | `string` | Local path to downloaded video clip (`./clips/pack-01.mp4`). |
| `packAudioPath` | `string \| null` | Pre-mixed pack audio slice (`./vo/pack-01-vo.wav` or `./audio/pack-01-music.wav`) uploaded as `--left` when `supportsAudioRef: true`. |
| `packDurationSec` | `number \| null` | Exact sum of inner shot slots (computed by timing script). |
| `videoDurationSec` | `number \| null` | Exact duration parameter sent to the LibTV video model (clamped to `minSec..maxSec` or snapped to `supportedDurations`). |
| `keepOriginalAudio` | `boolean` | Optional (`false` by default). If `true`, retains/blends the video model's native audio track (useful for SFX/ambient-capable models). |
| `timecodedBeats` | `string[]` | Auto-generated `0.0-4.2s ...` beat strings for multi-shot prompting. |
| `shots` | `Shot[]` | Ordered inner shots (`1` shot for discrete models; `1..N` for multi-shot packs). |

### `Shot` (Inner Beat)

| Field | Type | Required | Description |
|---|---|---|---|
| `id` | `string` | Yes | Unique shot ID (`shot-01`, ...). |
| `act` | `string` | No | Structural label (`hook`, `chorus`, `conflict`, etc.). |
| `shotType` | `string` | No | Pacing hint (`rhythm`, `dialogue`, `mechanism`, `montage`, `action`, `silent`). |
| `speaker` | `string \| null` | No | Character ID from `characters[]`; omit or `null` for silent/ambient/MV shots. |
| `narration` | `string \| null` | No | Spoken dialogue or lyric line; omit or `null` for silent shots. |
| `subtitleLines` | `string[]` | No | Explicit line-wrapped subtitle chunks (falls back to auto-splitting `narration`). |
| `emotionCue` | `string` | No | Vocal delivery or acting direction. |
| `sfxCue` | `string` | No | Environmental/foley SFX hint (e.g., `"rain thunder"`, `"door slam"`). |
| `useLocations` | `string[]` | No | Optional shot-level location override/note. |
| `visualBeat` | `string` | Yes | Concrete camera framing, subject action, and motion description. |
| `continuityFromPrevTail` | `boolean` | No | Shot-level tail-frame continuity flag (used when 1 shot = 1 pack). |
| `keepOriginalAudio` | `boolean` | No | Keep/blend native audio from the generated video clip for this shot. |
| `audioPath` | `string \| null` | No | Per-shot VO file (`./vo/shot-01.wav`) in `dialogue-first` / dialogue `visual-first` shots. |
| `targetDurationSec` | `number \| null` | No | Explicit duration for silent/visual-first shots. In `visual-first` hybrid shots: if both `audioPath` and `targetDurationSec` are provided, slot duration is `max(targetDurationSec, padBeforeSec + audioDurationSec + padAfterSec)`; if no `audioPath`, slot duration equals `targetDurationSec`. |
| `musicStartSec` / `musicEndSec` | `number \| null` | No | Exact timestamps in `audio.masterMusicPath` for `music-first` shots. |
| `audioDurationSec` / `slotDurationSec` | `number \| null` | Auto | Measured spoken duration and padded slot duration. |
| `inPackStartSec` / `inPackEndSec` | `number \| null` | Auto | Calibrated relative offsets inside the parent pack. |
| `vStartSec` / `vEndSec` | `number \| null` | Auto/Opt | Optional detected visual scene-cut bounds for frame-exact post-alignment. |

---

## 5. Complete Minimal Examples

### Example A: `dialogue-first` (16:9 Explainer with Multi-Shot Pack)

```json
{
  "projectSlug": "how-rainbows-form",
  "title": "Why Do Rainbows Appear After Rain?",
  "genre": "kids-science",
  "aspectRatio": "16:9",
  "fps": 25,
  "targetDurationSec": 90,
  "audioDriveMode": "dialogue-first",
  "models": {
    "video": "magi-2"
  },
  "visualStyle": "Warm Pixar-like 3D storybook animation, soft sunlight, clean bottom 15% safe zone, strictly zero on-screen text or watermarks.",
  "characters": [
    {
      "id": "host",
      "name": "Mina",
      "libtvNodeName": "char-mina",
      "description": "Curious 6-year-old girl in a yellow raincoat"
    }
  ],
  "locations": [
    {
      "id": "meadow",
      "name": "Sunlit Rain Meadow",
      "libtvNodeName": "loc-meadow",
      "description": "Green flower meadow glistening after a summer shower"
    }
  ],
  "audio": {
    "padBeforeSec": 0.15,
    "padAfterSec": 0.25,
    "bgmPath": "./audio/bgm.mp3",
    "bgmVolume": 0.16,
    "duckBgm": true
  },
  "subtitles": {
    "enabled": true,
    "mode": "dialogue",
    "fontName": "YouYuan",
    "fontSize": 62,
    "maxCharsPerLine": 14,
    "marginV": 58
  },
  "endingEffect": {
    "type": "fade-out",
    "durationSec": 1.2
  },
  "packs": [
    {
      "id": "pack-01",
      "title": "Opening Hook",
      "useCharacters": ["host"],
      "useLocations": ["meadow"],
      "continuityFromPrevTail": false,
      "clipPath": "./clips/pack-01.mp4",
      "packAudioPath": "./vo/pack-01-vo.wav",
      "packDurationSec": 8.4,
      "videoDurationSec": 9,
      "shots": [
        {
          "id": "shot-01",
          "act": "hook",
          "shotType": "rhythm",
          "speaker": "host",
          "narration": "Look up! Who painted a giant bridge of colors in the sky?",
          "visualBeat": "Close-up of Mina lowering her umbrella and pointing excitedly at a bright rainbow.",
          "audioPath": "./vo/shot-01.wav"
        },
        {
          "id": "shot-02",
          "act": "reveal",
          "shotType": "mechanism",
          "speaker": "host",
          "narration": "Every tiny raindrop acts like a crystal prism!",
          "visualBeat": "Macro shot of a floating water droplet splitting a white sunbeam into seven glowing colors.",
          "audioPath": "./vo/shot-02.wav"
        }
      ]
    }
  ]
}
```

### Example B: `music-first` (9:16 Music Video with Silent B-Roll & Discrete/Continuous Packs)

```json
{
  "projectSlug": "neon-midnight-mv",
  "title": "Neon Midnight (Official MV)",
  "genre": "music-video",
  "aspectRatio": "9:16",
  "fps": 25,
  "targetDurationSec": 60,
  "audioDriveMode": "music-first",
  "models": {
    "video": "magi-2",
    "music": "mureka-v8"
  },
  "visualStyle": "Cinematic cyberpunk 9:16 vertical film, wet asphalt neon reflections, anamorphic bokeh, strictly zero on-screen text.",
  "characters": [
    {
      "id": "singer",
      "name": "Rin",
      "libtvNodeName": "char-rin",
      "description": "Young vocalist in a silver bomber jacket holding a vintage microphone"
    }
  ],
  "locations": [
    {
      "id": "rooftop",
      "name": "Rainy Neon Rooftop",
      "libtvNodeName": "loc-rooftop",
      "description": "High-rise rooftop overlooking glowing cyan and magenta skyline at night"
    }
  ],
  "audio": {
    "masterMusicPath": "./audio/master-song.mp3",
    "masterVolume": 1.0,
    "bpm": 118
  },
  "subtitles": {
    "enabled": true,
    "mode": "lyrics",
    "fontName": "Microsoft YaHei",
    "fontSize": 54,
    "maxCharsPerLine": 16,
    "marginV": 140
  },
  "endingEffect": {
    "type": "none"
  },
  "packs": [
    {
      "id": "pack-01",
      "title": "Intro & Verse 1",
      "acts": ["intro", "verse-1"],
      "useCharacters": ["singer"],
      "useLocations": ["rooftop"],
      "continuityFromPrevTail": false,
      "keepOriginalAudio": false,
      "clipPath": "./clips/pack-01.mp4",
      "packAudioPath": "./audio/pack-01-music.wav",
      "packDurationSec": 16.0,
      "videoDurationSec": 16,
      "shots": [
        {
          "id": "shot-01",
          "act": "intro",
          "shotType": "silent",
          "speaker": null,
          "narration": null,
          "sfxCue": "soft night rain on neon glass",
          "visualBeat": "Wide vertical drone push-in over wet neon rooftop as rain ripples in puddles.",
          "musicStartSec": 0.0,
          "musicEndSec": 6.0
        },
        {
          "id": "shot-02",
          "act": "verse-1",
          "shotType": "dialogue",
          "speaker": "singer",
          "narration": "City lights are fading in the midnight rain",
          "visualBeat": "Medium close-up of Rin singing softly into the microphone under cyan backlight.",
          "musicStartSec": 6.0,
          "musicEndSec": 16.0
        }
      ]
    }
  ]
}
```
