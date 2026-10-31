/**
 * Précharge backend/.env.test avec override (ignore backend/.env).
 * Usage : node -r ./scripts/load-env-test.cjs …
 */
'use strict'

const fs = require('fs')
const path = require('path')
const { assertTestDatabase } = require('./lib/assert-test-db.cjs')

const envPath = path.join(__dirname, '..', '.env.test')
if (!fs.existsSync(envPath)) {
  console.error(`REFUS : fichier manquant ${envPath}`)
  process.exit(1)
}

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

delete process.env.ALLOW_REMOTE_DB

try {
  assertTestDatabase(process.env.DATABASE_URL, { label: 'load-env-test' })
  assertTestDatabase(process.env.DIRECT_URL, { label: 'load-env-test DIRECT' })
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}
