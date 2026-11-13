/**
 * Guard for every automated test, test seed, reset, cleanup and truncate.
 * They may only target the Postgres schema `test` (Supabase, same database as prod),
 * never `public` (live merchant data).
 *
 * Remote (Supabase) URLs must also connect as the dedicated role `afterlead_test`:
 * Prisma applies `?schema=` as a session `SET search_path`, and the transaction pooler
 * shares server connections between clients of the same role, so a `postgres` client
 * with `?schema=test` points prod's raw SQL at the test schema.
 * Throws synchronously — call before any PrismaClient / write.
 */
'use strict'

const TEST_SCHEMA = 'test'
const TEST_ROLE = 'afterlead_test'
/** Transaction pooler (:6543): connections are shared server-side. */
const MAX_POOLER_CONNECTIONS = 2
/** Session pooler (:5432): one server connection per client; the role is capped at 5. */
const MAX_SESSION_CONNECTIONS = 1
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])

function isLocalHost(host) {
  return LOCAL.has(host) || host.endsWith('.local')
}

function parseDb(url) {
  if (!url || typeof url !== 'string') {
    return { host: '(unset)', port: '', database: '(unset)', schema: 'public', role: '', pgbouncer: false, connectionLimit: null }
  }
  try {
    const u = new URL(url)
    const limit = u.searchParams.get('connection_limit')
    return {
      host: (u.hostname || '').trim().toLowerCase(),
      port: u.port || '5432',
      database: decodeURIComponent((u.pathname || '/').replace(/^\//, '') || ''),
      schema: u.searchParams.get('schema') || 'public',
      role: decodeURIComponent(u.username || '').split('.')[0],
      pgbouncer: u.searchParams.get('pgbouncer') === 'true',
      connectionLimit: limit ? Number(limit) : null,
    }
  } catch {
    return { host: '(invalid)', port: '', database: '(invalid)', schema: '(invalid)', role: '', pgbouncer: false, connectionLimit: null }
  }
}

function describe(info) {
  return `host=${info.host} port=${info.port} schema=${info.schema} role=${info.role || '(none)'}`
}

function refuse(label, reason, info) {
  const msg = `REFUSED (${label}): ${reason} [${describe(info)}]`
  // eslint-disable-next-line no-console
  console.error(`\n=== ${msg}\n`)
  throw new Error(msg)
}

/**
 * @param {string | undefined} url
 * @param {{ label?: string }} [opts]
 */
function assertTestDatabase(url, opts = {}) {
  const label = opts.label || 'test write'
  const info = parseDb(url)
  if (info.schema !== TEST_SCHEMA) {
    refuse(label, `target schema must be "${TEST_SCHEMA}" (never "public")`, info)
  }
  if (!isLocalHost(info.host)) {
    if (info.role !== TEST_ROLE) {
      refuse(label, `remote test connections must use the role "${TEST_ROLE}" (a shared role leaks search_path to prod through the pooler)`, info)
    }
    if (info.port === '6543' && !info.pgbouncer) {
      refuse(label, 'transaction pooler URL needs pgbouncer=true', info)
    }
    const max = info.port === '6543' ? MAX_POOLER_CONNECTIONS : MAX_SESSION_CONNECTIONS
    if (!info.connectionLimit || info.connectionLimit > max) {
      refuse(label, `connection_limit must be set and <= ${max} on port ${info.port} of the shared pooler`, info)
    }
  }
  return info
}

/**
 * Same checks against the live connection: current_schema must be `test`; remotely the role
 * must be `afterlead_test` and must not reach `public`.
 * @param {{ $queryRawUnsafe: (sql: string) => Promise<unknown[]> }} prisma
 * @param {string | undefined} url
 * @param {{ label?: string }} [opts]
 */
async function assertTestDatabaseLive(prisma, url, opts = {}) {
  const label = opts.label || 'test write'
  const info = assertTestDatabase(url, opts)
  const [row] = await prisma.$queryRawUnsafe(
    `SELECT current_schema() AS schema, current_user AS role,
            has_schema_privilege(current_user, 'public', 'USAGE') AS public_usage`,
  )
  const live = { ...info, schema: row.schema, role: row.role }
  if (row.schema !== TEST_SCHEMA) refuse(label, `live current_schema() is "${row.schema}"`, live)
  if (!isLocalHost(info.host)) {
    if (row.role !== TEST_ROLE) refuse(label, `live role is "${row.role}"`, live)
    if (row.public_usage) refuse(label, `role "${row.role}" can use schema public`, live)
  }
  return live
}

module.exports = {
  TEST_SCHEMA,
  TEST_ROLE,
  MAX_POOLER_CONNECTIONS,
  MAX_SESSION_CONNECTIONS,
  assertTestDatabase, assertTestDatabaseLive, describe, isLocalHost, parseDb }
