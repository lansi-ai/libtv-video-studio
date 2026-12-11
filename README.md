# libtv-video-studio

Universal LibTV-powered video production Agent Skill (`1 Base Engine + N Genre Workflows/Presets`).

## Architecture

- **Unified Base Engine**:
  - `SKILL.md`: Concise multi-genre router & 3-Phase / 2-Gate production pipeline
  - `config/models.json`: LibTV model capability registry (`imageModels`, `videoModels`, `ttsModels`, `musicModels`) with 4-level override precedence
  - `references/storyboard-schema.md`: Genre-agnostic, model-agnostic `storyboard.json` contract (`dialogue-first`, `music-first`, `visual-first`)
  - `scripts/`: Universal project init, script review exporter, audio/timing calibration, LibTV runner, contact-sheet QA, and FFmpeg assembly *(Stage 2)*
- **Layered Genre Modules** *(Stage 3–4)*:
  - `workflows/<genre>.md`: Genre-specific storytelling, verification, and pacing rules
  - `presets/<genre>.json`: Genre-specific aspect ratio, model overrides, subtitle styling, and ending effects
