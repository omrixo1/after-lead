/**
 * Garde-fou TS : fixtures / seeds de test uniquement sur DB locale *_test.
 * Refuse explicitement tout host Supabase / pooler de production.
 */
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])

const PROD_SUPABASE_HOST_MARKERS = [
  'supabase.co',
  'supabase.com',
  'pooler.supabase',
  'aws-0-',
  'aws-1-',
]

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

export function isProdSupabaseHost(host: string): boolean {
  if (!host || host === '(unset)' || host === '(invalid)') return false
  return PROD_SUPABASE_HOST_MARKERS.some((m) => host.includes(m))
}

export function assertTestDatabase(
  databaseUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  opts?: { label?: string },
): { host: string; database: string } {
  const label = opts?.label || 'écriture test'
  const info = parseDb(databaseUrl)

  if (isProdSupabaseHost(info.host)) {
    throw new Error(
      `REFUS (${label}) : DATABASE_URL pointe vers Supabase production ` +
        `(host=${info.host}, database=${info.database}). ` +
        `Les tests Jest/e2e ne doivent JAMAIS toucher la DB prod. ` +
        `Pointez vers Postgres local : postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test ` +
        `(voir backend/README.md « Tests » / npm run db:test-setup).`,
    )
  }

  const okHost = isLocalHost(info.host)
  const okName = info.database.endsWith('_test')
  if (okHost && okName) return info

  throw new Error(
    `REFUS (${label}) : host=${info.host} database=${info.database}. ` +
      `Attendu localhost/127.0.0.1 et un nom de base se terminant par _test ` +
      `(ex. afterlead_test). Jamais Supabase / afterlead prod.`,
  )
}

/**
 * Seeds that write workspace settings (wmsEnabled, reservationMode, …) of a *named* tenant:
 * refuse unless the database host is local. Never Supabase / prod.
 */
export function assertLocalDatabaseHost(
  label: string,
  databaseUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
): void {
  const info = parseDb(databaseUrl)
  if (isProdSupabaseHost(info.host)) {
    throw new Error(
      `REFUS (${label}) : host=${info.host} est Supabase production. ` +
        `Ce script n'écrit que sur une base locale.`,
    )
  }
  if (isLocalHost(info.host)) return
  throw new Error(
    `REFUS (${label}) : host=${info.host}. Ce script écrit les paramètres d'un tenant nommé ` +
      `et ne tourne que sur une base locale. Jamais Supabase / prod.`,
  )
}
