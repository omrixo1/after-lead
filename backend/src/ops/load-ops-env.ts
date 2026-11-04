import { existsSync } from 'fs'
import { resolve } from 'path'

/**
 * Soft-load backend/.env for local runs. Prod containers already inject env via compose.
 * Never throws if dotenv is absent (pruned in production image).
 */
export function loadOpsEnv(): void {
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), 'backend/.env'),
    resolve(__dirname, '../../.env'),
  ]

  let configFn: ((opts: { path: string; override?: boolean }) => unknown) | null = null
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('dotenv') as { config?: (opts: { path: string; override?: boolean }) => unknown }
    configFn = typeof mod?.config === 'function' ? mod.config.bind(mod) : null
  } catch {
    return
  }
  if (!configFn) return

  for (const path of candidates) {
    if (existsSync(path)) {
      configFn({ path, override: false })
      return
    }
  }
}
