# Genre Workflow: Music Video (`music-video`)

Default configuration: `audioDriveMode: "music-first"`, `aspectRatio: "16:9"` (freely overridable to `9:16` for vertical platforms), `subtitles.mode: "lyrics"`, `endingEffect: "fade-out"`.

## 1. Song-First Lock (Before Visual Storyboarding)
1. **Acquire & Audition Master Track (`audio.masterMusicPath`) — HARD GATE**:
   - Either import the user's finished MP3/WAV track into `<projectDir>/audio/master.mp3`, OR generate a full vocal song via LibTV `Mureka V8` (`scene=Music`, `instrumental=0` with structured lyrics).
   - **Mandatory Song Approval Gate**: When generating a new song with `Mureka V8` (no pre-existing user MP3/WAV), you **MUST** deliver the generated audio for user audition and wait until the user confirms they are satisfied with the melody, tempo, and vocals **before** slicing `musicStartSec`–`musicEndSec` storyboards — preventing wasted storyboard rework if the track is regenerated.
2. **Map musical sections & emotional curve**:
   - Break the song into exact time-stamped sections: `Intro` -> `Verse 1` -> `Pre-Chorus` -> `Chorus` -> `Bridge` -> `Final Chorus` -> `Outro`.
   - Record BPM (`audio.bpm`) and exact `musicStartSec`–`musicEndSec` for every shot (if producing a chorus-only / mid-track MV, `assemble-video.mjs` automatically aligns master audio from the first shot's `musicStartSec`).

## 2. Beat-Synced Shot Design & Contrast
- **Alternate two distinct shot categories** for rich visual rhythm:
  1. **Performance / Lip-Sync Shots** (`speaker` set, `narration` = exact lyric line): attach pre-sliced `packAudioPath` (`./audio/pack-XX-music.wav`) via `supportsAudioRef: true` so the singer lip-syncs naturally to the vocal track.
  2. **Silent Atmospheric / Narrative B-Roll Shots** (`speaker: null`, `narration: null`): pure mood, choreography, environment montage, or story beats timed to instrumental drops and transitions.
- **Cut on musical phrasing**: Align pack/shot boundaries to downbeats, snare hits, or chorus drops (`2–4s` rapid cuts on high-energy chorus, `4–7s` slow cinematic holds on intro/verse/bridge).

## 3. Visual Anchors & Post-Production QA
- Lock singer/protagonist in `characters[]` and core MV stages/sets in `locations[]` during Phase II (Gate 2) for consistent lighting, wardrobe, and color palette.
- In `assemble-video.mjs`, master music passes through cleanly at `1:1` (`masterVolume: 1.0`, zero ducking). Only enable `keepOriginalAudio: true` on shots where subtle ambient SFX (rain, crowd swell) enhances the track.
- Verify beat-cut alignment, vocal lip-sync on close-ups, lyric timing accuracy (`final.srt`), and zero unintended baked-in text.
