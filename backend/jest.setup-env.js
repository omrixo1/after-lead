/**
 * Force Jest sur afterlead_test (jamais afterlead / jamais Supabase).
 * Chargé avant les specs via setupFiles — JS pur (pas d’import TS).
 */
const LOCAL_TEST = 'postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = LOCAL_TEST
process.env.DIRECT_URL = LOCAL_TEST
process.env.PRISMA_USE_DIRECT_URL = '1'
delete process.env.ALLOW_REMOTE_DB

function parseDb(url) {
  try {
    const u = new URL(url)
    return {
      host: u.hostname,
      database: decodeURIComponent((u.pathname || '/').replace(/^\//, '') || ''),
    }
  } catch {
    return { host: '(invalid)', database: '(invalid)' }
  }
}

const info = parseDb(process.env.DATABASE_URL)
const local =
  info.host === 'localhost' ||
  info.host === '127.0.0.1' ||
  info.host === '::1' ||
  info.host === 'postgres'

if (!local || info.database !== 'afterlead_test') {
  // eslint-disable-next-line no-console
  console.error(
    `Tests refusés : host=${info.host} database=${info.database} (attendu 127.0.0.1 / afterlead_test).`,
  )
  process.exit(1)
}
