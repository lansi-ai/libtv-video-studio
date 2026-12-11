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

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getCanvasDimensions, resolvePreset, SKILL_DIR } from './lib/config-utils.mjs'

const VALID_RATIOS = ['16:9', '9:16', '1:1']
const VALID_DRIVE_MODES = ['dialogue-first', 'music-first', 'visual-first']

function parseArgs(argv) {
  const opts = {
    slug: null,
    title: null,
    genre: 'generic',
    ratio: null,
    duration: null,
    driveMode: null,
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
    else if (a === '--ratio' || a === '-r') opts.ratio = next()
    else if (a === '--duration' || a === '-d') opts.duration = Number(next())
    else if (a === '--drive-mode' || a === '-m') opts.driveMode = next()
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
    [--ratio 16:9|9:16|1:1] [--duration 90]
    [--drive-mode dialogue-first|music-first|visual-first]
    [--out <dir>] [--force]
`)
    if (!opts.help) process.exit(1)
    return
  }

  const preset = resolvePreset(SKILL_DIR, opts.genre)
  const aspectRatio = opts.ratio || preset?.aspectRatio || '16:9'
  const audioDriveMode = opts.driveMode || preset?.audioDriveMode || 'dialogue-first'
  const targetDurationSec = Number.isFinite(opts.duration) && opts.duration > 0
    ? opts.duration
    : (preset?.targetDurationSec || 90)

  if (!VALID_RATIOS.includes(aspectRatio)) {
    throw new Error(`Invalid --ratio "${aspectRatio}". Allowed: ${VALID_RATIOS.join(', ')}`)
  }
  if (!VALID_DRIVE_MODES.includes(audioDriveMode)) {
    throw new Error(`Invalid --drive-mode "${audioDriveMode}". Allowed: ${VALID_DRIVE_MODES.join(', ')}`)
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
  const subtitles = {
    enabled: preset?.subtitles?.enabled ?? true,
    mode: preset?.subtitles?.mode || defaultSubMode,
    fontName: preset?.subtitles?.fontName || 'Sans',
    fontSize: preset?.subtitles?.fontSize || dims.defaultFontSize,
    maxCharsPerLine: preset?.subtitles?.maxCharsPerLine || (aspectRatio === '9:16' ? 12 : 16),
    marginV: preset?.subtitles?.marginV || dims.defaultMarginV,
  }

  const endingEffect = preset?.endingEffect
    ? { ...preset.endingEffect }
    : { type: 'none' }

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

  const storyboard = {
    projectSlug: opts.slug,
    title: opts.title,
    genre: opts.genre,
    aspectRatio,
    fps: preset?.fps || 25,
    targetDurationSec,
    audioDriveMode,
    models: preset?.models ? { ...preset.models } : {},
    visualStyle:
      preset?.visualStyle ||
      'Cinematic high-consistency visual style, clean framing with subtitle safe zone, strictly zero unintended on-screen text or watermarks.',
    characters: [],
    locations: [],
    audio,
    subtitles,
    endingEffect,
    packs: buildStarterPack(audioDriveMode, targetDurationSec),
  }

  const briefMd = `# Creative Brief: ${opts.title}

- **Project Slug**: \`${opts.slug}\`
- **Genre**: \`${opts.genre}\`${preset ? ' (loaded preset)' : ' (generic defaults)'}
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
        genre: opts.genre,
        aspectRatio,
        audioDriveMode,
        targetDurationSec,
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
