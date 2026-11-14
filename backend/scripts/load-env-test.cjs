/**
 * Loads backend/.env.test, then backend/.env.test.local (untracked, Supabase test role) on top.
 * backend/.env (real app data) is never read.
 * Usage: node -r ./scripts/load-env-test.cjs …
 */
'use strict'

const fs = require('fs')
const path = require('path')
const { assertTestDatabase, parseDb } = require('./lib/assert-test-db.cjs')

function loadFile(file) {
  const text = fs.readFileSync(file, 'utf8')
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
}

const envPath = path.join(__dirname, '..', '.env.test')
if (!fs.existsSync(envPath)) {
  console.error(`REFUSED: missing ${envPath}`)
  process.exit(1)
}
loadFile(envPath)
const localPath = path.join(__dirname, '..', '.env.test.local')
if (fs.existsSync(localPath)) {
  loadFile(localPath)
} else if (process.env.CI !== 'true') {
  console.error(
    `REFUSED: missing ${localPath} (Supabase afterlead_test role, schema "test"). See docs/DATABASE.md.`,
  )
  process.exit(1)
}

delete process.env.ALLOW_REMOTE_DB

if (process.env.TEST_DB_RUNTIME === 'session' && process.env.DIRECT_URL) {
  const session = new URL(process.env.DIRECT_URL)
  session.searchParams.set('connection_limit', '2')
  process.env.DATABASE_URL = session.toString()
  process.env.PRISMA_USE_DIRECT_URL = '1'
}

try {
  const info = assertTestDatabase(process.env.DATABASE_URL, { label: 'load-env-test' })
  assertTestDatabase(process.env.DIRECT_URL, { label: 'load-env-test DIRECT' })
  if (!process.env.AFTERLEAD_TEST_DB_PRINTED) {
    process.env.AFTERLEAD_TEST_DB_PRINTED = '1'
    const direct = parseDb(process.env.DIRECT_URL)
    console.log(
      `[test-db] host=${info.host}:${new URL(process.env.DATABASE_URL).port} schema=${info.schema} user=${info.user.split('.')[0]} (direct ${direct.host}:${new URL(process.env.DIRECT_URL).port})`,
    )
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}
