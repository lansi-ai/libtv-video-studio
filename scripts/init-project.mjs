#!/usr/bin/env node
/**
 * Universal Project Workspace Initializer for libtv-video-studio.
 *
 * Usage:
 *   node init-project.mjs <slug> --title "<Title>" [--genre <genre>]
 *     [--ratio 16:9|9:16|1:1] [--duration 90]
 *     [--drive-mode dialogue-first|music-first|visual-first]
 *     [--out <dir>] [--force]
 */

import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { getCanvasDimensions, resolvePreset, resolveSeries, SKILL_DIR } from './lib/config-utils.mjs'

const VALID_RATIOS = ['16:9', '9:16', '1:1']
const VALID_DRIVE_MODES = ['dialogue-first', 'music-first', 'visual-first']
const VALID_LANGS = ['zh', 'en', 'ja', 'ko']

function parseArgs(argv) {
  const opts = {
    slug: null,
    title: null,
    genre: 'generic',
    series: null,
    ratio: null,
    duration: null,
    driveMode: null,
    style: null,
    lang: null,
    noSubtitles: false,
    out: null,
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
    else if (a === '--title' || a === '-t') opts.title = next()
    else if (a === '--genre' || a === '-g') opts.genre = next()
    else if (a === '--series') opts.series = next()
    else if (a === '--ratio' || a === '-r') opts.ratio = next()
    else if (a === '--duration' || a === '-d') opts.duration = Number(next())
    else if (a === '--drive-mode' || a === '-m') opts.driveMode = next()
    else if (a === '--style') opts.style = next()
    else if (a === '--lang') opts.lang = next()
    else if (a === '--no-subtitles') opts.noSubtitles = true
    else if (a === '--out' || a === '-o') opts.out = next()
    else if (a === '--force') opts.force = true
    else if (!a.startsWith('-') && !opts.slug) opts.slug = a
    else throw new Error(`Unknown argument: ${a}`)
  }
  return opts
}

