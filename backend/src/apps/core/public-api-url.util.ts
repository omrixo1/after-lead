import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

export function normalizePublicApiBase(raw: string) {
  return raw.trim().replace(/\/$/, '')
}

export function hostnameOfUrl(base: string): string {
  try {
    return new URL(base).hostname
  } catch {
    return ''
  }
}

export function quickTunnelBlockReason(
  base: string,
  allowQuickTunnel: boolean,
): string | null {
  if (!allowQuickTunnel && /\.trycloudflare\.com$/i.test(hostnameOfUrl(base))) {
    return (
      `PUBLIC_API_URL refuse *.trycloudflare.com (deprecated quick tunnel): ${base}. ` +
      `Use the named tunnel (api-dev.afterlead.io) or set ALLOW_QUICK_TUNNEL=1 explicitly.`
    )
  }
  return null
}

/** Lit PUBLIC_API_URL directement depuis backend/.env (ignore process.env). */
export function readPublicApiUrlFromEnvFile(): string | null {
  const candidates = [
    join(__dirname, '..', '..', '.env'),
    join(process.cwd(), '.env'),
    join(process.cwd(), 'backend', '.env'),
  ]
  for (const path of candidates) {
    if (!existsSync(path)) continue
    try {
      const text = readFileSync(path, 'utf8')
      const m = text.match(/^PUBLIC_API_URL\s*=\s*(.+)$/m)
      if (!m) continue
      let v = m[1].trim()
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1)
      }
      return v.trim() || null
    } catch {
      /* try next */
    }
  }
  return null
}
