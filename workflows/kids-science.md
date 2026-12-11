# Genre Workflow: Kids Science Edutainment (`kids-science`)

Target audience: **Ages 3–6 early science enlightenment** (`70–180s`, default `90s`, `16:9`, `dialogue-first`).

## 1. Mandatory Pre-Scripting Fact-Check (HARD GATE)
- Research the topic against authoritative science outreach sources and write `<projectDir>/fact-check.md` following `references/fact-check-rubric.md`.
- Every claim must be `VERIFIED` and every child-friendly analogy must pass the Analogy Safety Audit before Gate 1.

## 2. Edutainment Story-Quest Structure (NEVER Classroom Lecturing!)
- **Act 1 · Comedy Mishap Hook (`0–8s`)**: Act out a funny, silly naive guess on screen (make kids laugh first — never shut down the joke in 1 second to start lecturing).
- **Act 2 · Optional IP Roll Call (`3s`)**: If `--series <name>` was provided, insert the series' `ipRituals.introRollCall` right after the hook.
- **Act 3 · Personified Sprite Adventure + 1 Screen-Participation Game (`35–120s`)**:
  - Turn invisible science concepts into **cute living cartoon sprites** acting out a concrete visual adventure (never abstract diagrams or textbook jargon).
  - Cap the guide/explainer character to **<= 2 short lines in a row**; keep playful Q&A banter lively with rich onomatopoeia (`咕噜咕噜、咚、噗噗、阿嚏、咻——`).
  - Include **at least 1 screen-participation game** (`小朋友快帮我数 3、2、1！` / `对着屏幕吹一口气！呼——！`).
- **Act 4 · Clapping Action Rhyme (`12–18s`)**: Rhythmic, easy-to-imitate rhyme summarizing the takeaway.
- **Act 5 · Interactive Closing & Series Sign-Off (`8–12s`)**: End with an engaging curiosity question or the series' `ipRituals.closingSignOff` and `endingEffect`.

## 3. Tiered Shot Pacing & Language Safety
- **Tiered shot length** (no rigid 2–3s hard cut):
  - Comedy gag / rhyme / reaction (`rhythm`): `2.0–3.5s`
  - Character Q&A (`dialogue`): `3.0–5.0s`
  - Core cause-and-effect transformation (`mechanism`): `5.0–8.0s`
  - Screen-game pause & closing (`interactive`): `4.0–6.0s`
- **Language & Visual Safety**: `2.8–3.2` Chinese chars/sec, `<= 14` chars per subtitle line, warm low-saturation eye-friendly palette, clean bottom 15% safe zone, zero jump scares or strobe flashes, zero baked-in AI text.

## 4. Series Continuity vs New Characters
- **With `--series <name>`**: Automatically inherits recurring `characters[]`, locked voice references, `visualStyle`, `ipRituals`, and `endingEffect` from `series/<name>/series-bible.json` (skip character re-generation in Phase II; upload anchors directly via `libtv-runner.mjs upload-anchors`).
- **Without `--series`**: Design and lock fresh episode characters in Phase II and present them at Human Gate 2 before video generation.