function buildStarterPack(driveMode, targetDurationSec) {
  if (driveMode === 'music-first') {
    const seg1 = Math.min(6, Math.max(3, Math.round(targetDurationSec * 0.2)))
    const seg2 = Math.min(16, Math.max(seg1 + 4, Math.round(targetDurationSec * 0.5)))
    return [
      {
        id: 'pack-01',
        title: 'Intro & Section 1',
        acts: ['intro', 'section-1'],
        useCharacters: [],
        useLocations: [],
        continuityFromPrevTail: false,
        keepOriginalAudio: false,
        imagePrompt: '',
        videoPrompt: '',
        clipPath: './clips/pack-01.mp4',
        packAudioPath: null,
        packDurationSec: null,
        videoDurationSec: null,
        timecodedBeats: [],
        shots: [
          {
            id: 'shot-01',
            act: 'intro',
            shotType: 'silent',
            speaker: null,
            narration: null,
            sfxCue: '',
            visualBeat: 'Opening atmospheric establishing shot synced to the intro beat.',
            musicStartSec: 0,
            musicEndSec: seg1,
          },
          {
            id: 'shot-02',
            act: 'section-1',
            shotType: 'rhythm',
            speaker: null,
            narration: 'Placeholder lyric line for section 1.',
            sfxCue: '',
            visualBeat: 'Dynamic subject reveal synced to the main melody.',
            musicStartSec: seg1,
            musicEndSec: seg2,
          },
        ],
      },
    ]
  }

  if (driveMode === 'visual-first') {
    return [
      {
        id: 'pack-01',
        title: 'Scene 1 Opening',
        acts: ['scene-1'],
        useCharacters: [],
        useLocations: [],
        continuityFromPrevTail: false,
        keepOriginalAudio: true,
        imagePrompt: '',
        videoPrompt: '',
        clipPath: './clips/pack-01.mp4',
        packAudioPath: null,
        packDurationSec: null,
        videoDurationSec: null,
        timecodedBeats: [],
        shots: [
          {
            id: 'shot-01',
            act: 'scene-1',
            shotType: 'silent',
            speaker: null,
            narration: null,
            sfxCue: 'ambient room tone',
            visualBeat: 'Establishing visual beat introducing the setting and tension.',
            targetDurationSec: 4.0,
          },
          {
            id: 'shot-02',
            act: 'scene-1',
            shotType: 'dialogue',
            speaker: 'lead',
            narration: 'Placeholder dialogue line for scene 1.',
            sfxCue: '',
            visualBeat: 'Medium close-up of the lead character delivering the opening line.',
            audioPath: './vo/shot-02.wav',
            targetDurationSec: 4.0,
          },
        ],
      },
    ]
  }

  // dialogue-first default
  return [
    {
      id: 'pack-01',
      title: 'Opening Hook',
      acts: ['hook'],
      useCharacters: [],
      useLocations: [],
      continuityFromPrevTail: false,
      keepOriginalAudio: false,
      imagePrompt: '',
      videoPrompt: '',
      clipPath: './clips/pack-01.mp4',
      packAudioPath: null,
      packDurationSec: null,
      videoDurationSec: null,
      timecodedBeats: [],
      shots: [
        {
          id: 'shot-01',
          act: 'hook',
          shotType: 'rhythm',
          speaker: 'narrator',
          narration: 'Placeholder opening hook narration.',
          subtitleLines: ['Placeholder opening hook narration.'],
          emotionCue: 'engaging',
          visualBeat: 'Attention-grabbing opening visual beat.',
          audioPath: './vo/shot-01.wav',
        },
      ],
    },
  ]
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || !opts.slug || !opts.title) {
    console.log(`init-project.mjs — Universal Project Workspace Initializer (libtv-video-studio)

Usage:
  node init-project.mjs <slug> --title "<Title>" [--genre <genre>]
    [--series <external-path-or-name>] [--ratio 16:9|9:16|1:1] [--duration 90]
    [--drive-mode dialogue-first|music-first|visual-first]
    [--style "<visualStyle>"] [--lang zh|en|ja|ko] [--no-subtitles]
    [--out <dir>] [--force]

Note:
  --series accepts an external directory/file path containing series-bible.json,
  or a short name resolved under the LIBTV_SERIES_DIR environment variable.
`)
    if (!opts.help) process.exit(1)
    return
  }

  const preset = resolvePreset(SKILL_DIR, opts.genre)
  const seriesObj = opts.series ? resolveSeries(opts.series) : null
  const seriesBible = seriesObj?.bible || null
  const aspectRatio = opts.ratio || seriesBible?.aspectRatio || preset?.aspectRatio || '16:9'
  const audioDriveMode = opts.driveMode || seriesBible?.audioDriveMode || preset?.audioDriveMode || 'dialogue-first'
  const targetDurationSec = Number.isFinite(opts.duration) && opts.duration > 0
    ? opts.duration
    : (seriesBible?.targetDurationSec || preset?.targetDurationSec || 90)

  const language = opts.lang || seriesBible?.language || preset?.language || 'zh'

  if (!VALID_RATIOS.includes(aspectRatio)) {
    throw new Error(`Invalid --ratio "${aspectRatio}". Allowed: ${VALID_RATIOS.join(', ')}`)
  }
  if (!VALID_DRIVE_MODES.includes(audioDriveMode)) {
    throw new Error(`Invalid --drive-mode "${audioDriveMode}". Allowed: ${VALID_DRIVE_MODES.join(', ')}`)
  }
  if (!VALID_LANGS.includes(language)) {
    throw new Error(`Invalid --lang "${language}". Allowed: ${VALID_LANGS.join(', ')}`)
  }

  const projectDir = opts.out ? resolve(opts.out) : resolve(process.cwd(), opts.slug)
  const sbPath = resolve(projectDir, 'storyboard.json')
  if (existsSync(sbPath) && !opts.force) {
    throw new Error(`Project already initialized at ${projectDir}. Pass --force to overwrite.`)
  }

  const subdirs = ['characters', 'locations', 'keyframes', 'vo', 'audio', 'clips', 'qa-sheets']
  mkdirSync(projectDir, { recursive: true })
  for (const sub of subdirs) {
    mkdirSync(resolve(projectDir, sub), { recursive: true })
  }

  const dims = getCanvasDimensions(aspectRatio)
  const defaultSubMode = audioDriveMode === 'music-first' ? 'lyrics' : 'dialogue'
  const defaultMaxChars =
    language === 'en'
      ? (aspectRatio === '9:16' ? 28 : 38)
      : (preset?.subtitles?.maxCharsPerLine || (aspectRatio === '9:16' ? 12 : 16))
  const subtitles = opts.noSubtitles
    ? {
        enabled: false,
        mode: 'none',
        fontName: preset?.subtitles?.fontName || 'Sans',
        fontSize: preset?.subtitles?.fontSize || dims.defaultFontSize,
        maxCharsPerLine: defaultMaxChars,
        marginV: preset?.subtitles?.marginV || dims.defaultMarginV,
      }
    : {
        enabled: preset?.subtitles?.enabled ?? true,
        mode: preset?.subtitles?.mode || defaultSubMode,
        fontName: preset?.subtitles?.fontName || 'Sans',
        fontSize: preset?.subtitles?.fontSize || dims.defaultFontSize,
        maxCharsPerLine: defaultMaxChars,
        marginV: preset?.subtitles?.marginV || dims.defaultMarginV,
      }

  const copySeriesAsset = (relAssetPath, targetSubdir) => {
    if (!seriesObj || !relAssetPath) return relAssetPath || null
    const srcAbs = resolve(seriesObj.dir, relAssetPath)
    if (!existsSync(srcAbs)) {
      throw new Error(`Series asset not found for "${opts.series}": ${srcAbs}`)
    }
    const fileName = basename(srcAbs)
    const dstAbs = resolve(projectDir, targetSubdir, fileName)
    copyFileSync(srcAbs, dstAbs)
    return `./${targetSubdir}/${fileName}`
  }

  const characters = (seriesBible?.characters || []).map(ch => {
    const cloned = { ...ch }
    if (cloned.assetPath) cloned.assetPath = copySeriesAsset(cloned.assetPath, 'characters')
    if (cloned.voice) {
      cloned.voice = { ...cloned.voice }
      if (cloned.voice.voiceRefPath) {
        cloned.voice.voiceRefPath = copySeriesAsset(cloned.voice.voiceRefPath, 'vo')
      }
    }
    return cloned
  })

  const locations = (seriesBible?.locations || []).map(loc => {
    const cloned = { ...loc }
    if (cloned.assetPath) cloned.assetPath = copySeriesAsset(cloned.assetPath, 'locations')
    return cloned
  })

  const endingEffect = seriesBible?.endingEffect
    ? { ...seriesBible.endingEffect }
    : preset?.endingEffect
      ? { ...preset.endingEffect }
      : { type: 'none' }

  if (seriesObj && endingEffect.sfxPath) {
    endingEffect.sfxPath = copySeriesAsset(endingEffect.sfxPath, 'audio')
  }

  const audio = audioDriveMode === 'music-first'
    ? {
        masterMusicPath: './audio/master.mp3',
        masterVolume: 1.0,
        bpm: null,
      }
    : {
        padBeforeSec: preset?.audio?.padBeforeSec ?? 0.15,
        padAfterSec: preset?.audio?.padAfterSec ?? 0.25,
        bgmPath: null,
        bgmVolume: preset?.audio?.bgmVolume ?? 0.16,
        duckBgm: preset?.audio?.duckBgm ?? true,
        voices: {},
      }

  const starterPacks = buildStarterPack(audioDriveMode, targetDurationSec)
  if (characters.length > 0 && starterPacks[0]) {
    starterPacks[0].useCharacters = characters.map(c => c.id)
    if (starterPacks[0].shots?.[0] && starterPacks[0].shots[0].speaker !== null) {
      starterPacks[0].shots[0].speaker = characters[0].id
    }
  }
  if (locations.length > 0 && starterPacks[0]) {
    starterPacks[0].useLocations = [locations[0].id]
  }

  const storyboard = {
    projectSlug: opts.slug,
    title: opts.title,
    genre: opts.genre,
    language,
    ...(opts.series ? { series: opts.series } : {}),
    aspectRatio,
    fps: preset?.fps || 25,
    targetDurationSec,
    audioDriveMode,
    models: { ...(preset?.models || {}), ...(seriesBible?.models || {}) },
    visualStyle:
      opts.style ||
      seriesBible?.visualStyle ||
      preset?.visualStyle ||
      'Cinematic high-consistency visual style, clean framing with subtitle safe zone, strictly zero unintended on-screen text or watermarks.',
    ...(seriesBible?.ipRituals ? { ipRituals: seriesBible.ipRituals } : {}),
    characters,
    locations,
    audio,
    subtitles,
    endingEffect,
    packs: starterPacks,
  }

  const briefMd = `# Creative Brief: ${opts.title}

- **Project Slug**: \`${opts.slug}\`
- **Genre**: \`${opts.genre}\`${preset ? ' (loaded preset)' : ' (generic defaults)'}${opts.series ? `\n- **Series IP**: \`${opts.series}\` (${seriesBible?.seriesName || opts.series})` : ''}
- **Aspect Ratio**: \`${aspectRatio}\` (${dims.width}x${dims.height})
- **Target Duration**: ${targetDurationSec}s
- **Audio Drive Mode**: \`${audioDriveMode}\`
- **Ending Effect**: \`${endingEffect.type}\`

## Creative Direction
- Visual style: ${storyboard.visualStyle}
- Notes: Fill in target audience, key visual hooks, and pacing notes before authoring \`storyboard.json\`.
`

  writeFileSync(resolve(projectDir, 'brief.md'), briefMd, 'utf8')
  writeFileSync(sbPath, JSON.stringify(storyboard, null, 2) + '\n', 'utf8')

  console.log(
    JSON.stringify(
      {
        created: projectDir,
        presetLoaded: Boolean(preset),
        seriesLoaded: opts.series || null,
        genre: opts.genre,
        aspectRatio,
        audioDriveMode,
        targetDurationSec,
        charactersInherited: characters.map(c => c.id),
        locationsInherited: locations.map(l => l.id),
        endingEffect: endingEffect.type,
        directories: subdirs,
        files: ['brief.md', 'storyboard.json'],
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
