#!/usr/bin/env node
/**
 * Universal Script Review & Consolidated Plan Exporter (Human Gate 1).
 *
 * Adapts dynamically to dialogue-first, music-first, and visual-first projects.
 * Maps speakers from storyboard.json#characters[] and reads optional genre
 * reviewChecklist from presets/<genre>.json.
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

function cleanCell(text) {
  return String(text || '-').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').trim() || '-'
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
    console.log(`export-script-review.mjs — Export formatted script-review.md & consolidated plan.md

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
    `- **题材**：\`${sb.genre || 'generic'}\` · **画幅**：\`${sb.aspectRatio || '16:9'}\` · **音频驱动**：\`${driveMode}\` · **目标时长**：${sb.targetDurationSec || '-'}s`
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
    const pDurLabel = Number.isFinite(pack.packDurationSec)
      ? `实测 ${pack.packDurationSec}s`
      : Number.isFinite(pack.videoDurationSec)
        ? `目标 ${pack.videoDurationSec}s`
        : `${pShots.length} 镜`
    const continuityTag = pack.continuityFromPrevTail ? ' · 承接上包尾帧' : ''
    lines.push(`## ${pack.id} · ${pack.title || 'Untitled Pack'}（${pShots.length} 镜 · ${pDurLabel}${continuityTag}）`)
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
    '3. **LibTV 生成与质检（Phase III-B）**：通过 `libtv-runner.mjs` 上传锚点、执行首帧/尾帧承接与视频生成，并用 `inspect-clips.py` 出网格图质检。',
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
