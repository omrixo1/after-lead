/**
 * Force Jest sur afterlead_test (jamais afterlead / jamais Supabase).
 * Chargé avant les specs via setupFiles — JS pur (pas d’import TS).
 *
 * ConfigModule ignore le fichier .env en test : les secrets requis au boot Nest
 * (JWT, chiffrement apps, OAuth) doivent être posés ici, sinon les e2e CI
 * plantent avec « Configuration key JWT_SECRET does not exist ».
 */
const LOCAL_TEST = 'postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = LOCAL_TEST
process.env.DIRECT_URL = LOCAL_TEST
process.env.PRISMA_USE_DIRECT_URL = '1'
delete process.env.ALLOW_REMOTE_DB

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'jest-only-jwt-secret-do-not-use-in-prod-32b'
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h'
process.env.APP_CREDENTIALS_ENCRYPTION_KEY =
  process.env.APP_CREDENTIALS_ENCRYPTION_KEY || 'jest-only-apps-credentials-key-32b'
process.env.OAUTH_STATE_SECRET =
  process.env.OAUTH_STATE_SECRET || 'jest-only-oauth-state-secret'
process.env.TURNSTILE_SECRET_KEY =
  process.env.TURNSTILE_SECRET_KEY || '1x0000000000000000000000000000000AA'
process.env.DISABLE_BACKGROUND_JOBS = process.env.DISABLE_BACKGROUND_JOBS || 'true'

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
