/**
 * Force Jest sur afterlead_test (jamais afterlead / jamais Supabase).
 * Chargé avant les specs via setupFiles — JS pur (pas d’import TS).
 *
 * ConfigModule ignore le fichier .env en test : les secrets requis au boot Nest
 * sont posés ici. DATABASE_URL est TOUJOURS écrasé — backend/.env est ignoré.
 */
'use strict'

const { assertTestDatabase } = require('./scripts/lib/assert-test-db.cjs')
const { workerSchemaName, withWorkerSchema } = require('./scripts/lib/jest-worker-schema.cjs')

const LOCAL_TEST = 'postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'
const WORKER_URL = withWorkerSchema(LOCAL_TEST, workerSchemaName(process.env.JEST_WORKER_ID))

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = WORKER_URL
process.env.DIRECT_URL = WORKER_URL
process.env.PRISMA_USE_DIRECT_URL = '1'
delete process.env.ALLOW_REMOTE_DB
// A dev-machine allowlist must never leak into unit tests (jobs scope specs set it explicitly).
// Set to '' (not deleted): Prisma's own backend/.env autoload only fills *missing* variables.
process.env.JOBS_TENANT_ALLOWLIST = ''

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'jest-only-jwt-secret-do-not-use-in-prod-32b'
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h'
process.env.APP_CREDENTIALS_ENCRYPTION_KEY =
  process.env.APP_CREDENTIALS_ENCRYPTION_KEY || 'jest-only-apps-credentials-key-32b'
process.env.OAUTH_STATE_SECRET =
  process.env.OAUTH_STATE_SECRET || 'jest-only-oauth-state-secret'
process.env.TURNSTILE_SECRET_KEY =
  process.env.TURNSTILE_SECRET_KEY || '1x0000000000000000000000000000000AA'
// Nest AuthModule constructs GoogleStrategy at boot (getOrThrow). CI has no backend/.env,
// so local runs must not depend on Prisma loading those keys from the developer .env.
process.env.GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID || 'jest-only-google-client-id'
process.env.GOOGLE_CLIENT_SECRET =
  process.env.GOOGLE_CLIENT_SECRET || 'jest-only-google-client-secret'
process.env.GOOGLE_CALLBACK_URL =
  process.env.GOOGLE_CALLBACK_URL || 'http://127.0.0.1:5001/auth/google/callback'
process.env.DISABLE_BACKGROUND_JOBS = process.env.DISABLE_BACKGROUND_JOBS || 'true'

try {
  assertTestDatabase(process.env.DATABASE_URL, { label: 'jest.setup-env' })
  assertTestDatabase(process.env.DIRECT_URL, { label: 'jest.setup-env DIRECT' })
} catch (e) {
  // eslint-disable-next-line no-console
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}
