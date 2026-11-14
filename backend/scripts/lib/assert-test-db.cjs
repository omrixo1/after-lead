/**
 * Shared guard (CJS): Jest, test seeds, test DB setup / reset.
 * Tests only ever touch the Postgres schema "test" — never "public" (real app data).
 * Remote DB (Supabase): the dedicated role afterlead_test is also required; it has no
 * privileges on "public" and its search_path is "test" (see docs/DATABASE.md).
 * Synchronous throw — call before any PrismaClient / write.
 */
'use strict'

const TEST_SCHEMA = 'test'
const TEST_ROLE = 'afterlead_test'
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])

function parseDb(url) {
  if (!url || typeof url !== 'string') {
    return { host: '(unset)', database: '(unset)', schema: '(unset)', user: '' }
  }
  try {
    const u = new URL(url)
    return {
      host: (u.hostname || '').trim().toLowerCase(),
      database: decodeURIComponent((u.pathname || '/').replace(/^\//, '') || ''),
      schema: u.searchParams.get('schema') || 'public',
      user: decodeURIComponent(u.username || ''),
    }
  } catch {
    return { host: '(invalid)', database: '(invalid)', schema: '(invalid)', user: '' }
  }
}

function isLocalHost(host) {
  return LOCAL.has(host) || host.endsWith('.local')
}

function isTestRole(user) {
  return user === TEST_ROLE || user.startsWith(`${TEST_ROLE}.`)
}

/**
 * @param {string | undefined} url
 * @param {{ label?: string }} [opts]
 */
function assertTestDatabase(url, opts = {}) {
  const label = opts.label || 'test write'
  const info = parseDb(url || process.env.DIRECT_URL || process.env.DATABASE_URL)
  let problem = null
  if (info.schema !== TEST_SCHEMA) {
    problem = `schema="${info.schema}" (expected ?schema=${TEST_SCHEMA}; "public" is real app data)`
  } else if (!isLocalHost(info.host) && !isTestRole(info.user)) {
    problem = `remote host ${info.host} requires the ${TEST_ROLE} role (got user "${info.user.split('.')[0]}")`
  }
  if (!problem) return info

  const msg = `REFUSED (${label}): ${problem}. Tests may only use the "${TEST_SCHEMA}" schema.`
  // eslint-disable-next-line no-console
  console.error(`\n[test-db guard] ${msg}\n`)
  throw new Error(msg)
}

module.exports = { assertTestDatabase, parseDb, isLocalHost, isTestRole, TEST_SCHEMA, TEST_ROLE }
