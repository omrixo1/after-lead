/**
 * Runs before every spec (setupFiles) — plain JS (no TS import).
 * DATABASE_URL / DIRECT_URL come from load-env-test.cjs (.env.test + .env.test.local)
 * and must target the "test" schema; backend/.env is never loaded.
 * ConfigModule ignores .env under Jest: secrets needed at Nest boot are set here.
 */
'use strict'

const { assertTestDatabase } = require('./scripts/lib/assert-test-db.cjs')

process.env.NODE_ENV = 'test'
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

try {
  assertTestDatabase(process.env.DATABASE_URL, { label: 'jest.setup-env' })
  assertTestDatabase(process.env.DIRECT_URL, { label: 'jest.setup-env DIRECT' })
} catch (e) {
  // eslint-disable-next-line no-console
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}
