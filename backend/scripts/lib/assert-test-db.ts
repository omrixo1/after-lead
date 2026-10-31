/**
 * Garde-fou TS : fixtures / seeds de test uniquement sur DB locale *_test.
 */
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])

export function parseDb(url: string | undefined): { host: string; database: string } {
  if (!url) return { host: '(unset)', database: '(unset)' }
  try {
    const u = new URL(url)
    return {
      host: (u.hostname || '').trim().toLowerCase(),
      database: decodeURIComponent((u.pathname || '/').replace(/^\//, '') || ''),
    }
  } catch {
    return { host: '(invalid)', database: '(invalid)' }
  }
}

export function isLocalHost(host: string): boolean {
  return LOCAL.has(host) || host.endsWith('.local')
}

export function assertTestDatabase(
  databaseUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  opts?: { label?: string },
): { host: string; database: string } {
  const label = opts?.label || 'écriture test'
  const info = parseDb(databaseUrl)
  const okHost = isLocalHost(info.host)
  const okName = info.database.endsWith('_test')
  if (okHost && okName) return info

  throw new Error(
    `REFUS (${label}) : host=${info.host} database=${info.database}. ` +
      `Attendu localhost/127.0.0.1 et un nom de base se terminant par _test ` +
      `(ex. afterlead_test). Jamais Supabase / afterlead prod.`,
  )
}
