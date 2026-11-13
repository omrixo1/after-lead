export type DbMode = 'local' | 'supabase_session' | 'supabase_transaction' | 'other'

export type SupabaseActiveTarget = 'local' | 'prod' | 'dev' | 'unknown'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])

/**
 * Nest runtime URL.
 * - Local / prod session preference: PRISMA_USE_DIRECT_URL≠0 → DIRECT_URL
 * - Local Supabase switch sets PRISMA_USE_DIRECT_URL=0 so Nest uses DATABASE_URL
 *   (transaction pooler :6543 + pgbouncer). DIRECT_URL stays for migrate only.
 */
export function resolveRuntimeDatabaseUrl(): string | undefined {
  const preferDirect = process.env.PRISMA_USE_DIRECT_URL !== '0'
  const direct = process.env.DIRECT_URL?.trim()
  const pooled = process.env.DATABASE_URL?.trim()
  if (preferDirect && direct) return direct
  return pooled || direct
}

export function parseDatabaseUrl(url: string | undefined): {
  host: string
  port: string
  database: string
  pgbouncer: boolean
  username: string
} {
  if (!url) {
    return {
      host: '(unset)',
      port: '?',
      database: '(unset)',
      pgbouncer: false,
      username: '',
    }
  }
  try {
    const u = new URL(url)
    return {
      host: u.hostname,
      port: u.port || '5432',
      database: decodeURIComponent((u.pathname || '/').replace(/^\//, '') || '(unset)'),
      pgbouncer: /(?:^|[?&])pgbouncer=true(?:&|$)/i.test(url),
      username: decodeURIComponent(u.username || ''),
    }
  } catch {
    return {
      host: '(invalid)',
      port: '?',
      database: '(invalid)',
      pgbouncer: false,
      username: '',
    }
  }
}

/** Supabase project ref from pooler user `postgres.<ref>` or `db.<ref>.supabase.co`. */
export function extractSupabaseProjectRef(url: string | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const user = decodeURIComponent(u.username || '')
    const dot = user.indexOf('.')
    if (dot > 0 && dot < user.length - 1) return user.slice(dot + 1)
    const host = u.hostname
    const m = /^db\.([a-z0-9]+)\.supabase\.(co|com)$/i.exec(host)
    if (m) return m[1]
    return null
  } catch {
    return null
  }
}

export function resolveSupabaseActiveTarget(): SupabaseActiveTarget {
  const raw = (process.env.SUPABASE_ACTIVE_TARGET ?? '').trim().toLowerCase()
  if (raw === 'local' || raw === 'prod' || raw === 'dev') return raw
  return 'unknown'
}

export function isLocalDbHost(host: string): boolean {
  const h = host.trim().toLowerCase()
  return LOCAL_HOSTS.has(h) || h.endsWith('.local')
}

export function describeDatabaseMode(url: string | undefined): {
  mode: DbMode
  host: string
  port: string
  database: string
  pgbouncer: boolean
} {
  const parsed = parseDatabaseUrl(url)
  let mode: DbMode = 'other'
  if (isLocalDbHost(parsed.host)) mode = 'local'
  else if (/supabase\.com|supabase\.co|pooler\.supabase/i.test(parsed.host)) {
    mode =
      parsed.pgbouncer || parsed.port === '6543' ? 'supabase_transaction' : 'supabase_session'
  }
  return { mode, ...parsed }
}

/** Prod Nest should use transaction pooler :6543 — :5432 is migrate/backup only. */
export function shouldWarnProdRuntimeOnSessionPort(
  nodeEnv: string | undefined,
  runtimeUrl: string | undefined,
): boolean {
  if ((nodeEnv || 'development').toLowerCase() !== 'production') return false
  return parseDatabaseUrl(runtimeUrl).port === '5432'
}

/**
 * Dev/test : refuse une DB distante sauf ALLOW_REMOTE_DB=1.
 * Production : autorise (Supabase VPS).
 */
export function assertDevDatabaseAllowed(url: string | undefined): void {
  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase()
  if (nodeEnv === 'production') return
  if (process.env.ALLOW_REMOTE_DB === '1') return

  const info = describeDatabaseMode(url)
  if (!isLocalDbHost(info.host)) {
    throw new Error(
      `Refus de démarrer (NODE_ENV=${nodeEnv}) : DB host="${info.host}" n’est pas localhost. ` +
        `Dev = Postgres local uniquement. Pour forcer une DB distante : ALLOW_REMOTE_DB=1. ` +
        `URLs Supabase → backend/.env.supabase (jamais chargé automatiquement).`,
    )
  }
}

export const TEST_SCHEMA = 'test'
export const TEST_ROLE = 'afterlead_test'

/** Postgres schema targeted by a Prisma URL (`?schema=`, default `public`). */
export function databaseSchema(url: string | undefined): string {
  if (!url) return 'public'
  try {
    return new URL(url).searchParams.get('schema') || 'public'
  } catch {
    return '(invalid)'
  }
}

/** Role name without the Supabase `.<project-ref>` suffix. */
export function databaseRole(url: string | undefined): string {
  return parseDatabaseUrl(url).username.split('.')[0] ?? ''
}

/**
 * Jest / test writes: schema `test` only, never `public`. Remote URLs must use the
 * `afterlead_test` role (a shared role's `SET search_path` leaks to prod through the
 * transaction pooler) and a small connection_limit. Mirrors scripts/lib/assert-test-db.cjs.
 */
export function assertTestDatabaseUrl(url: string | undefined): void {
  const info = parseDatabaseUrl(url)
  const schema = databaseSchema(url)
  const role = databaseRole(url)
  const where = `host=${info.host} schema=${schema} role=${role || '(none)'}`
  if (schema !== TEST_SCHEMA) {
    throw new Error(`Tests refused: target schema must be "${TEST_SCHEMA}", never "public" (${where}).`)
  }
  if (isLocalDbHost(info.host)) return
  if (role !== TEST_ROLE) {
    throw new Error(`Tests refused: remote test connections must use the role "${TEST_ROLE}" (${where}).`)
  }
  if (info.port === '6543' && !info.pgbouncer) {
    throw new Error(`Tests refused: transaction pooler URL needs pgbouncer=true (${where}).`)
  }
  // Transaction pooler shares server connections; session pooler is 1:1 (role capped at 5).
  const max = info.port === '6543' ? 2 : 1
  const limit = Number(new URL(url!).searchParams.get('connection_limit') || 0)
  if (!limit || limit > max) {
    throw new Error(`Tests refused: connection_limit must be set and <= ${max} on port ${info.port} (${where}).`)
  }
}

/** Test-only: a remote test DB adds a network round trip to every query. */
export function isRemoteTestDatabase(url: string | undefined = process.env.DATABASE_URL): boolean {
  return !isLocalDbHost(parseDatabaseUrl(url).host)
}
