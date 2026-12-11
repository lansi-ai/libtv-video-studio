#!/usr/bin/env node
/**
 * Unified LibTV CLI Runner & State Manager for libtv-video-studio.
 *
 * Subcommands:
 *   init-canvas      Create & bind a LibTV canvas, saving projectId in libtv-state.json
 *   upload-anchors   Upload characters[], locations[], voice refs & masterMusic (hash-deduped)
 *   extract-tail     Extract previous pack's last frame via FFmpeg & upload as opening keyframe
 *   run-pack         Generate keyframe (or extract tail) & video for --pack <id> or --all
 *
 * Global flags:
 *   --storyboard <path>  Path to project storyboard.json (required)
 *   --dry-run            Validate capabilities & print planned libtv commands without running
 *   --keyframes-only     Generate/download opening keyframes only (skip video generation for review)
 *   --force              Re-upload / re-generate even if already cached in libtv-state.json
 *   --watermark <bool>   Download watermark assertion (default: false for VIP)
 *   --image-model <key>  Override image model key from config/models.json
 *   --video-model <key>  Override video model key from config/models.json
 *   --tts-model <key>    Override tts model key from config/models.json
 *   --music-model <key>  Override music model key from config/models.json
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  loadJson,
  resolveFfmpeg,
  resolveModels,
  SKILL_DIR,
} from './lib/config-utils.mjs'

function parseArgs(argv) {
  const opts = {
    command: null,
    storyboard: null,
    pack: null,
    all: false,
    dryRun: false,
    keyframesOnly: false,
    force: false,
    watermark: 'false',
    cliOverrides: {},
    help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`)
      return argv[++i]
    }
    if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--storyboard' || a === '-s') opts.storyboard = next()
    else if (a === '--pack' || a === '-p') opts.pack = next()
    else if (a === '--all') opts.all = true
    else if (a === '--dry-run') opts.dryRun = true
    else if (a === '--keyframes-only') opts.keyframesOnly = true
    else if (a === '--force') opts.force = true
    else if (a === '--watermark') opts.watermark = next()
    else if (a === '--image-model') opts.cliOverrides.image = next()
    else if (a === '--video-model') opts.cliOverrides.video = next()
    else if (a === '--tts-model') opts.cliOverrides.tts = next()
    else if (a === '--music-model') opts.cliOverrides.music = next()
    else if (!a.startsWith('-') && !opts.command) opts.command = a
    else throw new Error(`Unknown argument: ${a}`)
  }
  return opts
}

function sha1File(filePath) {
  return createHash('sha1').update(readFileSync(filePath)).digest('hex')
}

function loadState(statePath) {
  if (!existsSync(statePath)) {
    return { projectId: null, uploads: {}, keyframes: {}, videos: {} }
  }
  const s = loadJson(statePath)
  return {
    projectId: s.projectId || null,
    uploads: s.uploads || {},
    keyframes: s.keyframes || {},
    videos: s.videos || {},
  }
}

function saveState(statePath, state) {
  writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8')
}

function formatCmd(bin, args) {
  return [bin, ...args.map(a => (/[\s"'|&;()]/.test(a) ? JSON.stringify(a) : a))].join(' ')
}

function appendExtraParams(args, extraParams = {}) {
  for (const [k, v] of Object.entries(extraParams)) {
    if (v !== undefined && v !== null) {
      args.push('-s', `${k}=${v}`)
    }
  }
}

function validateModelCompatibility(sb, models) {
  const ratio = sb.aspectRatio || '16:9'
  const imgRatios = models.image.capabilities.supportedRatios || []
  const vidRatios = models.video.capabilities.supportedRatios || []
  const warnings = []

  if (imgRatios.length > 0 && !imgRatios.includes(ratio)) {
    throw new Error(`Image model "${models.image.key}" does not support aspectRatio "${ratio}". Supported: ${imgRatios.join(', ')}`)
  }
  if (vidRatios.length > 0 && !vidRatios.includes(ratio)) {
    throw new Error(`Video model "${models.video.key}" does not support aspectRatio "${ratio}". Supported: ${vidRatios.join(', ')}`)
  }
  if (models.video.isTemplate) {
    warnings.push(`Video model "${models.video.key}" is a template placeholder. Replace libtvModel before live execution.`)
  }
  return warnings
}

function resolvePackDurationForPlan(pack, videoModel) {
  if (Number.isFinite(pack.videoDurationSec)) return pack.videoDurationSec
  const caps = videoModel.capabilities || {}
  const est = Number.isFinite(pack.packDurationSec)
    ? pack.packDurationSec
    : (pack.shots || []).reduce((acc, s) => {
        if (Number.isFinite(s.slotDurationSec)) return acc + s.slotDurationSec
        if (Number.isFinite(s.musicStartSec) && Number.isFinite(s.musicEndSec)) return acc + (s.musicEndSec - s.musicStartSec)
        if (Number.isFinite(s.targetDurationSec)) return acc + s.targetDurationSec
        return acc + 4
      }, 0)
  if (caps.durationMode === 'discrete') {
    const sorted = [...(caps.supportedDurations || [5, 10])].sort((a, b) => a - b)
    return sorted.find(d => d >= est) ?? sorted[sorted.length - 1]
  }
  const minSec = Number(caps.minSec ?? 4)
  const maxSec = Number(caps.maxSec ?? 30)
  return Math.max(minSec, Math.min(maxSec, Math.ceil(est || minSec)))
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || !opts.command || !opts.storyboard) {
    console.log(`libtv-runner.mjs — Unified LibTV CLI Orchestrator & State Manager

Usage:
  node libtv-runner.mjs <init-canvas|upload-anchors|extract-tail|run-pack> --storyboard <storyboard.json>
    [--pack <pack-id> | --all] [--keyframes-only] [--dry-run] [--force] [--watermark false]
    [--image-model <key>] [--video-model <key>] [--tts-model <key>] [--music-model <key>]
`)
    if (!opts.help) process.exit(1)
    return
  }

  const validCommands = ['init-canvas', 'upload-anchors', 'extract-tail', 'run-pack']
  if (!validCommands.includes(opts.command)) {
    throw new Error(`Unknown command "${opts.command}". Allowed: ${validCommands.join(', ')}`)
  }

  const sbPath = resolve(opts.storyboard)
  if (!existsSync(sbPath)) throw new Error(`storyboard.json not found: ${sbPath}`)
  const projectDir = dirname(sbPath)
  const sb = loadJson(sbPath)
  const models = resolveModels(SKILL_DIR, sb, opts.cliOverrides)
  const warnings = validateModelCompatibility(sb, models)

  const statePath = resolve(projectDir, 'libtv-state.json')
  const state = loadState(statePath)
  const plannedCommands = []

  const execOrPlan = (bin, args, meta = {}) => {
    const cmdLine = formatCmd(bin, args)
    plannedCommands.push({ bin, args, command: cmdLine, ...meta })
    if (opts.dryRun) return ''
    return execFileSync(bin, args, { cwd: projectDir, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }).trim()
  }

  const uploadIfNeeded = (nodeName, mediaType, absFile) => {
    const exists = existsSync(absFile)
    if (!exists && !opts.dryRun) {
      throw new Error(`Asset file not found for upload "${nodeName}": ${absFile}`)
    }
    const hash = exists ? sha1File(absFile) : `missing:${absFile}`
    const cached = state.uploads[nodeName]
    if (!opts.force && cached && cached.hash === hash && cached.path === absFile) {
      return { skipped: true, nodeName }
    }
    execOrPlan('libtv', ['upload', nodeName, '-t', mediaType, '-f', absFile], { step: 'upload', nodeName })
    if (!opts.dryRun) {
      state.uploads[nodeName] = { nodeName, mediaType, path: absFile, hash, uploadedAt: new Date().toISOString() }
      saveState(statePath, state)
    }
    return { skipped: false, nodeName }
  }

  if (opts.command === 'init-canvas') {
    if (!opts.force && state.projectId) {
      warnings.push(`Canvas already bound in libtv-state.json: ${state.projectId} (use --force to create a new one)`)
    } else {
      const title = sb.title || sb.projectSlug || 'libtv-project'
      const out = execOrPlan('libtv', ['project', 'create', title], { step: 'init-canvas' })
      if (!opts.dryRun) {
        const parsed = JSON.parse(out)
        const uuid = parsed?.projectMeta?.uuid
        if (!uuid) throw new Error(`Could not extract projectMeta.uuid from libtv output: ${out}`)
        execOrPlan('libtv', ['project', 'use', uuid], { step: 'bind-canvas' })
        state.projectId = uuid
        saveState(statePath, state)
      } else {
        plannedCommands.push({
          bin: 'libtv',
          args: ['project', 'use', '<project-uuid>'],
          command: 'libtv project use <project-uuid>',
          step: 'bind-canvas',
        })
      }
    }
  } else if (opts.command === 'upload-anchors') {
    for (const ch of sb.characters || []) {
      if (ch.assetPath) {
        uploadIfNeeded(ch.libtvNodeName || `char-${ch.id}`, 'image', resolve(projectDir, ch.assetPath))
      }
      if (ch.voice?.voiceRefPath) {
        uploadIfNeeded(ch.voice.voiceLibtvNodeName || `voice-${ch.id}`, 'audio', resolve(projectDir, ch.voice.voiceRefPath))
      }
    }
    for (const loc of sb.locations || []) {
      if (loc.assetPath) {
        uploadIfNeeded(loc.libtvNodeName || `loc-${loc.id}`, 'image', resolve(projectDir, loc.assetPath))
      }
    }
    if (sb.audio?.masterMusicPath) {
      uploadIfNeeded('master-music', 'audio', resolve(projectDir, sb.audio.masterMusicPath))
    }
  } else if (opts.command === 'extract-tail') {
    if (!opts.pack) throw new Error('extract-tail requires --pack <pack-id>.')
    const idx = (sb.packs || []).findIndex(p => p.id === opts.pack)
    if (idx <= 0) throw new Error(`Cannot extract previous tail frame for "${opts.pack}" (must be pack index >= 1).`)
    const prevPack = sb.packs[idx - 1]
    const prevClipAbs = resolve(projectDir, prevPack.clipPath || `./clips/${prevPack.id}.mp4`)
    const outFrameAbs = resolve(projectDir, 'keyframes', `${opts.pack}.png`)
    const ffmpeg = opts.dryRun ? 'ffmpeg' : resolveFfmpeg()
    if (!opts.dryRun) mkdirSync(dirname(outFrameAbs), { recursive: true })
    execOrPlan(ffmpeg, ['-y', '-sseof', '-0.1', '-i', prevClipAbs, '-update', '1', '-frames:v', '1', outFrameAbs], {
      step: 'extract-tail',
      packId: opts.pack,
    })
    uploadIfNeeded(`首帧-${opts.pack}`, 'image', outFrameAbs)
  } else if (opts.command === 'run-pack') {
    const targetPacks = opts.all
      ? (sb.packs || [])
      : opts.pack
        ? (sb.packs || []).filter(p => p.id === opts.pack)
        : []
    if (targetPacks.length === 0) {
      throw new Error('run-pack requires --pack <pack-id> or --all.')
    }

    const charNodeMap = new Map((sb.characters || []).map(c => [c.id, c.libtvNodeName || `char-${c.id}`]))
    const locNodeMap = new Map((sb.locations || []).map(l => [l.id, l.libtvNodeName || `loc-${l.id}`]))
    const ratio = sb.aspectRatio || '16:9'
    const imgCaps = models.image.capabilities
    const vidCaps = models.video.capabilities

    for (const pack of targetPacks) {
      const packIdx = (sb.packs || []).findIndex(p => p.id === pack.id)
      const kfNode = `首帧-${pack.id}`
      const vidNode = `视频-${pack.id}`
      const kfAbs = resolve(projectDir, 'keyframes', `${pack.id}.png`)
      const clipAbs = resolve(projectDir, pack.clipPath || `./clips/${pack.id}.mp4`)

      // Local footage packs are never generated or overwritten by LibTV
      if (pack.source === 'local') {
        if (!existsSync(clipAbs)) {
          warnings.push(
            `Skipping local pack "${pack.id}" (source="local"): clip not found yet — please place your local video at ${clipAbs}.`
          )
        } else {
          warnings.push(`Skipping local pack "${pack.id}" (source="local"): using existing local clip at ${clipAbs}.`)
        }
        continue
      }

      const charRefs = (pack.useCharacters || []).map(id => charNodeMap.get(id)).filter(Boolean)
      const locRefs = (pack.useLocations || []).map(id => locNodeMap.get(id)).filter(Boolean)
      const imgLeftRefs = [...new Set([...charRefs, ...locRefs])]

      // 1. Keyframe (tail extraction or LibTV image generation)
      if (!opts.force && state.keyframes[pack.id] && existsSync(kfAbs)) {
        warnings.push(`Skipping already-completed keyframe for ${pack.id} (use --force to regenerate).`)
      } else if (pack.continuityFromPrevTail && packIdx > 0) {
        const prevPack = sb.packs[packIdx - 1]
        const prevClipAbs = resolve(projectDir, prevPack.clipPath || `./clips/${prevPack.id}.mp4`)
        if (opts.keyframesOnly && !existsSync(prevClipAbs)) {
          warnings.push(
            `Skipping ${pack.id}: continuityFromPrevTail=true and previous clip (${prevPack.id}) is not generated yet; tail frame will be extracted automatically after previous video completes.`
          )
          continue
        }
        const ffmpeg = opts.dryRun ? 'ffmpeg' : resolveFfmpeg()
        if (!opts.dryRun) mkdirSync(dirname(kfAbs), { recursive: true })
        execOrPlan(ffmpeg, ['-y', '-sseof', '-0.1', '-i', prevClipAbs, '-update', '1', '-frames:v', '1', kfAbs], {
          step: 'extract-tail',
          packId: pack.id,
        })
        uploadIfNeeded(kfNode, 'image', kfAbs)
        if (!opts.dryRun) {
          state.keyframes[pack.id] = { mode: 'tail-extract', file: kfAbs }
          saveState(statePath, state)
        }
      } else {
        if (imgCaps.maxRefImages && imgLeftRefs.length > imgCaps.maxRefImages) {
          throw new Error(`Pack "${pack.id}" has ${imgLeftRefs.length} image refs, exceeding ${models.image.key} maxRefImages (${imgCaps.maxRefImages}).`)
        }
        const imgMode = imgLeftRefs.length > 0 ? (imgCaps.refRequiresModeType || 'image2image') : 'text2image'
        const kfPrompt = pack.imagePrompt || `${sb.visualStyle} ${(pack.shots?.[0]?.visualBeat || pack.title || '')}`.trim()
        const imgArgs = [
          'node', 'create', kfNode,
          '-t', 'image',
          '-s', `model=${models.image.libtvModel}`,
          '-s', `modeType=${imgMode}`,
          '-s', `ratio=${ratio}`,
          '-s', `resolution=${imgCaps.defaultResolution || '2K'}`,
          '-s', `quality=${imgCaps.defaultQuality || 'high'}`,
          '-s', `count=${imgCaps.defaultCount || 1}`,
          '--prompt', kfPrompt,
        ]
        appendExtraParams(imgArgs, models.image.extraParams)
        for (const ref of imgLeftRefs) imgArgs.push('--left', ref)
        imgArgs.push('--run')
        execOrPlan('libtv', imgArgs, { step: 'generate-keyframe', packId: pack.id })

        const dlTmpDir = resolve(projectDir, 'keyframes', '_dl')
        if (!opts.dryRun) mkdirSync(dlTmpDir, { recursive: true })
        const dlOut = execOrPlan('libtv', ['download', '-n', kfNode, '--watermark', opts.watermark, '-o', dlTmpDir], {
          step: 'download-keyframe',
          packId: pack.id,
          targetFile: kfAbs,
        })
        if (!opts.dryRun) {
          const downloaded = dlOut.split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop()
          if (!downloaded || !existsSync(downloaded)) {
            throw new Error(`Keyframe download did not produce a file for ${kfNode}: ${dlOut}`)
          }
          mkdirSync(dirname(kfAbs), { recursive: true })
          copyFileSync(downloaded, kfAbs)
          try { unlinkSync(downloaded) } catch {}
          try { rmSync(dlTmpDir, { recursive: true, force: true }) } catch {}
          state.keyframes[pack.id] = { mode: imgMode, node: kfNode, file: kfAbs }
          saveState(statePath, state)
        }
      }

      if (opts.keyframesOnly) {
        continue
      }

      // 2. Video generation
      if (vidCaps.supportsMultiShotPack === false && (pack.shots || []).length > 1) {
        throw new Error(
          `Pack "${pack.id}" has ${pack.shots.length} shots, but video model "${models.video.key}" has supportsMultiShotPack=false.`
        )
      }

      if (!opts.force && state.videos[pack.id] && existsSync(clipAbs)) {
        warnings.push(`Skipping already-completed video for ${pack.id} (use --force to regenerate).`)
        continue
      }

      const vidImageRefs = [kfNode, ...imgLeftRefs]
      if (vidCaps.maxRefImages && vidImageRefs.length > vidCaps.maxRefImages) {
        throw new Error(
          `Pack "${pack.id}" has ${vidImageRefs.length} video image refs, exceeding ${models.video.key} maxRefImages (${vidCaps.maxRefImages}).`
        )
      }

      const vidLeftRefs = [...vidImageRefs]
      if (vidCaps.supportsAudioRef && pack.packAudioPath) {
        const audioNodeName = `音频包-${pack.id}`
        uploadIfNeeded(audioNodeName, 'audio', resolve(projectDir, pack.packAudioPath))
        vidLeftRefs.push(audioNodeName)
      }

      const duration = resolvePackDurationForPlan(pack, models.video)
      const beatsPrompt = Array.isArray(pack.timecodedBeats) && pack.timecodedBeats.length > 0
        ? pack.timecodedBeats.join('；')
        : (pack.shots || []).map(s => s.visualBeat).filter(Boolean).join('；')
      const vidPrompt = pack.videoPrompt || `${sb.visualStyle} ${beatsPrompt}`.trim()

      const vidArgs = [
        'node', 'create', vidNode,
        '-t', 'video',
        '-s', `model=${models.video.libtvModel}`,
        '-s', `modeType=${vidCaps.modeType || 'mixed2video'}`,
        '-s', `ratio=${ratio}`,
        '-s', `resolution=${vidCaps.defaultResolution || '1080p'}`,
        '-s', `duration=${duration}`,
        '--prompt', vidPrompt,
      ]
      appendExtraParams(vidArgs, models.video.extraParams)
      for (const ref of vidLeftRefs) vidArgs.push('--left', ref)
      vidArgs.push('--run')
      execOrPlan('libtv', vidArgs, { step: 'generate-video', packId: pack.id, duration })

      const clipDlTmp = resolve(dirname(clipAbs), '_dl')
      if (!opts.dryRun) mkdirSync(clipDlTmp, { recursive: true })
      const vidDlOut = execOrPlan('libtv', ['download', '-n', vidNode, '--watermark', opts.watermark, '-o', clipDlTmp], {
        step: 'download-video',
        packId: pack.id,
        targetFile: clipAbs,
      })
      if (!opts.dryRun) {
        const downloaded = vidDlOut.split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop()
        if (!downloaded || !existsSync(downloaded)) {
          throw new Error(`Video download did not produce a file for ${vidNode}: ${vidDlOut}`)
        }
        mkdirSync(dirname(clipAbs), { recursive: true })
        copyFileSync(downloaded, clipAbs)
        try { unlinkSync(downloaded) } catch {}
        try { rmSync(clipDlTmp, { recursive: true, force: true }) } catch {}
        state.videos[pack.id] = { node: vidNode, duration, model: models.video.key, file: clipAbs }
        saveState(statePath, state)
      }
    }
  }

  console.log(
    JSON.stringify(
      {
        command: opts.command,
        dryRun: opts.dryRun,
        keyframesOnly: opts.keyframesOnly,
        storyboard: sbPath,
        aspectRatio: sb.aspectRatio || '16:9',
        audioDriveMode: sb.audioDriveMode || 'dialogue-first',
        resolvedModels: {
          image: { key: models.image.key, libtvModel: models.image.libtvModel, capabilities: models.image.capabilities },
          video: { key: models.video.key, libtvModel: models.video.libtvModel, capabilities: models.video.capabilities },
          tts: { key: models.tts.key, libtvModel: models.tts.libtvModel },
          music: { key: models.music.key, libtvModel: models.music.libtvModel },
        },
        warnings,
        plannedCommandsCount: plannedCommands.length,
        plannedCommands: plannedCommands.map(c => ({ step: c.step, packId: c.packId || null, command: c.command })),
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
