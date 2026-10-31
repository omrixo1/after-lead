/**
 * Garde-fou commun (CJS) : Jest / seeds de test / perf.
 * Exige host local ET nom de base se terminant par `_test`.
 * Throw synchrone — à appeler avant tout PrismaClient / écriture.
 */
'use strict'

const LOCAL = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])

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

/**
 * @param {string | undefined} url
 * @param {{ label?: string }} [opts]
 */
function assertTestDatabase(url, opts = {}) {
  const label = opts.label || 'écriture test'
  const info = parseDb(url || process.env.DIRECT_URL || process.env.DATABASE_URL)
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

module.exports = { assertTestDatabase, parseDb, isLocalHost }
