#!/usr/bin/env node
/**
 * Universal Script Review, Pre-Gate Hard Audit & Consolidated Plan Exporter (Human Gate 1).
 *
 * Adapts dynamically to dialogue-first, music-first, and visual-first projects.
 * Runs automated 5-rule storyboard pre-flight audit (`auditStoryboard`) before Gate 1.
 *
 * Usage:
 *   node export-script-review.mjs --storyboard <storyboard.json> [--out <script-review.md>]
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { loadJson, resolveModels, resolvePreset, SKILL_DIR } from './lib/config-utils.mjs'

function parseArgs(argv) {
  const opts = { storyboard: null, out: null, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`)
      return argv[++i]
    }
    if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--storyboard' || a === '-s') opts.storyboard = next()
    else if (a === '--out' || a === '-o') opts.out = next()
    else throw new Error(`Unknown argument: ${a}`)
  }
  return opts
}

function countChars(text) {
  return (text || '').replace(/[\s，。！？、：；“”‘’（）()!?.,—…~]/g, '').length
}

function countWords(text) {
  return (text || '').trim().split(/\s+/).filter(Boolean).length
}

function cleanCell(text) {
  return String(text || '-').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').trim() || '-'
}

function estimateShotSec(shot, driveMode, language, padBefore, padAfter) {
  if (Number.isFinite(shot.slotDurationSec) && shot.slotDurationSec > 0) {
    return shot.slotDurationSec
  }
  if (driveMode === 'music-first' && Number.isFinite(shot.musicStartSec) && Number.isFinite(shot.musicEndSec) && shot.musicEndSec > shot.musicStartSec) {
    return shot.musicEndSec - shot.musicStartSec
  }
  if (shot.narration) {
    const spoken = language === 'en' ? countWords(shot.narration) / 2.5 : countChars(shot.narration) / 3.3
    const voEst = spoken + padBefore + padAfter
    if (driveMode === 'visual-first' && Number.isFinite(shot.targetDurationSec) && shot.targetDurationSec > 0) {
      return Math.max(shot.targetDurationSec, voEst)
    }
    return voEst
  }
  if (Number.isFinite(shot.targetDurationSec) && shot.targetDurationSec > 0) {
    return shot.targetDurationSec
  }
  return 0
}

function estimatePackSec(pack, driveMode, language, padBefore, padAfter) {
  if (Number.isFinite(pack.packDurationSec) && pack.packDurationSec > 0) {
    return pack.packDurationSec
  }
  const sum = (pack.shots || []).reduce(
    (acc, s) => acc + estimateShotSec(s, driveMode, language, padBefore, padAfter),
    0
  )
  return Number(sum.toFixed(1))
}

function auditStoryboard(sb, resolvedModels) {
  const warnings = []
  const driveMode = sb.audioDriveMode || 'dialogue-first'
  const language = sb.language || 'zh'
  const padBefore = Number(sb.audio?.padBeforeSec ?? 0.15)
  const padAfter = Number(sb.audio?.padAfterSec ?? 0.25)
  const packs = Array.isArray(sb.packs) ? sb.packs : []
  const allShots = packs.flatMap(p => p.shots || [])
  const vidModel = resolvedModels.video
  const vidCaps = vidModel.capabilities || {}

  // 1) Total duration & word budget check
  const estTotalSec = Number(
    packs.reduce((acc, p) => acc + estimatePackSec(p, driveMode, language, padBefore, padAfter), 0).toFixed(1)
  )
  if (driveMode === 'dialogue-first' && Number.isFinite(sb.targetDurationSec) && sb.targetDurationSec > 0 && estTotalSec > 0) {
    const hi = sb.targetDurationSec * 1.15
    const lo = sb.targetDurationSec * 0.8
    if (estTotalSec > hi) {
      warnings.push(
        `[时长超预算] dialogue-first 预估总时长 ~${estTotalSec}s 超出目标 ${sb.targetDurationSec}s 的 115%（上限 ${hi.toFixed(0)}s），建议精简台词。`
      )
    } else if (estTotalSec < lo) {
      warnings.push(
        `[时长偏短] dialogue-first 预估总时长 ~${estTotalSec}s 低于目标 ${sb.targetDurationSec}s 的 80%（下限 ${lo.toFixed(0)}s），建议补充台词或画面停顿。`
      )
    }
  }

  const charIds = new Set((sb.characters || []).map(c => c?.id).filter(Boolean))
  const locIds = new Set((sb.locations || []).map(l => l?.id).filter(Boolean))
  const antiTextRe = /(无文字|禁.*文字|不要.*文字|严禁.*文字|防乱码|无乱码|无水印|no\s+text|zero\s+.*text|no\s+watermark)/i
  const noLipSyncRe = /(不对口型|无口型|不要对口型|不张嘴|no\s+lip[\s-]?sync)/i
  const styleHasAntiText = antiTextRe.test(sb.visualStyle || '')

  let anyAntiTextFound = styleHasAntiText
  let hasAnyAiPack = false
  const musicIntervals = []

  for (const pack of packs) {
    const pShots = pack.shots || []
    const estPackSec = estimatePackSec(pack, driveMode, language, padBefore, padAfter)
    const isLocalPack = pack.source === 'local'
    if (!isLocalPack) hasAnyAiPack = true

    // Transition sanity check (applies to both local and AI packs)
    const tr = pack.transitionToNext
    if (tr && tr.type && tr.type !== 'none') {
      const trDur = Number(tr.durationSec ?? 0)
      if (!Number.isFinite(trDur) || trDur <= 0) {
        warnings.push(`[转场时长无效] ${pack.id}.transitionToNext (${tr.type}) 缺少正数 durationSec。`)
      } else if (trDur > 1.5) {
        warnings.push(`[转场过长] ${pack.id}.transitionToNext.durationSec (${trDur}s) 超过建议上限 1.5s，容易拖慢节奏。`)
      } else if (estPackSec > 0 && trDur > estPackSec / 2) {
        warnings.push(
          `[转场超半包] ${pack.id}.transitionToNext.durationSec (${trDur}s) 超过该包预估时长 (${estPackSec}s) 的一半。`
        )
      }
    }

    if (!isLocalPack) {
      // 2) Video model capability pre-check (AI packs only)
      if (vidCaps.durationMode === 'continuous') {
        const maxSec = Number(vidCaps.maxSec ?? 30)
        if (estPackSec > maxSec) {
          warnings.push(
            `[模型时长超限] ${pack.id} 预估时长 ~${estPackSec}s 超过连续模型 "${vidModel.key}" 的 maxSec (${maxSec}s)，请拆分为更小的分镜包。`
          )
        }
      } else if (vidCaps.durationMode === 'discrete') {
        if (vidCaps.supportsMultiShotPack === false && pShots.length > 1) {
          warnings.push(
            `[模型不支持多镜打包] ${pack.id} 包含 ${pShots.length} 镜，但离散模型 "${vidModel.key}" 的 supportsMultiShotPack=false，请拆为单镜包。`
          )
        }
        const supported = [...(vidCaps.supportedDurations || [])].sort((a, b) => a - b)
        const maxDiscrete = supported.length > 0 ? supported[supported.length - 1] : null
        if (maxDiscrete != null && estPackSec > maxDiscrete) {
          warnings.push(
            `[离散时长超限] ${pack.id} 预估时长 ~${estPackSec}s 超过模型 "${vidModel.key}" 最大档位 (${maxDiscrete}s)，请精简或拆包。`
          )
        }
      }

      // 3) Anti-text & anti-accidental-lip-sync check (AI packs only; local UI footage intentionally shows crisp text)
      const combinedPrompt = `${pack.imagePrompt || ''} ${pack.videoPrompt || ''}`
      if (antiTextRe.test(combinedPrompt)) anyAntiTextFound = true

      const hasSpokenLine = pShots.some(s => Boolean((s.narration || '').trim()))
      const isVoiceoverOnlyPack = charIds.size === 0 || !Array.isArray(pack.useCharacters) || pack.useCharacters.length === 0
      if (hasSpokenLine && isVoiceoverOnlyPack && vidCaps.supportsAudioRef === true) {
        if (!noLipSyncRe.test(pack.videoPrompt || '')) {
          warnings.push(
            `[防误对口型] ${pack.id} 为纯旁白包（无出镜角色锚点）且视频模型 "${vidModel.key}" 支持音频参考（supportsAudioRef=true），但 videoPrompt 未注明「不对口型 / no lip-sync」，可能导致画面人物误张嘴。`
          )
        }
      }
    }

    // 4) Asset reference integrity check
    for (const cid of pack.useCharacters || []) {
      if (!charIds.has(cid)) {
        warnings.push(`[角色引用缺失] ${pack.id}.useCharacters 引用了未在顶层 characters[] 定义的 ID "${cid}"。`)
      }
    }
    for (const lid of pack.useLocations || []) {
      if (!locIds.has(lid)) {
        warnings.push(`[场景引用缺失] ${pack.id}.useLocations 引用了未在顶层 locations[] 定义的 ID "${lid}"。`)
      }
    }

    // 5) Mode-specific timecode checks
    for (const s of pShots) {
      if (driveMode === 'music-first') {
        if (!Number.isFinite(s.musicStartSec) || !Number.isFinite(s.musicEndSec) || s.musicStartSec < 0 || s.musicEndSec <= s.musicStartSec) {
          warnings.push(`[音乐时间码缺失] music-first 模式下 ${s.id} 缺少合法的 musicStartSec/musicEndSec。`)
        } else {
          musicIntervals.push({ id: s.id, start: s.musicStartSec, end: s.musicEndSec })
        }
      } else if (driveMode === 'visual-first') {
        if (!s.audioPath && (!Number.isFinite(s.targetDurationSec) || s.targetDurationSec <= 0)) {
          warnings.push(`[空镜缺时长] visual-first 模式下无 audioPath 的镜头 ${s.id} 缺少正数 targetDurationSec。`)
        }
      }
    }
  }

  if (hasAnyAiPack && !anyAntiTextFound) {
    warnings.push('[防乱码缺失] visualStyle 与各 AI 包 prompt 中均未声明防文字/防乱码约束（如「严禁画面中出现任何文字、字母或水印」）。')
  }

  if (driveMode === 'music-first' && musicIntervals.length > 1) {
    musicIntervals.sort((a, b) => a.start - b.start)
    for (let i = 1; i < musicIntervals.length; i++) {
      const prev = musicIntervals[i - 1]
      const curr = musicIntervals[i]
      if (curr.start < prev.end - 0.01) {
        warnings.push(
          `[音乐区间重叠] ${prev.id} (${prev.start}–${prev.end}s) 与 ${curr.id} (${curr.start}–${curr.end}s) 时间码重叠。`
        )
      }
    }
  }

  return {
    status: warnings.length === 0 ? 'PASS' : 'WARN',
    estTotalSec,
    warnings,
  }
}

function formatTimingCell(shot, driveMode) {
  const parts = []
  if (driveMode === 'music-first' && Number.isFinite(shot.musicStartSec) && Number.isFinite(shot.musicEndSec)) {
    const dur = (shot.musicEndSec - shot.musicStartSec).toFixed(1)
    parts.push(`${shot.musicStartSec.toFixed(1)}–${shot.musicEndSec.toFixed(1)}s (${dur}s)`)
  } else if (Number.isFinite(shot.slotDurationSec)) {
    parts.push(`${shot.slotDurationSec.toFixed(1)}s`)
  } else if (Number.isFinite(shot.targetDurationSec)) {
    parts.push(`${shot.targetDurationSec.toFixed(1)}s`)
  }
  if (shot.narration) {
    parts.push(`${countChars(shot.narration)}字`)
  }
  return parts.length > 0 ? parts.join(' / ') : '-'
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || !opts.storyboard) {
    console.log(`export-script-review.mjs — Export formatted script-review.md, Pre-Gate Audit & plan.md

Usage:
  node export-script-review.mjs --storyboard <storyboard.json> [--out <script-review.md>]
`)
    if (!opts.help) process.exit(1)
    return
  }

  const sbPath = resolve(opts.storyboard)
  if (!existsSync(sbPath)) throw new Error(`storyboard.json not found: ${sbPath}`)
  const sb = loadJson(sbPath)
  const epDir = dirname(sbPath)
  const outPath = opts.out ? resolve(opts.out) : resolve(epDir, 'script-review.md')

  const preset = resolvePreset(SKILL_DIR, sb.genre)
  const resolvedModels = resolveModels(SKILL_DIR, sb)
  const driveMode = sb.audioDriveMode || 'dialogue-first'
  const language = sb.language || 'zh'
  const padBefore = Number(sb.audio?.padBeforeSec ?? 0.15)
  const padAfter = Number(sb.audio?.padAfterSec ?? 0.25)

  const audit = auditStoryboard(sb, resolvedModels)

  const speakerMap = new Map()
  for (const ch of sb.characters || []) {
    if (ch?.id) speakerMap.set(ch.id, ch.name || ch.id)
  }

  const packs = Array.isArray(sb.packs) && sb.packs.length > 0 ? sb.packs : []
  const allShots = packs.flatMap(p => p.shots || [])
  const totalChars = allShots.reduce((acc, s) => acc + countChars(s.narration), 0)

  const lines = []
  lines.push(`# 分镜与台词审核表：${sb.title || sb.projectSlug || 'Untitled'}`)
  lines.push('')
  lines.push(
    `- **题材**：\`${sb.genre || 'generic'}\` · **画幅**：\`${sb.aspectRatio || '16:9'}\` · **音频驱动**：\`${driveMode}\` · **目标时长**：${sb.targetDurationSec || '-'}s（预估 ~${audit.estTotalSec}s）`
  )
  lines.push(
    `- **分镜包**：${packs.length} 个 · **总镜头**：${allShots.length} 镜 · **文本总字数**：${totalChars} 字`
  )
  lines.push(
    `- **修改方式**：直接回复 **「#03 改成：……」「#05 画面改成：……」** 或直接编辑 \`storyboard.json\`，确认后再启动生成（0 积分损耗）。`
  )
  lines.push('')

  let shotNum = 1
  for (const pack of packs) {
    const pShots = pack.shots || []
    let pDurLabel = ''
    if (Number.isFinite(pack.packDurationSec) && pack.packDurationSec > 0) {
      pDurLabel = ` · 实测 ${pack.packDurationSec}s`
    } else if (Number.isFinite(pack.videoDurationSec) && pack.videoDurationSec > 0) {
      pDurLabel = ` · 目标 ${pack.videoDurationSec}s`
    } else {
      const est = estimatePackSec(pack, driveMode, language, padBefore, padAfter)
      if (est > 0) pDurLabel = ` · 预估 ~${est}s`
    }
    const sourceTag = pack.source === 'local' ? ' · 本地素材' : ''
    const tr = pack.transitionToNext
    const trTag = tr && tr.type && tr.type !== 'none' && Number(tr.durationSec) > 0
      ? ` · 转场 ${tr.type} ${tr.durationSec}s`
      : ''
    const continuityTag = pack.continuityFromPrevTail ? ' · 承接上包尾帧' : ''
    lines.push(`## ${pack.id} · ${pack.title || 'Untitled Pack'}（${pShots.length} 镜${pDurLabel}${sourceTag}${trTag}${continuityTag}）`)
    lines.push('')
    lines.push('| 镜号 | 幕次 | 角色 | 台词 / 歌词 | 时长 / 字数 | 语气 / SFX | 画面简述 |')
    lines.push('|---:|---|---|---|---|---|---|')

    for (const s of pShots) {
      const num = `#${String(shotNum++).padStart(2, '0')}`
      const act = cleanCell(s.act || s.shotType || '-')
      const role = s.speaker ? cleanCell(speakerMap.get(s.speaker) || s.speaker) : '空镜/无台词'
      const text = s.narration ? cleanCell(s.narration) : '[无台词]'
      const timing = formatTimingCell(s, driveMode)
      const cues = [s.emotionCue, s.sfxCue ? `SFX: ${s.sfxCue}` : null].filter(Boolean).join(' / ') || '-'
      const visual = cleanCell(s.visualBeat || s.visualSummary || '-')
      lines.push(`| ${num} | ${act} | ${role} | ${text} | ${timing} | ${cleanCell(cues)} | ${visual} |`)
    }
    lines.push('')
  }

  lines.push('---')
  lines.push('### 自动体检报告（Pre-Gate Audit）')
  if (audit.warnings.length === 0) {
    lines.push('- ✅ PASS（0 项警告）')
  } else {
    for (const w of audit.warnings) {
      lines.push(`- ⚠️ WARN：${w}`)
    }
  }
  lines.push('')

  const checklist =
    Array.isArray(preset?.reviewChecklist) && preset.reviewChecklist.length > 0
      ? preset.reviewChecklist
      : [
          '开场前 5 秒是否有明确视觉抓手或情绪钩子，节奏紧凑无拖沓？',
          '每个镜头的画面描述是否具体可拍（主体、景别、动作清晰），且与台词/音乐节拍匹配？',
          '角色、场景锚点与画幅/字幕/片尾配置是否与预期一致？',
        ]

  lines.push('---')
  lines.push('### 人工审核自检清单')
  checklist.forEach((item, idx) => {
    lines.push(`${idx + 1}. ${item}`)
  })
  lines.push('')

  const reviewMd = lines.join('\n')
  writeFileSync(outPath, reviewMd, 'utf8')

  // Write consolidated plan.md alongside storyboard.json
  const planPath = resolve(epDir, 'plan.md')
  const briefPath = resolve(epDir, 'brief.md')
  const factPath = resolve(epDir, 'fact-check.md')
  const briefText = existsSync(briefPath) ? readFileSync(briefPath, 'utf8').trim() : ''
  const factText = existsSync(factPath) ? readFileSync(factPath, 'utf8').trim() : ''

  const planLines = [
    `# 项目制作方案：${sb.title || sb.projectSlug || 'Untitled'}`,
    '',
    `- **项目标识**：\`${sb.projectSlug || 'project'}\``,
    `- **题材与模式**：\`${sb.genre || 'generic'}\` · \`${driveMode}\` · \`${sb.aspectRatio || '16:9'}\` · 目标 ${sb.targetDurationSec || '-'}s`,
    `- **解析模型**：Image=\`${resolvedModels.image.libtvModel}\` | Video=\`${resolvedModels.video.libtvModel}\` (${resolvedModels.video.capabilities.durationMode}) | TTS=\`${resolvedModels.tts.libtvModel}\` | Music=\`${resolvedModels.music.libtvModel}\``,
    `- **字幕与片尾**：subtitles=\`${sb.subtitles?.enabled ? sb.subtitles.mode : 'off'}\` · endingEffect=\`${sb.endingEffect?.type || 'none'}\``,
    '',
  ]

  if (briefText) {
    planLines.push('---', '', briefText, '')
  }
  if (factText) {
    planLines.push('---', '', factText, '')
  }

  planLines.push(
    '---',
    '',
    reviewMd,
    '---',
    '',
    '## 标准执行管线（Gate 1 确认后启动）',
    '',
    '1. **视觉与声音锚点（Phase II）**：生成或复用 `characters[]` 与 `locations[]` 定妆图；如启用 TTS，完成角色参考音色试听。',
    '2. **音频与时长校准（Phase III-A）**：运行 `prepare-audio.mjs` 校准各包时长与 `videoDurationSec`，生成每包音频切片 `packAudioPath`。',
    '3. **首帧审图与 LibTV 生成（Phase III-B）**：先用 `libtv-runner.mjs run-pack --all --keyframes-only` 出首帧审图，确认后再批量生成视频并用 `inspect-clips.py` 出网格图质检。',
    '4. **FFmpeg 最终合成（Phase III-C）**：运行 `assemble-video.mjs` 按画幅与 `audioDriveMode` 混音、烧录字幕（如开启）并应用 `endingEffect`。',
    ''
  )

  writeFileSync(planPath, planLines.join('\n'), 'utf8')

  console.log(
    JSON.stringify(
      {
        scriptReview: outPath,
        plan: planPath,
        genre: sb.genre || 'generic',
        audioDriveMode: driveMode,
        packs: packs.length,
        totalShots: allShots.length,
        totalChars,
        audit,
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
