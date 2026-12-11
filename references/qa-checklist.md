# Universal Final MP4 Delivery QA Checklist (`libtv-video-studio`)

## Part 1: Mandatory Checks (All Genres)

1. **Aspect Ratio & Technical Playback**:
   - Exact output canvas matches `storyboard.aspectRatio` (`1920x1080` for `16:9`, `1080x1920` for `9:16`, `1080x1080` for `1:1`), H.264 `yuv420p`, AAC `48kHz` stereo, `+faststart` enabled.
2. **Visual Continuity & Cleanliness (`inspect-clips.py` Contact Sheets)**:
   - Recurring `characters[]` and `locations[]` stay consistent across packs.
   - Zero unintended garbled AI text, watermarks, deformed hands/objects, black-frame flashes, or jarring lighting jumps.
3. **Audio Quality, TTS Hygiene & Mix Safety**:
   - **Full Voiceover Audition**: Listen completely to every generated voiceover clip (`read_file`) to catch leaked prompt instructions, English acronym/brand mispronunciations, and Chinese polyphone (多音字) errors.
   - **Seed Audio 1.5 Hygiene**: Never embed metadata instructions (e.g., `语种：中文、风格：自然`) inside the spoken prompt text — pass them strictly via `-s` params. Use spoken-friendly spacing for English acronyms/hyphens in TTS text (e.g., `M V`, `libtv video studio`) while keeping `subtitleLines` exact (`MV`, `libtv-video-studio`).
   - Clean voice timbre (zero gender/age drift), zero clipping/distortion (`alimiter`), zero cut-off sentence endings.
4. **Subtitle & Safe-Zone Verification** (when `subtitles.enabled === true`):
   - Inspect extracted QA frames via `read_file`: crisp high-contrast subtitles inside the bottom safe zone, zero overlap with main faces, `final.srt` exported alongside `final.mp4`.
5. **Ending Effect Verification**:
   - Matches `storyboard.endingEffect` cleanly (`none`, smooth `fade-out`, or centered `iris-out` with synced SFX).

## Part 2: Genre-Specific Add-Ons

- **`kids-science`（儿童科普）**:
  - Every spoken claim is `VERIFIED` in `fact-check.md` with zero misleading analogies.
  - Opening 8s has a visual comedy hook (no classroom lecturing); middle includes >= 1 screen-participation prompt and playful onomatopoeia.
  - Warm, eye-friendly brightness; zero scary imagery or strobe flashes.
- **`music-video`（音乐 MV）**:
  - Master music track plays cleanly at `1:1` speed without unwanted ducking; visual cuts land cleanly on musical phrase/chorus boundaries (`musicStartSec`–`musicEndSec`).
  - Singing close-ups lip-sync naturally to vocals while silent atmospheric/B-roll shots breathe cleanly.
- **`short-drama`（AI 短剧 / 漫剧）**:
  - First 3s delivers an immediate conflict/emotional hook; closing frame lands on a strong cliffhanger beat.
  - Shot-reverse-shot framing, `locations[]` consistency, and `continuityFromPrevTail` transitions preserve clear spatial continuity across cuts.
