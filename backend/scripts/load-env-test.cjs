/**
 * Loads backend/.env.test with override (backend/.env is ignored).
 * Tests target the Postgres schema `test` only (see scripts/lib/assert-test-db.cjs).
 * Usage: node -r ./scripts/load-env-test.cjs …   (ENV_TEST_PATH overrides the file, e.g. in CI)
 */
'use strict'

const fs = require('fs')
const path = require('path')
const { assertTestDatabase, describe } = require('./lib/assert-test-db.cjs')

const envPath = process.env.ENV_TEST_PATH || path.join(__dirname, '..', '.env.test')
if (fs.existsSync(envPath)) {
  const text = fs.readFileSync(envPath, 'utf8')
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let val = trimmed.slice(eq + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    process.env[key] = val
  }
} else if (!process.env.CI) {
  console.error(`REFUSED: missing ${envPath} (copy backend/.env.test.example)`)
  process.exit(1)
}

delete process.env.ALLOW_REMOTE_DB

try {
  const info = assertTestDatabase(process.env.DATABASE_URL, { label: 'load-env-test' })
  assertTestDatabase(process.env.DIRECT_URL, { label: 'load-env-test DIRECT' })
  if (!process.env.JEST_WORKER_ID && !process.env.AFTERLEAD_TEST_DB_PRINTED) {
    process.env.AFTERLEAD_TEST_DB_PRINTED = '1'
    console.log(`[test-db] ${describe(info)}`)
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}
