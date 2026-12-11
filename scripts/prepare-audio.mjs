#!/usr/bin/env node
/**
 * Universal Audio Preparation, Timing Calibrator & Pack Audio Pre-Mixer.
 *
 * Supports all 3 audioDriveMode modes (dialogue-first, music-first, visual-first)
 * and enforces video model duration capabilities from config/models.json
 * (continuous minSec..maxSec vs discrete supportedDurations + supportsMultiShotPack).
 *
 * Usage:
 *   node prepare-audio.mjs --storyboard <storyboard.json> [--video-model <key>]
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  loadJson,
  probeDurationSec,
  resolveFfmpeg,
  resolveModels,
  SKILL_DIR,
} from './lib/config-utils.mjs'

function parseArgs(argv) {
  const opts = { storyboard: null, videoModel: null, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`)
      return argv[++i]
    }
    if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--storyboard' || a === '-s') opts.storyboard = next()
    else if (a === '--video-model') opts.videoModel = next()
    else throw new Error(`Unknown argument: ${a}`)
  }
  return opts
}

function resolveVideoDuration(packId, packDurSec, shotsCount, videoModel) {
  const caps = videoModel.capabilities || {}
  if (caps.supportsMultiShotPack === false && shotsCount > 1) {
    throw new Error(
      `Pack "${packId}" contains ${shotsCount} shots, but video model "${videoModel.key}" (${videoModel.libtvModel}) has supportsMultiShotPack=false. Split into 1-shot packs.`
    )
  }

  if (caps.durationMode === 'discrete') {
    const supported = [...(caps.supportedDurations || [])].sort((a, b) => a - b)
    if (supported.length === 0) {
      throw new Error(`Discrete video model "${videoModel.key}" is missing capabilities.supportedDurations.`)
    }
    const snapped = supported.find(d => d >= packDurSec)
    if (snapped == null) {
      const maxD = supported[supported.length - 1]
      throw new Error(
        `Pack "${packId}" duration (${packDurSec}s) exceeds maximum discrete duration (${maxD}s) of "${videoModel.key}". Trim or split into smaller packs.`
      )
    }
    return snapped
  }

  // continuous duration mode
  const minSec = Number(caps.minSec ?? 4)
  const maxSec = Number(caps.maxSec ?? 30)
  if (packDurSec > maxSec) {
    throw new Error(
      `Pack "${packId}" duration (${packDurSec}s) exceeds maxSec (${maxSec}s) of "${videoModel.key}". Split into 2 packs.`
    )
  }
  return Math.max(minSec, Math.min(maxSec, Math.ceil(packDurSec)))
}

function buildMixedPackWav(ffmpeg, shotEntries, padBeforeSec, outWavPath) {
  mkdirSync(dirname(outWavPath), { recursive: true })
  const inputs = []
  const filters = []
  const labels = []
  const delayMs = Math.round(padBeforeSec * 1000)

  let inIdx = 0
  shotEntries.forEach((entry, idx) => {
    const lbl = `[a${idx}]`
    if (entry.absAudio) {
      inputs.push('-i', entry.absAudio)
      filters.push(
        `[${inIdx}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${delayMs}|${delayMs},apad,atrim=0:${entry.slotDur.toFixed(3)},asetpts=PTS-STARTPTS${lbl}`
      )
      inIdx++
    } else {
      filters.push(
        `anullsrc=r=48000:cl=stereo,atrim=0:${entry.slotDur.toFixed(3)},asetpts=PTS-STARTPTS${lbl}`
      )
    }
    labels.push(lbl)
  })

  if (labels.length === 1) {
    filters.push(`${labels[0]}acopy[aout]`)
  } else {
    filters.push(`${labels.join('')}concat=n=${labels.length}:v=0:a=1[aout]`)
  }

  execFileSync(
    ffmpeg,
    ['-hide_banner', '-loglevel', 'error', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[aout]', '-c:a', 'pcm_s16le', outWavPath],
    { stdio: 'pipe' }
  )
}

function sliceMusicPackWav(ffmpeg, masterMusicAbs, startSec, durationSec, outWavPath) {
  mkdirSync(dirname(outWavPath), { recursive: true })
  execFileSync(
    ffmpeg,
    [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-ss', startSec.toFixed(3),
      '-t', durationSec.toFixed(3),
      '-i', masterMusicAbs,
      '-ar', '48000',
      '-ac', '2',
      '-c:a', 'pcm_s16le',
      outWavPath,
    ],
    { stdio: 'pipe' }
  )
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || !opts.storyboard) {
    console.log(`prepare-audio.mjs — Universal Audio Timing Calibrator & Pack Pre-Mixer

Usage:
  node prepare-audio.mjs --storyboard <storyboard.json> [--video-model <key>]
`)
    if (!opts.help) process.exit(1)
    return
  }

  const sbPath = resolve(opts.storyboard)
  if (!existsSync(sbPath)) throw new Error(`storyboard.json not found: ${sbPath}`)
  const baseDir = dirname(sbPath)
  const sb = loadJson(sbPath)

  if (!Array.isArray(sb.packs) || sb.packs.length === 0) {
    throw new Error('storyboard.json must contain a non-empty "packs" array.')
  }

  const ffmpeg = resolveFfmpeg()
  const cliOverrides = opts.videoModel ? { video: opts.videoModel } : {}
  const models = resolveModels(SKILL_DIR, sb, cliOverrides)
  const videoModel = models.video
  const driveMode = sb.audioDriveMode || 'dialogue-first'
  const padBefore = Number(sb.audio?.padBeforeSec ?? 0.15)
  const padAfter = Number(sb.audio?.padAfterSec ?? 0.25)

  let masterMusicAbs = null
  let masterMusicDur = 0
  if (driveMode === 'music-first') {
    const relMaster = sb.audio?.masterMusicPath
    if (!relMaster) {
      throw new Error('music-first mode requires storyboard.audio.masterMusicPath.')
    }
    masterMusicAbs = resolve(baseDir, relMaster)
    if (!existsSync(masterMusicAbs)) {
      throw new Error(`Master music file not found: ${masterMusicAbs}`)
    }
    masterMusicDur = probeDurationSec(ffmpeg, masterMusicAbs)
  }

  let totalSec = 0
  const reports = []

  for (const pack of sb.packs) {
    if (!Array.isArray(pack.shots) || pack.shots.length === 0) {
      throw new Error(`Pack "${pack.id}" must contain a non-empty "shots" array.`)
    }

    let packCursor = 0
    const beats = []
    const shotEntries = []

    if (driveMode === 'music-first') {
      let packMusicStart = null
      let packMusicEnd = null

      for (const shot of pack.shots) {
        if (!Number.isFinite(shot.musicStartSec) || !Number.isFinite(shot.musicEndSec)) {
          throw new Error(`Shot "${shot.id}" in music-first mode must specify numeric musicStartSec and musicEndSec.`)
        }
        if (shot.musicStartSec < 0 || shot.musicEndSec <= shot.musicStartSec) {
          throw new Error(`Shot "${shot.id}" has invalid music range [${shot.musicStartSec}, ${shot.musicEndSec}].`)
        }
        if (shot.musicEndSec > masterMusicDur + 0.1) {
          throw new Error(
            `Shot "${shot.id}" musicEndSec (${shot.musicEndSec}s) exceeds master music duration (${masterMusicDur.toFixed(2)}s).`
          )
        }
        const slotSec = Number((shot.musicEndSec - shot.musicStartSec).toFixed(2))
        const startInPack = Number(packCursor.toFixed(2))
        const endInPack = Number((packCursor + slotSec).toFixed(2))

        if (packMusicStart === null) packMusicStart = shot.musicStartSec
        packMusicEnd = shot.musicEndSec

        shot.audioDurationSec = slotSec
        shot.slotDurationSec = slotSec
        shot.inPackStartSec = startInPack
        shot.inPackEndSec = endInPack

        const beatDesc = shot.visualBeat || shot.narration || shot.id
        beats.push(`${startInPack.toFixed(1)}-${endInPack.toFixed(1)}s（${shot.act || shot.shotType || shot.id}）：${beatDesc}`)
        packCursor = endInPack
      }

      const packDur = Number(packCursor.toFixed(2))
      const videoDur = resolveVideoDuration(pack.id, packDur, pack.shots.length, videoModel)
      const relPackAudio = `./audio/${pack.id}-music.wav`
      sliceMusicPackWav(ffmpeg, masterMusicAbs, packMusicStart, packMusicEnd - packMusicStart, resolve(baseDir, relPackAudio))

      pack.packDurationSec = packDur
      pack.videoDurationSec = videoDur
      pack.packAudioPath = relPackAudio
      pack.timecodedBeats = beats
      totalSec += packDur

      reports.push({
        packId: pack.id,
        shots: pack.shots.length,
        packDurationSec: packDur,
        videoDurationSec: videoDur,
        packAudioPath: relPackAudio,
        musicRange: [packMusicStart, packMusicEnd],
      })
    } else {
      // dialogue-first or visual-first
      for (const shot of pack.shots) {
        let absAudio = null
        let audioSec = 0
        let slotSec = 0

        if (shot.audioPath) {
          absAudio = resolve(baseDir, shot.audioPath)
          if (!existsSync(absAudio)) {
            throw new Error(`Audio file not found for shot "${shot.id}": ${absAudio}`)
          }
          audioSec = Number(probeDurationSec(ffmpeg, absAudio).toFixed(2))
          const voSlot = Number((padBefore + audioSec + padAfter).toFixed(2))
          if (driveMode === 'visual-first' && Number.isFinite(shot.targetDurationSec)) {
            slotSec = Number(Math.max(shot.targetDurationSec, voSlot).toFixed(2))
          } else {
            slotSec = voSlot
          }
        } else {
          // Silent / ambient shot
          const fallbackDur = driveMode === 'dialogue-first' ? 2.5 : 3.0
          slotSec = Number((Number.isFinite(shot.targetDurationSec) && shot.targetDurationSec > 0 ? shot.targetDurationSec : fallbackDur).toFixed(2))
        }

        const startInPack = Number(packCursor.toFixed(2))
        const endInPack = Number((packCursor + slotSec).toFixed(2))

        shot.audioDurationSec = audioSec
        shot.slotDurationSec = slotSec
        shot.inPackStartSec = startInPack
        shot.inPackEndSec = endInPack

        shotEntries.push({ absAudio, slotDur: slotSec })
        const beatDesc = shot.visualBeat || shot.narration || shot.id
        beats.push(`${startInPack.toFixed(1)}-${endInPack.toFixed(1)}s（${shot.act || shot.shotType || shot.id}）：${beatDesc}`)
        packCursor = endInPack
      }

      const packDur = Number(packCursor.toFixed(2))
      const videoDur = resolveVideoDuration(pack.id, packDur, pack.shots.length, videoModel)
      const relPackAudio = `./vo/${pack.id}-vo.wav`
      buildMixedPackWav(ffmpeg, shotEntries, padBefore, resolve(baseDir, relPackAudio))

      pack.packDurationSec = packDur
      pack.videoDurationSec = videoDur
      pack.packAudioPath = relPackAudio
      pack.timecodedBeats = beats
      totalSec += packDur

      reports.push({
        packId: pack.id,
        shots: pack.shots.length,
        packDurationSec: packDur,
        videoDurationSec: videoDur,
        packAudioPath: relPackAudio,
      })
    }
  }

  writeFileSync(sbPath, JSON.stringify(sb, null, 2) + '\n', 'utf8')

  console.log(
    JSON.stringify(
      {
        storyboard: sbPath,
        audioDriveMode: driveMode,
        videoModel: videoModel.key,
        durationMode: videoModel.capabilities.durationMode,
        totalDurationSec: Number(totalSec.toFixed(2)),
        packs: reports,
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
