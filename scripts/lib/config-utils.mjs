import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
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

export function resolveSeries(seriesArg) {
  if (!seriesArg) return null

  // 1. Direct file or directory path (absolute or relative to cwd)
  const directPath = resolve(process.cwd(), seriesArg)
  if (existsSync(directPath)) {
    const stat = statSync(directPath)
    if (stat.isFile()) {
      const seriesDir = dirname(directPath)
      return {
        name: basename(seriesDir),
        dir: seriesDir,
        biblePath: directPath,
        bible: loadJson(directPath),
      }
    }
    if (stat.isDirectory()) {
      const biblePath = resolve(directPath, 'series-bible.json')
      if (!existsSync(biblePath)) {
        throw new Error(`Series directory exists but is missing series-bible.json: ${biblePath}`)
      }
      return {
        name: basename(directPath),
        dir: directPath,
        biblePath,
        bible: loadJson(biblePath),
      }
    }
  }

  // 2. Short name resolved under process.env.LIBTV_SERIES_DIR
  const envRoot = process.env.LIBTV_SERIES_DIR
  if (envRoot) {
    const seriesDir = resolve(envRoot, seriesArg)
    const biblePath = resolve(seriesDir, 'series-bible.json')
    if (existsSync(biblePath)) {
      return {
        name: seriesArg,
        dir: seriesDir,
        biblePath,
        bible: loadJson(biblePath),
      }
    }
  }

  throw new Error(
    `Series "${seriesArg}" not found. Pass an external directory/file path (e.g. --series /path/to/my-series) or set LIBTV_SERIES_DIR pointing to your external series root.`
  )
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
