#!/usr/bin/env node
/**
 * Custom Genre Scaffolder for libtv-video-studio.
 *
 * Generates a schema-compliant `presets/<slug>.json` and `workflows/<slug>.md`
 * (in the skill directory by default, or under `--out-dir`), plus an optional
 * blank `series-bible.json` in an EXTERNAL user directory (`--init-series`).
 *
 * Usage:
 *   node init-genre.mjs <genre-slug> --name "<Display Name>"
 *     [--ratio 16:9|9:16|1:1] [--duration 90]
 *     [--drive-mode dialogue-first|music-first|visual-first]
 *     [--subtitles dialogue|lyrics|none]
 *     [--ending none|fade-out|iris-out]
 *     [--out-dir <dir>] [--init-series <external-series-dir>] [--force]
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, isAbsolute, relative, resolve } from 'node:path'
import { getCanvasDimensions, SKILL_DIR } from './lib/config-utils.mjs'

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const VALID_RATIOS = ['16:9', '9:16', '1:1']
const VALID_DRIVES = ['dialogue-first', 'music-first', 'visual-first']
const VALID_SUBS = ['dialogue', 'lyrics', 'none']
const VALID_ENDINGS = ['none', 'fade-out', 'iris-out']

function parseArgs(argv) {
  const opts = {
    slug: null,
    name: null,
    ratio: '16:9',
    duration: 90,
    driveMode: 'dialogue-first',
    subtitles: 'dialogue',
    ending: 'fade-out',
    outDir: null,
    initSeries: null,
    force: false,
    help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`)
      return argv[++i]
    }
    if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--name' || a === '-n') opts.name = next()
    else if (a === '--ratio' || a === '-r') opts.ratio = next()
    else if (a === '--duration' || a === '-d') opts.duration = Number(next())
    else if (a === '--drive-mode' || a === '-m') opts.driveMode = next()
    else if (a === '--subtitles') opts.subtitles = next()
    else if (a === '--ending') opts.ending = next()
    else if (a === '--out-dir') opts.outDir = next()
    else if (a === '--init-series') opts.initSeries = next()
    else if (a === '--force') opts.force = true
    else if (!a.startsWith('-') && !opts.slug) opts.slug = a
    else throw new Error(`Unknown argument: ${a}`)
  }
  return opts
}

function isInsideDir(childPath, parentPath) {
  const rel = relative(parentPath, childPath)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || !opts.slug || !opts.name) {
    console.log(`init-genre.mjs — Custom Genre Preset & Workflow Scaffolder (libtv-video-studio)

Usage:
  node init-genre.mjs <genre-slug> --name "<Display Name>"
    [--ratio 16:9|9:16|1:1] [--duration 90]
    [--drive-mode dialogue-first|music-first|visual-first]
    [--subtitles dialogue|lyrics|none]
    [--ending none|fade-out|iris-out]
    [--out-dir <dir>] [--init-series <external-series-dir>] [--force]
`)
    if (!opts.help) process.exit(1)
    return
  }

  if (!SLUG_RE.test(opts.slug)) {
    throw new Error(
      `Invalid genre-slug "${opts.slug}". Only lowercase letters, digits, and hyphens are allowed (cannot start with "_").`
    )
  }
  if (!VALID_RATIOS.includes(opts.ratio)) {
    throw new Error(`Invalid --ratio "${opts.ratio}". Allowed: ${VALID_RATIOS.join(', ')}`)
  }
  if (!VALID_DRIVES.includes(opts.driveMode)) {
    throw new Error(`Invalid --drive-mode "${opts.driveMode}". Allowed: ${VALID_DRIVES.join(', ')}`)
  }
  if (!VALID_SUBS.includes(opts.subtitles)) {
    throw new Error(`Invalid --subtitles "${opts.subtitles}". Allowed: ${VALID_SUBS.join(', ')}`)
  }
  if (!VALID_ENDINGS.includes(opts.ending)) {
    throw new Error(`Invalid --ending "${opts.ending}". Allowed: ${VALID_ENDINGS.join(', ')}`)
  }
  if (!Number.isFinite(opts.duration) || opts.duration <= 0) {
    throw new Error(`Invalid --duration "${opts.duration}". Must be a positive number.`)
  }

  const targetRoot = opts.outDir ? resolve(opts.outDir) : SKILL_DIR
  const presetPath = resolve(targetRoot, 'presets', `${opts.slug}.json`)
  const workflowPath = resolve(targetRoot, 'workflows', `${opts.slug}.md`)

  if (!opts.force && (existsSync(presetPath) || existsSync(workflowPath))) {
    throw new Error(`Genre "${opts.slug}" already exists under ${targetRoot}. Pass --force to overwrite.`)
  }

  mkdirSync(resolve(targetRoot, 'presets'), { recursive: true })
  mkdirSync(resolve(targetRoot, 'workflows'), { recursive: true })

  const dims = getCanvasDimensions(opts.ratio)
  const endingEffect =
    opts.ending === 'iris-out'
      ? { type: 'iris-out', durationSec: 2.4, cx: 0.5, cy: 0.45 }
      : opts.ending === 'fade-out'
        ? { type: 'fade-out', durationSec: 1.2 }
        : { type: 'none' }

  const audio =
    opts.driveMode === 'music-first'
      ? { masterMusicPath: './audio/master.mp3', masterVolume: 1.0, bpm: null }
      : { padBeforeSec: 0.15, padAfterSec: 0.25, bgmVolume: 0.16, duckBgm: true }

  const presetJson = {
    genre: opts.slug,
    displayName: opts.name,
    aspectRatio: opts.ratio,
    fps: 25,
    targetDurationSec: opts.duration,
    audioDriveMode: opts.driveMode,
    models: {
      image: 'lib-image-2.6-pro',
      video: 'magi-2',
      tts: 'seed-audio-1.5',
      music: 'mureka-v8',
    },
    visualStyle: `为「${opts.name}」定制的高一致性视觉风格，${opts.ratio} 构图清晰并预留字幕安全区，严禁画面中出现无关乱码文字或水印`,
    styleSuggestions: [
      `「${opts.name}」默认推荐画风（替换为具体光影、材质与色彩描述）`,
      '备选画风 2（例如写实电影 / 复古像素 / 2D 动画等）',
      '备选画风 3（按目标受众偏好补充）',
    ],
    audio,
    subtitles: {
      enabled: opts.subtitles !== 'none',
      mode: opts.subtitles,
      fontName: 'Sans',
      fontSize: dims.defaultFontSize,
      maxCharsPerLine: opts.ratio === '9:16' ? 12 : 16,
      marginV: dims.defaultMarginV,
    },
    endingEffect,
    reviewChecklist: [
      `开场前 5 秒是否抓住「${opts.name}」目标观众的注意力，节奏紧凑？`,
      '分镜画面描述是否具体可拍，与音频节拍/情绪曲线严格匹配？',
      '角色/场景锚点、画幅安全区、字幕模式与片尾特效是否符合本题材规范？',
    ],
  }

  const workflowMd = `# Genre Workflow: ${opts.name} (\`${opts.slug}\`)

Default configuration: \`audioDriveMode: "${opts.driveMode}"\`, \`aspectRatio: "${opts.ratio}"\`, \`targetDurationSec: ${opts.duration}\`, \`subtitles.mode: "${opts.subtitles}"\`, \`endingEffect.type: "${opts.ending}"\`.

## 1. Audience & Narrative Structure
- **Target Audience / Platform**: *(Fill in agreed audience & platform positioning)*
- **Act / Beat Structure**:
  1. **Opening Hook (0–5s)**: *(Describe the signature opening hook)*
  2. **Core Development**: *(Describe middle beats, pacing, and transitions)*
  3. **Payoff & Closing**: *(Describe closing beat, CTA, or cliffhanger)*

## 2. Visual, Continuity & Quality Red Lines
- **Visual Anchors**: Define recurring \`characters[]\` and \`locations[]\` in Phase II (or inherit from an external series pack via \`--series <external-path>\`).
- **Continuity & Footage**: *(Note whether \`continuityFromPrevTail: true\` or external live footage mixing applies)*
- **Verification & Red Lines**: *(Note whether \`fact-check.md\` is required and list content/visual red lines)*
`

  writeFileSync(presetPath, JSON.stringify(presetJson, null, 2) + '\n', 'utf8')
  writeFileSync(workflowPath, workflowMd, 'utf8')

  let seriesBiblePath = null
  if (opts.initSeries) {
    const extSeriesDir = resolve(process.cwd(), opts.initSeries)
    if (isInsideDir(extSeriesDir, SKILL_DIR)) {
      throw new Error(
        `--init-series must point to an external business directory OUTSIDE the skill folder (${SKILL_DIR}).`
      )
    }
    mkdirSync(extSeriesDir, { recursive: true })
    seriesBiblePath = resolve(extSeriesDir, 'series-bible.json')
    if (existsSync(seriesBiblePath) && !opts.force) {
      throw new Error(`series-bible.json already exists at ${seriesBiblePath}. Pass --force to overwrite.`)
    }
    const seriesSlug = basename(extSeriesDir)
    const blankSeries = {
      seriesSlug,
      seriesName: `${opts.name} 系列`,
      genre: opts.slug,
      aspectRatio: opts.ratio,
      audioDriveMode: opts.driveMode,
      visualStyle: presetJson.visualStyle,
      models: {},
      ipRituals: {
        introRollCall: [],
        closingSignOff: '',
      },
      endingEffect,
      characters: [],
      locations: [],
    }
    writeFileSync(seriesBiblePath, JSON.stringify(blankSeries, null, 2) + '\n', 'utf8')
  }

  console.log(
    JSON.stringify(
      {
        genre: opts.slug,
        displayName: opts.name,
        presetPath,
        workflowPath,
        seriesBiblePath,
      },
      null,
      2
    )
  )
}

try {
  main()
} catch (err) {
  console.error(`ERROR: ${err.message}`)
  process.exit(1)
}
