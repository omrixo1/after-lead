/**
 * Garde-fou commun (CJS) : Jest / seeds de test / perf.
 * Exige host local ET nom de base se terminant par `_test`.
 * Refuse explicitement tout host Supabase / pooler de production.
 * Throw synchrone — à appeler avant tout PrismaClient / écriture.
 */
'use strict'

const LOCAL = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])

/** Production / shared Supabase hosts — hard fail even if somehow named *_test. */
const PROD_SUPABASE_HOST_MARKERS = [
  'supabase.co',
  'supabase.com',
  'pooler.supabase',
  'aws-0-',
  'aws-1-',
]

function parseDb(url) {
  if (!url || typeof url !== 'string') {
    return { host: '(unset)', database: '(unset)' }
  }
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

function isLocalHost(host) {
  return LOCAL.has(host) || host.endsWith('.local')
}

function isProdSupabaseHost(host) {
  if (!host || host === '(unset)' || host === '(invalid)') return false
  return PROD_SUPABASE_HOST_MARKERS.some((m) => host.includes(m))
}

/**
 * @param {string | undefined} url
 * @param {{ label?: string }} [opts]
 */
function assertTestDatabase(url, opts = {}) {
  const label = opts.label || 'écriture test'
  const info = parseDb(url || process.env.DIRECT_URL || process.env.DATABASE_URL)

  if (isProdSupabaseHost(info.host)) {
    const msg =
      `REFUS (${label}) : DATABASE_URL pointe vers Supabase production ` +
      `(host=${info.host}, database=${info.database}). ` +
      `Les tests Jest/e2e ne doivent JAMAIS toucher la DB prod. ` +
      `Pointez vers Postgres local : postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test ` +
      `(voir backend/README.md « Tests » / npm run db:test-setup).`
    // eslint-disable-next-line no-console
    console.error(`\n╔══════════════════════════════════════════════════════════════╗`)
    // eslint-disable-next-line no-console
    console.error(`║  TESTS REFUSED — production Supabase DATABASE_URL detected   ║`)
    // eslint-disable-next-line no-console
    console.error(`╚══════════════════════════════════════════════════════════════╝\n`)
    throw new Error(msg)
  }

  const okHost = isLocalHost(info.host)
  const okName = typeof info.database === 'string' && info.database.endsWith('_test')
  if (okHost && okName) return info

  const msg =
    `REFUS (${label}) : host=${info.host} database=${info.database}. ` +
    `Attendu localhost/127.0.0.1 et un nom de base se terminant par _test ` +
    `(ex. afterlead_test). Jamais Supabase / afterlead prod.`
  // eslint-disable-next-line no-console
  console.error(`\n╔══════════════════════════════════════════════════════════════╗`)
  // eslint-disable-next-line no-console
  console.error(`║  ${msg.slice(0, 60).padEnd(60)}║`)
  // eslint-disable-next-line no-console
  console.error(`╚══════════════════════════════════════════════════════════════╝\n`)
  throw new Error(msg)
}

module.exports = {
  assertTestDatabase,
  parseDb,
  isLocalHost,
  isProdSupabaseHost,
}
