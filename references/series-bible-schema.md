# External Series IP Pack Schema (`series-bible.json`)

Keep business IP assets (character sheets, location sets, cloned voice samples, trademark SFX) **outside** the `libtv-video-studio` skill repository in your own workspace directory.

## Recommended External Directory Structure

```text
/path/to/my-ip-series/
├── series-bible.json          # Recurring cast, locations, voice refs, style & ending config
├── host-master.png            # Locked character reference image(s)
├── voice-host.wav             # Locked TTS voice-cloning reference audio
└── sfx-outro.wav              # Optional trademark ending SFX
```

Pass the series pack to `init-project.mjs` in either of two ways:
1. **Direct path**: `--series /path/to/my-ip-series` (or path to `series-bible.json`)
2. **Short name + env var**: set `LIBTV_SERIES_DIR=/path/to/all-series` and pass `--series my-ip-series`

## `series-bible.json` Fields

```json
{
  "seriesSlug": "my-series",
  "seriesName": "My Recurring Series",
  "genre": "kids-science",
  "aspectRatio": "16:9",
  "audioDriveMode": "dialogue-first",
  "visualStyle": "Unified visual direction prepended to prompts...",
  "models": {},
  "ipRituals": {
    "introRollCall": [{ "speaker": "host", "line": "Catchphrase intro..." }],
    "closingSignOff": "Catchphrase outro..."
  },
  "endingEffect": {
    "type": "fade-out",
    "durationSec": 1.2,
    "sfxPath": "./sfx-outro.wav",
    "sfxOffsetFromTailSec": 0.5
  },
  "characters": [
    {
      "id": "host",
      "name": "Host Name",
      "libtvNodeName": "char-host",
      "assetPath": "./host-master.png",
      "description": "Concise visual description...",
      "voice": {
        "model": "seed-audio-1.5",
        "modeType": "audio2audio",
        "voiceRefPath": "./voice-host.wav",
        "voiceLibtvNodeName": "voice-host",
        "expression": "自然",
        "promptPrefix": "Speak in the reference voice:"
      }
    }
  ],
  "locations": [
    {
      "id": "studio",
      "name": "Main Studio",
      "libtvNodeName": "loc-studio",
      "assetPath": "./loc-studio.png",
      "description": "Recurring set description..."
    }
  ]
}
```
