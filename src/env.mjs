import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

let loaded = false

function parseEnvLine(line) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) return null
  const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed
  const eq = normalized.indexOf('=')
  if (eq <= 0) return null
  const key = normalized.slice(0, eq).trim()
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null
  let value = normalized.slice(eq + 1).trim()
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    const quote = value[0]
    value = value.slice(1, -1)
    if (quote === '"') {
      value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\"/g, '"')
    }
  } else {
    const commentIdx = value.indexOf(' #')
    if (commentIdx >= 0) value = value.slice(0, commentIdx).trim()
  }
  return [key, value]
}

/**
 * Minimal zero-dependency .env loader.
 * Existing process.env values always win over .env file entries.
 * Never logs values so secrets stay strictly protected.
 */
export function loadEnv(customPath) {
  if (loaded && !customPath) return
  const envPath = customPath || fileURLToPath(new URL('../.env', import.meta.url))
  if (!existsSync(envPath)) {
    if (!customPath) loaded = true
    return
  }
  const content = readFileSync(envPath, 'utf8')
  for (const line of content.split(/\r?\n/)) {
    const pair = parseEnvLine(line)
    if (!pair) continue
    const [key, value] = pair
    if (process.env[key] === undefined) {
      process.env[key] = value
    }
  }
  if (!customPath) loaded = true
}

loadEnv()
