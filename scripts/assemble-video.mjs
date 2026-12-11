#!/usr/bin/env node
/**
 * Universal FFmpeg Final Video Assembler for libtv-video-studio.
 *
 * Features:
 *   - Adaptive canvas dimensions from storyboard.aspectRatio (16:9 / 9:16 / 1:1)
 *   - Seamless tpad=stop_mode=clone guard before trim so shorter clips never flash black
 *   - Full 3-mode audio mixing: dialogue-first (VO + BGM ducking), music-first (master passthrough),
 *     visual-first (VO + keepOriginalAudio + subtle BGM), plus output alimiter safety
 *   - Cross-platform subtitles honoring subtitles.enabled & subtitles.mode (dialogue|lyrics|none)
 *   - Pluggable storyboard.endingEffect (none | fade-out | iris-out with parameterized SFX offset)
 *
 * Usage:
 *   node assemble-video.mjs --storyboard <storyboard.json> --out <final.mp4>
 *     [--bgm <path>] [--no-subtitles] [--fps <n>] [--crf <n>]
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import {
  getCanvasDimensions,
  loadJson,
  probeDurationSec,
  resolveFfmpeg,
} from './lib/config-utils.mjs'

function parseArgs(argv) {
  const opts = {
    storyboard: null,
    out: null,
    bgm: null,
    noSubtitles: false,
    fps: null,
    crf: 19,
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
    else if (a === '--out' || a === '-o') opts.out = next()
    else if (a === '--bgm') opts.bgm = next()
    else if (a === '--no-subtitles') opts.noSubtitles = true
    else if (a === '--fps') opts.fps = Number(next())
    else if (a === '--crf') opts.crf = Number(next())
    else throw new Error(`Unknown argument: ${a}`)
  }
  return opts
}

function formatSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const rem = ms % 1000
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(rem).padStart(3, '0')}`
}

function formatAssTime(sec) {
  const cs = Math.max(0, Math.round(sec * 100))
  const h = Math.floor(cs / 360000)
  const m = Math.floor((cs % 360000) / 6000)
  const s = Math.floor((cs % 6000) / 100)
  const rem = cs % 100
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(rem).padStart(2, '0')}`
}

function escapeAssFilterPath(filePath) {
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
}

function splitSubtitleChunks(shot, maxChars = 16) {
  if (Array.isArray(shot.subtitleLines) && shot.subtitleLines.length > 0) {
    return shot.subtitleLines.filter(Boolean)
  }
  const raw = (shot.narration || '').trim()
  if (!raw) return []
  const parts = raw.split(/(?<=[。！？!?，,])/).map(s => s.trim()).filter(Boolean)
  const merged = []
  for (const p of parts) {
    if (merged.length > 0 && merged[merged.length - 1].length + p.length <= maxChars) {
      merged[merged.length - 1] += p
    } else {
      merged.push(p)
    }
  }
  return merged
}

function probeHasAudioStream(ffmpeg, filePath) {
  let stderr = ''
  try {
    execFileSync(ffmpeg, ['-i', filePath], { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (err) {
    stderr = err.stderr ? err.stderr.toString('utf8') : ''
  }
  return /Stream\s+#\d+:\d+.*:\s+Audio:/.test(stderr)
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || !opts.storyboard || !opts.out) {
    console.log(`assemble-video.mjs — Universal FFmpeg Assembler (libtv-video-studio)

Usage:
  node assemble-video.mjs --storyboard <storyboard.json> --out <final.mp4>
    [--bgm <path>] [--no-subtitles] [--fps <n>] [--crf <n>]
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
  const outPath = resolve(opts.out)
  mkdirSync(dirname(outPath), { recursive: true })

  const aspectRatio = sb.aspectRatio || '16:9'
  const dims = getCanvasDimensions(aspectRatio)
  const fps = Number.isFinite(opts.fps) && opts.fps > 0 ? opts.fps : Number(sb.fps || 25)
  const driveMode = sb.audioDriveMode || 'dialogue-first'
  const padBefore = Number(sb.audio?.padBeforeSec ?? 0.15)
  const padAfter = Number(sb.audio?.padAfterSec ?? 0.25)
  const bgmVol = Number(sb.audio?.bgmVolume ?? 0.16)
  const duckBgm = sb.audio?.duckBgm !== false

  const bgmRel = opts.bgm || sb.audio?.bgmPath || null
  const bgmPath = bgmRel ? resolve(opts.bgm ? process.cwd() : baseDir, bgmRel) : null
  if (bgmPath && !existsSync(bgmPath)) throw new Error(`BGM file not found: ${bgmPath}`)

  let masterMusicPath = null
  if (driveMode === 'music-first') {
    if (!sb.audio?.masterMusicPath) throw new Error('music-first mode requires storyboard.audio.masterMusicPath.')
    masterMusicPath = resolve(baseDir, sb.audio.masterMusicPath)
    if (!existsSync(masterMusicPath)) throw new Error(`Master music not found: ${masterMusicPath}`)
  }

  // Resolve packs and inner shots
  const resolvedPacks = sb.packs.map((pack, pIdx) => {
    const clip = resolve(baseDir, pack.clipPath || `./clips/${pack.id}.mp4`)
    if (!existsSync(clip)) throw new Error(`Missing video clip for ${pack.id}: ${clip}`)
    const clipDur = probeDurationSec(ffmpeg, clip)
    const clipHasAudio = probeHasAudioStream(ffmpeg, clip)

    let packSlotSum = 0
    const shots = (pack.shots || []).map(shot => {
      const vo = shot.audioPath ? resolve(baseDir, shot.audioPath) : null
      if (vo && !existsSync(vo)) throw new Error(`Missing voiceover audio for ${shot.id}: ${vo}`)
      const voDur = vo ? probeDurationSec(ffmpeg, vo) : 0
      let slotDur = shot.slotDurationSec
      if (!Number.isFinite(slotDur) || slotDur <= 0) {
        if (driveMode === 'music-first' && Number.isFinite(shot.musicStartSec) && Number.isFinite(shot.musicEndSec)) {
          slotDur = shot.musicEndSec - shot.musicStartSec
        } else if (vo) {
          const voSlot = padBefore + voDur + padAfter
          slotDur = driveMode === 'visual-first' && Number.isFinite(shot.targetDurationSec)
            ? Math.max(shot.targetDurationSec, voSlot)
            : voSlot
        } else {
          slotDur = Number.isFinite(shot.targetDurationSec) && shot.targetDurationSec > 0 ? shot.targetDurationSec : 3.0
        }
      }
      slotDur = Number(slotDur.toFixed(3))
      packSlotSum += slotDur
      return { shot, vo, voDur, slotDur }
    })

    return {
      id: pack.id,
      idx: pIdx,
      pack,
      clip,
      clipDur,
      clipHasAudio,
      keepOriginalAudio: Boolean(pack.keepOriginalAudio || shots.some(s => s.shot.keepOriginalAudio)),
      packDur: Number(packSlotSum.toFixed(3)),
      shots,
    }
  })

  // Subtitles
  const subCfg = sb.subtitles || { enabled: false, mode: 'none' }
  const enableSubtitles = !opts.noSubtitles && subCfg.enabled !== false && subCfg.mode !== 'none'
  const maxCharsPerLine = Number(subCfg.maxCharsPerLine || (aspectRatio === '9:16' ? 12 : 16))
  const fontName = subCfg.fontName || 'Sans'
  const fontSize = Number(subCfg.fontSize || dims.defaultFontSize)
  const marginV = Number(subCfg.marginV || dims.defaultMarginV)

  const srtLines = []
  const assEvents = []
  let cursor = 0
  let srtIdx = 1

  for (const pack of resolvedPacks) {
    for (const item of pack.shots) {
      if (enableSubtitles && item.shot.narration) {
        const chunks = splitSubtitleChunks(item.shot, maxCharsPerLine)
        const totalChars = chunks.reduce((acc, c) => acc + c.length, 0) || 1
        const activeDur = item.voDur > 0 ? item.voDur : Math.max(0.4, item.slotDur - 0.15)
        let subCursor = cursor + (item.voDur > 0 ? padBefore : 0.05)
        for (const chunk of chunks) {
          const segDur = (chunk.length / totalChars) * activeDur
          const t0 = subCursor
          const t1 = Math.min(cursor + item.slotDur - 0.04, subCursor + segDur)
          srtLines.push(`${srtIdx}\n${formatSrtTime(t0)} --> ${formatSrtTime(t1)}\n${chunk}\n`)
          assEvents.push(`Dialogue: 0,${formatAssTime(t0)},${formatAssTime(t1)},MainSub,,0,0,0,,${chunk}`)
          srtIdx++
          subCursor = t1
        }
      }
      cursor += item.slotDur
    }
  }

  const totalDur = Number(cursor.toFixed(3))
  const stem = outPath.slice(0, outPath.length - extname(outPath).length)
  const srtPath = `${stem}.srt`
  const assPath = `${stem}.ass`

  if (enableSubtitles && assEvents.length > 0) {
    writeFileSync(srtPath, srtLines.join('\n'), 'utf8')
    const assContent = `[Script Info]
ScriptType: v4.00+
PlayResX: ${dims.width}
PlayResY: ${dims.height}
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: MainSub,${fontName},${fontSize},&H00FFFFFF,&H0000FFFF,&H00181818,&H64000000,-1,0,0,0,100,100,2,0,1,4,2,2,60,60,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${assEvents.join('\n')}
`
    writeFileSync(assPath, assContent, 'utf8')
  }

  // Pre-compute pack-to-pack xfade transitions (zero-drift extension)
  const packTransitions = resolvedPacks.map((pack, idx) => {
    if (idx >= resolvedPacks.length - 1) return null
    const tr = pack.pack.transitionToNext
    if (!tr || !tr.type || tr.type === 'none') return null
    const rawDur = Number(tr.durationSec)
    if (!Number.isFinite(rawDur) || rawDur <= 0) return null
    const nextPack = resolvedPacks[idx + 1]
    const safeDur = Number(Math.min(rawDur, pack.packDur * 0.49, nextPack.packDur * 0.49).toFixed(3))
    if (safeDur <= 0) return null
    return { type: tr.type, durationSec: safeDur }
  })
  const hasAnyTransition = packTransitions.some(Boolean)

  // Build FFmpeg complex filtergraph
  const inputs = []
  const filters = []
  const vLabels = []
  const packVideoLabels = []
  const voLabels = []
  const origAudioLabels = []
  const origAudioFilters = []
  let inputCounter = 0
  let voCounter = 0
  let hasAnyVo = false
  let hasAnyOrigAudio = false

  for (const pack of resolvedPacks) {
    const extraDur = packTransitions[pack.idx] ? packTransitions[pack.idx].durationSec : 0
    const xfadeNorm = hasAnyTransition ? ',format=yuv420p,settb=AVTB' : ''
    const hasExactShotBounds = pack.shots.every(
      item => Number.isFinite(item.shot.vStartSec) && Number.isFinite(item.shot.vEndSec) && item.shot.vEndSec > item.shot.vStartSec
    )

    if (hasExactShotBounds && pack.shots.length > 0) {
      const innerVLabels = []
      pack.shots.forEach((item, sIdx) => {
        const isLastShotInPack = sIdx === pack.shots.length - 1
        const shotExtra = isLastShotInPack ? extraDur : 0
        const vStart = Number(item.shot.vStartSec)
        const vEnd = Number(item.shot.vEndSec)
        const vDur = Math.max(0.2, vEnd - vStart)
        const targetDur = item.slotDur
        const trimDur = targetDur + shotExtra
        const ptsScale = Math.min(1.5, Math.max(0.7, targetDur / vDur))
        const padBuf = Math.max(0.2, trimDur - vDur * ptsScale + 0.25)
        const vIn = inputCounter++
        inputs.push('-ss', vStart.toFixed(3), '-t', vDur.toFixed(3), '-i', pack.clip)
        const vLbl = `[vs_${pack.idx}_${sIdx}]`
        filters.push(
          `[${vIn}:v]setpts=(PTS-STARTPTS)*${ptsScale.toFixed(4)},fps=${fps},scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase,crop=${dims.width}:${dims.height},setsar=1,tpad=stop_mode=clone:stop_duration=${padBuf.toFixed(3)},trim=0:${trimDur.toFixed(3)},setpts=PTS-STARTPTS${xfadeNorm}${vLbl}`
        )
        vLabels.push(vLbl)
        innerVLabels.push(vLbl)

        const oLbl = `[orig_${pack.idx}_${sIdx}]`
        if ((item.shot.keepOriginalAudio || pack.pack.keepOriginalAudio) && pack.clipHasAudio) {
          hasAnyOrigAudio = true
          origAudioFilters.push(
            `[${vIn}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${targetDur.toFixed(3)},asetpts=PTS-STARTPTS${oLbl}`
          )
        } else {
          origAudioFilters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${targetDur.toFixed(3)},asetpts=PTS-STARTPTS${oLbl}`)
        }
        origAudioLabels.push(oLbl)
      })
      if (hasAnyTransition) {
        if (innerVLabels.length === 1) {
          packVideoLabels.push(innerVLabels[0])
        } else {
          const pLbl = `[pkv_${pack.idx}]`
          filters.push(`${innerVLabels.join('')}concat=n=${innerVLabels.length}:v=1:a=0,format=yuv420p,settb=AVTB${pLbl}`)
          packVideoLabels.push(pLbl)
        }
      }
    } else {
      const vIn = inputCounter++
      inputs.push('-i', pack.clip)
      const trimDur = pack.packDur + extraDur
      const padBuf = Math.max(0.2, trimDur - pack.clipDur + 0.25)
      const vLbl = `[vp${pack.idx}]`
      filters.push(
        `[${vIn}:v]fps=${fps},scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase,crop=${dims.width}:${dims.height},setsar=1,tpad=stop_mode=clone:stop_duration=${padBuf.toFixed(3)},trim=0:${trimDur.toFixed(3)},setpts=PTS-STARTPTS${xfadeNorm}${vLbl}`
      )
      vLabels.push(vLbl)
      packVideoLabels.push(vLbl)

      const oLbl = `[orig_p${pack.idx}]`
      if (pack.keepOriginalAudio && pack.clipHasAudio) {
        hasAnyOrigAudio = true
        origAudioFilters.push(
          `[${vIn}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${pack.packDur.toFixed(3)},asetpts=PTS-STARTPTS${oLbl}`
        )
      } else {
        origAudioFilters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${pack.packDur.toFixed(3)},asetpts=PTS-STARTPTS${oLbl}`)
      }
      origAudioLabels.push(oLbl)
    }

    if (driveMode !== 'music-first') {
      for (const item of pack.shots) {
        const aLbl = `[vo_${voCounter++}]`
        if (item.vo) {
          hasAnyVo = true
          const aIn = inputCounter++
          inputs.push('-i', item.vo)
          const delayMs = Math.round(padBefore * 1000)
          filters.push(
            `[${aIn}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${delayMs}|${delayMs},apad,atrim=0:${item.slotDur.toFixed(3)},asetpts=PTS-STARTPTS${aLbl}`
          )
        } else {
          filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${item.slotDur.toFixed(3)},asetpts=PTS-STARTPTS${aLbl}`)
        }
        voLabels.push(aLbl)
      }
    }
  }

  let masterMusicIdx = -1
  if (masterMusicPath) {
    masterMusicIdx = inputCounter++
    inputs.push('-i', masterMusicPath)
  }

  let bgmIdx = -1
  if (bgmPath && driveMode !== 'music-first') {
    bgmIdx = inputCounter++
    inputs.push('-stream_loop', '-1', '-i', bgmPath)
  }

  // Pluggable endingEffect
  const ending = sb.endingEffect || { type: 'none' }
  const endingType = ending.type || 'none'
  const endingDur = Number(ending.durationSec ?? (endingType === 'iris-out' ? 2.4 : 1.2))
  const endingStart = Math.max(0, totalDur - endingDur)
  const endingSfxAbs = ending.sfxPath ? resolve(baseDir, ending.sfxPath) : null
  let endingSfxIdx = -1
  if (endingType !== 'none' && endingSfxAbs && existsSync(endingSfxAbs)) {
    endingSfxIdx = inputCounter++
    inputs.push('-i', endingSfxAbs)
  }

  // Video concat / xfade + subtitles + ending effect
  const hasEndVideoEffect = endingType === 'fade-out' || (endingType === 'iris-out' && totalDur >= endingDur + 0.5)
  const vAfterSubLbl = hasEndVideoEffect ? '[vpre_end]' : '[vout]'
  const vConcatLbl = enableSubtitles && assEvents.length > 0 ? '[vcat]' : vAfterSubLbl

  if (hasAnyTransition && packVideoLabels.length > 1) {
    let curLbl = packVideoLabels[0]
    let cumDur = resolvedPacks[0].packDur
    for (let i = 0; i < packVideoLabels.length - 1; i++) {
      const nextLbl = packVideoLabels[i + 1]
      const outLbl = i === packVideoLabels.length - 2 ? vConcatLbl : `[xf_${i}]`
      const tr = packTransitions[i]
      if (tr) {
        filters.push(
          `${curLbl}${nextLbl}xfade=transition=${tr.type}:duration=${tr.durationSec.toFixed(3)}:offset=${cumDur.toFixed(3)},format=yuv420p,settb=AVTB${outLbl}`
        )
      } else {
        filters.push(`${curLbl}${nextLbl}concat=n=2:v=1:a=0,format=yuv420p,settb=AVTB${outLbl}`)
      }
      curLbl = outLbl
      cumDur = Number((cumDur + resolvedPacks[i + 1].packDur).toFixed(3))
    }
  } else if (vLabels.length === 1) {
    filters.push(`${vLabels[0]}setpts=PTS-STARTPTS${vConcatLbl}`)
  } else {
    filters.push(`${vLabels.join('')}concat=n=${vLabels.length}:v=1:a=0${vConcatLbl}`)
  }

  if (enableSubtitles && assEvents.length > 0) {
    const escapedAss = escapeAssFilterPath(assPath)
    filters.push(`${vConcatLbl}ass='${escapedAss}'${vAfterSubLbl}`)
  }

  if (endingType === 'fade-out') {
    filters.push(`${vAfterSubLbl}fade=t=out:st=${endingStart.toFixed(3)}:d=${endingDur.toFixed(3)}[vout]`)
  } else if (endingType === 'iris-out' && totalDur >= endingDur + 0.5) {
    const maskW = Math.round(dims.width / 4)
    const maskH = Math.round(dims.height / 4)
    const cx = Math.round(maskW * Number(ending.cx ?? 0.5))
    const cy = Math.round(maskH * Number(ending.cy ?? 0.45))
    const maxR = Math.ceil(Math.hypot(maskW, maskH) * 0.65)
    const holdR = Math.round(Math.min(maskW, maskH) * 0.25)
    const tShrink = Number((endingDur * 0.35).toFixed(3))
    const tHoldEnd = Number((endingDur * 0.81).toFixed(3))
    const tClose = Math.max(0.1, endingDur - tHoldEnd)
    const shrinkSlope = ((maxR - holdR) / tShrink).toFixed(2)
    const alphaExpr = `clip((hypot(X-${cx}\\,Y-${cy})-if(lt(T\\,${tShrink})\\,${maxR}-${shrinkSlope}*T\\,if(lt(T\\,${tHoldEnd})\\,${holdR}\\,max(0\\,${holdR}*(${endingDur.toFixed(3)}-T)/${tClose.toFixed(3)}))))*64\\,0\\,255)`
    filters.push(
      `color=c=black:s=${maskW}x${maskH}:d=${endingDur.toFixed(3)}:r=${fps},format=rgba,` +
      `geq=r=0:g=0:b=0:a='${alphaExpr}',scale=${dims.width}:${dims.height}:flags=bilinear,` +
      `setpts=PTS+${endingStart.toFixed(3)}/TB[iris_mask];` +
      `${vAfterSubLbl}[iris_mask]overlay=0:0:enable='gte(t,${endingStart.toFixed(3)})':eof_action=pass[vout]`
    )
  }

  // Only attach original-audio filter branches if at least one pack/shot keeps original audio
  if (hasAnyOrigAudio) {
    filters.push(...origAudioFilters)
  }

  // Audio graph by audioDriveMode
  let mixBaseLbl = '[a_base]'
  if (driveMode === 'music-first') {
    const masterVol = Number(sb.audio?.masterVolume ?? 1.0)
    const firstShot = resolvedPacks[0]?.shots?.[0]?.shot
    const musicOrigin = Number.isFinite(firstShot?.musicStartSec) ? Math.max(0, firstShot.musicStartSec) : 0
    filters.push(
      `[${masterMusicIdx}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=start=${musicOrigin.toFixed(3)}:duration=${totalDur.toFixed(3)},asetpts=PTS-STARTPTS,volume=${masterVol.toFixed(2)}[a_master]`
    )
    if (hasAnyOrigAudio) {
      const origCat = origAudioLabels.length === 1
        ? `${origAudioLabels[0]}volume=0.35[a_orig]`
        : `${origAudioLabels.join('')}concat=n=${origAudioLabels.length}:v=0:a=1,volume=0.35[a_orig]`
      filters.push(origCat)
      filters.push(`[a_master][a_orig]amix=inputs=2:duration=first:dropout_transition=2,volume=1.4${mixBaseLbl}`)
    } else {
      filters.push(`[a_master]acopy${mixBaseLbl}`)
    }
  } else {
    // dialogue-first or visual-first
    if (voLabels.length === 1) {
      filters.push(`${voLabels[0]}volume=1.0[vo_all]`)
    } else {
      filters.push(`${voLabels.join('')}concat=n=${voLabels.length}:v=0:a=1,volume=1.0[vo_all]`)
    }

    const mixInputs = ['[vo_all]']
    if (hasAnyOrigAudio) {
      const origGain = driveMode === 'visual-first' ? 0.65 : 0.30
      const origCat = origAudioLabels.length === 1
        ? `${origAudioLabels[0]}volume=${origGain}[a_orig]`
        : `${origAudioLabels.join('')}concat=n=${origAudioLabels.length}:v=0:a=1,volume=${origGain}[a_orig]`
      filters.push(origCat)
      mixInputs.push('[a_orig]')
    }

    if (bgmIdx >= 0) {
      const fadeOutSt = Math.max(0, totalDur - 1.5).toFixed(2)
      filters.push(
        `[${bgmIdx}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${totalDur.toFixed(3)},volume=${bgmVol.toFixed(2)},afade=t=in:st=0:d=1.0,afade=t=out:st=${fadeOutSt}:d=1.5[bgm_raw]`
      )
      if (duckBgm && hasAnyVo) {
        filters.push(`[vo_all]asplit=2[vo_main][vo_sc];[bgm_raw][vo_sc]sidechaincompress=threshold=0.03:ratio=6:attack=25:release=350[bgm_ducked]`)
        mixInputs[0] = '[vo_main]'
        mixInputs.push('[bgm_ducked]')
      } else {
        mixInputs.push('[bgm_raw]')
      }
    }

    if (mixInputs.length === 1) {
      filters.push(`${mixInputs[0]}acopy${mixBaseLbl}`)
    } else {
      filters.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=2,volume=${(mixInputs.length * 0.75).toFixed(2)}${mixBaseLbl}`)
    }
  }

  // Optional ending SFX + fade-out + alimiter safety
  let preLimitLbl = mixBaseLbl
  if (endingSfxIdx >= 0) {
    const sfxOffset = Number(ending.sfxOffsetFromTailSec ?? 1.05)
    const sfxDelayMs = Math.max(0, Math.round((endingStart + sfxOffset) * 1000))
    filters.push(
      `[${endingSfxIdx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.85,adelay=${sfxDelayMs}|${sfxDelayMs}[end_sfx];` +
      `${mixBaseLbl}[end_sfx]amix=inputs=2:duration=first:dropout_transition=2,volume=1.35[a_with_sfx]`
    )
    preLimitLbl = '[a_with_sfx]'
  }

  const audioFade = endingType === 'fade-out' ? `,afade=t=out:st=${endingStart.toFixed(3)}:d=${endingDur.toFixed(3)}` : ''
  filters.push(`${preLimitLbl}alimiter=limit=0.95:attack=5:release=50${audioFade}[aout]`)

  const ffArgs = [
    '-hide_banner', '-loglevel', 'error', '-y',
    ...inputs,
    '-filter_complex', filters.join(';'),
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-pix_fmt', 'yuv420p',
    '-crf', String(opts.crf),
    '-preset', 'medium',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-movflags', '+faststart',
    outPath,
  ]

  execFileSync(ffmpeg, ffArgs, { stdio: 'inherit' })

  const outBytes = statSync(outPath).size
  console.log(
    JSON.stringify(
      {
        output: outPath,
        aspectRatio,
        resolution: `${dims.width}x${dims.height}`,
        audioDriveMode: driveMode,
        endingEffect: endingType,
        subtitlesBurned: enableSubtitles && assEvents.length > 0,
        subtitlesSrt: enableSubtitles && assEvents.length > 0 ? srtPath : null,
        sizeMB: Number((outBytes / (1024 * 1024)).toFixed(2)),
        durationSec: totalDur,
        packs: resolvedPacks.length,
        totalShots: resolvedPacks.reduce((acc, p) => acc + p.shots.length, 0),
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
