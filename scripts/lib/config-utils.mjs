import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIB_DIR = dirname(fileURLToPath(import.meta.url))
export const SKILL_DIR = resolve(LIB_DIR, '../..')

export function loadJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''))
}

export function resolveFfmpeg() {
  const candidates = [process.env.FFMPEG_PATH, 'ffmpeg'].filter(Boolean)
  for (const candidate of candidates) {
    if (candidate !== 'ffmpeg' && !existsSync(candidate)) continue
    try {
      execFileSync(candidate, ['-version'], { stdio: 'ignore' })
      return candidate
    } catch {
      // try next candidate
    }
  }
  throw new Error(
    'FFmpeg not found. Install FFmpeg and add it to PATH (e.g. `winget install Gyan.FFmpeg` / `brew install ffmpeg`), or set the FFMPEG_PATH environment variable.'
  )
}

export function probeDurationSec(ffmpeg, filePath) {
  if (!existsSync(filePath)) {
    throw new Error(`Media file not found for duration probe: ${filePath}`)
  }
  let stderr = ''
  try {
    execFileSync(ffmpeg, ['-i', filePath], { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (err) {
    stderr = err.stderr ? err.stderr.toString('utf8') : ''
  }
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) {
    throw new Error(`Could not probe media duration for ${filePath}`)
  }
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

export function resolvePreset(skillDir, genre) {
  if (!genre) return null
  const presetPath = resolve(skillDir, 'presets', `${genre}.json`)
  if (!existsSync(presetPath)) return null
  return loadJson(presetPath)
}

export function resolveSeries(skillDir, seriesName) {
  if (!seriesName) return null
  const seriesDir = resolve(skillDir, 'series', seriesName)
  const biblePath = resolve(seriesDir, 'series-bible.json')
  if (!existsSync(biblePath)) {
    throw new Error(`Series "${seriesName}" not found: expected ${biblePath}`)
  }
  return {
    name: seriesName,
    dir: seriesDir,
    biblePath,
    bible: loadJson(biblePath),
  }
}

const CATEGORY_MAP = {
  image: 'imageModels',
  video: 'videoModels',
  tts: 'ttsModels',
  music: 'musicModels',
}

export function resolveModels(skillDir, storyboard = {}, cliOverrides = {}) {
  const registryPath = resolve(skillDir, 'config', 'models.json')
  if (!existsSync(registryPath)) {
    throw new Error(`Model registry not found: ${registryPath}`)
  }
  const registry = loadJson(registryPath)
  const preset = resolvePreset(skillDir, storyboard?.genre)

  const defaults = registry.defaults || {}
  const presetModels = preset?.models || {}
  const sbModels = storyboard?.models || {}
  const cli = cliOverrides || {}

  const resolved = {}
  for (const [role, section] of Object.entries(CATEGORY_MAP)) {
    const key = cli[role] || sbModels[role] || presetModels[role] || defaults[role]
    if (!key) {
      throw new Error(`No model configured for role "${role}" in models.json#defaults`)
    }
    const entry = registry[section]?.[key]
    if (!entry) {
      throw new Error(`Unknown ${role} model "${key}". Check ${registryPath}#${section}.`)
    }
    resolved[role] = {
      key,
      libtvModel: entry.libtvModel,
      nodeType: entry.nodeType,
      isTemplate: Boolean(entry.isTemplate),
      extraParams: { ...(entry.extraParams || {}) },
      capabilities: { ...(entry.capabilities || {}) },
    }
  }
  return resolved
}

export function getCanvasDimensions(aspectRatio = '16:9') {
  if (aspectRatio === '9:16') return { width: 1080, height: 1920, defaultFontSize: 52, defaultMarginV: 160 }
  if (aspectRatio === '1:1') return { width: 1080, height: 1080, defaultFontSize: 54, defaultMarginV: 90 }
  return { width: 1920, height: 1080, defaultFontSize: 60, defaultMarginV: 60 }
}
