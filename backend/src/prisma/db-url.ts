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
    if (user.startsWith('postgres.') && user.length > 'postgres.'.length) {
      return user.slice('postgres.'.length)
    }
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

/**
 * Dev-only default for interactive transactions (`PRISMA_TX_TIMEOUT_MS`), for a local API on a
 * remote DB. Production always keeps Prisma's 5 s default.
 */
export function devTransactionOptions(
  nodeEnv: string | undefined,
  raw: string | undefined,
): { timeout: number; maxWait: number } | undefined {
  if ((nodeEnv || 'development').toLowerCase() === 'production') return undefined
  const ms = Number(raw)
  if (!raw?.trim() || !Number.isFinite(ms) || ms <= 0) return undefined
  return { timeout: Math.floor(ms), maxWait: Math.min(Math.floor(ms), 15_000) }
}

/** Prod Nest should use transaction pooler :6543 — :5432 is migrate/backup only. */
export function shouldWarnProdRuntimeOnSessionPort(
  nodeEnv: string | undefined,
  runtimeUrl: string | undefined,
): boolean {
  if ((nodeEnv || 'development').toLowerCase() !== 'production') return false
  return parseDatabaseUrl(runtimeUrl).port === '5432'
}

export type PrismaPoolParams = {
  /** Prisma client pool size against PgBouncer (keep small; default 10). */
  connectionLimit: number
  /** Seconds to wait for a free Prisma pool slot (default 10). */
  poolTimeoutSec: number
  /** Shown in pg_stat_activity.application_name. */
  applicationName?: string
  /** Force pgbouncer=true (transaction pooler). */
  pgbouncer?: boolean
  /**
   * Seconds a query may wait on its socket. Without it a socket that died silently
   * (laptop sleep, NAT / pooler IP change) hangs its query forever and never returns
   * the slot → the whole pool times out (P2024). Kept unless the URL sets one.
   */
  socketTimeoutSec?: number
  /**
   * Seconds to wait when opening a new connection (Prisma default 5). A dead pooler route
   * (laptop wake, NAT change) otherwise fails with "Can't reach database server" too fast;
   * kept unless the URL sets one.
   */
  connectTimeoutSec?: number
}

/**
 * Ensure Prisma URL carries pooler-safe params. Idempotent — overwrites limit/timeout.
 * Never logs the URL (may contain credentials).
 */
export function withPrismaPoolParams(url: string, params: PrismaPoolParams): string {
  const u = new URL(url)
  const limit = Math.max(1, Math.min(Math.floor(params.connectionLimit), 30))
  const timeout = Math.max(1, Math.min(Math.floor(params.poolTimeoutSec), 60))
  u.searchParams.set('connection_limit', String(limit))
  u.searchParams.set('pool_timeout', String(timeout))
  if (params.pgbouncer) u.searchParams.set('pgbouncer', 'true')
  if (params.socketTimeoutSec && !u.searchParams.get('socket_timeout')) {
    u.searchParams.set('socket_timeout', String(Math.max(5, Math.min(Math.floor(params.socketTimeoutSec), 600))))
  }
  if (params.connectTimeoutSec && !u.searchParams.get('connect_timeout')) {
    u.searchParams.set('connect_timeout', String(Math.max(1, Math.min(Math.floor(params.connectTimeoutSec), 120))))
  }
  if (params.applicationName?.trim()) {
    u.searchParams.set('application_name', params.applicationName.trim().slice(0, 63))
  }
  return u.toString()
}

export function readConnectionLimit(url: string | undefined): number | null {
  if (!url) return null
  try {
    const n = Number(new URL(url).searchParams.get('connection_limit'))
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/** Prisma HTTP pool after `ensurePoolParams` (prod transaction pooler floor 20, cap 30). */
export function readEffectiveRuntimeConnectionLimit(url: string | undefined): number | null {
  const existing = readConnectionLimit(url)
  if (!url) return existing
  const info = describeDatabaseMode(url)
  if (info.mode === 'local') return existing
  const prod = (process.env.NODE_ENV || '').toLowerCase() === 'production'
  const floor = prod ? 20 : 10
  if (info.mode === 'supabase_transaction' || info.pgbouncer) {
    return Math.min(30, Math.max(existing ?? floor, floor))
  }
  return existing
}

const DB_UNAVAILABLE_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024'])
const DB_UNAVAILABLE_MESSAGE =
  /Can't reach database server|Server has closed the connection|Timed out fetching a new connection|Connection (terminated|reset|refused)|socket timeout|ECONNRESET|ECONNREFUSED|ETIMEDOUT/i

/**
 * The database could not be reached (down, pooler unreachable, pool exhausted,
 * connection dropped). Not a bad query, not a missing row: the request may succeed
 * on retry, so it maps to 503 — never to 401 / 404.
 */
export function isDbUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const name = (err as { name?: unknown }).name
  if (name === 'PrismaClientInitializationError') return true
  const code = 'code' in err ? String((err as { code: unknown }).code) : ''
  if (DB_UNAVAILABLE_CODES.has(code)) return true
  const errorCode = 'errorCode' in err ? String((err as { errorCode: unknown }).errorCode) : ''
  if (DB_UNAVAILABLE_CODES.has(errorCode)) return true
  const prismaError = typeof name === 'string' && name.startsWith('PrismaClient')
  const msg = err instanceof Error ? err.message : ''
  return prismaError && DB_UNAVAILABLE_MESSAGE.test(msg)
}

/** Prisma P2024 / driver message when the client pool is exhausted. */
export function isPrismaPoolTimeoutError(err: unknown): boolean {
  if (!err) return false
  const code =
    typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : ''
  if (code === 'P2024') return true
  const msg = err instanceof Error ? err.message : String(err)
  return /Timed out fetching a new connection from the connection pool/i.test(msg)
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

/**
 * Long-lived `npm run dev:api` must never attach to Postgres.app / Docker local.
 * Jest (`JEST_WORKER_ID` / NODE_ENV=test) keeps afterlead_test on 127.0.0.1.
 */
export function assertDevApiRejectsLocalDb(url: string | undefined): void {
  if (process.env.JEST_WORKER_ID) return
  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase()
  if (nodeEnv === 'test' || nodeEnv === 'production') return

  const info = describeDatabaseMode(url)
  if (isLocalDbHost(info.host)) {
    throw new Error(
      `Refus de démarrer l’API de dev sur une DB locale (host="${info.host}", db="${info.database}"). ` +
        `backend/.env doit pointer vers Supabase (DATABASE_URL transaction pooler :6543, DIRECT_URL :5432, ALLOW_REMOTE_DB=1). ` +
        `Cause fréquente : DATABASE_URL exporté dans le shell après Jest — unset DATABASE_URL DIRECT_URL puis relancer npm run dev:api. ` +
        `Les tests utilisent afterlead_test uniquement dans le process Jest (.env.test / jest.setup-env), jamais backend/.env.`,
    )
  }
}

/** Jest / écritures test : host local ET nom de base se terminant par `_test`. */
export function assertTestDatabaseName(url: string | undefined): void {
  const info = describeDatabaseMode(url)
  const host = (info.host || '').toLowerCase()
  const isSupabase =
    host.includes('supabase.co') ||
    host.includes('supabase.com') ||
    host.includes('pooler.supabase')
  if (isSupabase) {
    throw new Error(
      `Tests refusés : DATABASE_URL pointe vers Supabase production (host="${info.host}", db="${info.database}"). ` +
        `Pointez Jest vers postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test ` +
        `(npm run db:test-setup — voir backend/README.md).`,
    )
  }
  if (!isLocalDbHost(info.host)) {
    throw new Error(
      `Tests refusés : host DB "${info.host}" non local. Utilisez une base *_test sur 127.0.0.1.`,
    )
  }
  if (!info.database.endsWith('_test')) {
    throw new Error(
      `Tests refusés : database="${info.database}" (attendu nom se terminant par _test). ` +
        `Ne jamais lancer Jest contre afterlead / postgres prod.`,
    )
  }
}
