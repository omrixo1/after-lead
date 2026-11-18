#!/usr/bin/env node
/**
 * `npm run dev:api` — Nest watch mode on 5001.
 *
 * Always loads backend/.env with override:true so a polluted shell
 * (DATABASE_URL left over from Jest → 127.0.0.1/afterlead_test) cannot
 * silently attach the long-lived API to a local DB.
 *
 * Runtime: DATABASE_URL transaction pooler :6543 (pgbouncer=true).
 * DIRECT_URL :5432 for migrations / interactive txs only.
 * Prints host:port only (never secrets).
 */
const path = require('node:path')
const { spawn } = require('node:child_process')

const backend = path.resolve(__dirname, '..')
const envPath = path.join(backend, '.env')

// override:true — file wins over shell. Jest must never export into the parent shell.
require(path.join(backend, 'node_modules', 'dotenv')).config({
  path: envPath,
  override: true,
})

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])
const env = { ...process.env }
delete env.PUBLIC_API_URL

if ((env.NODE_ENV || '').toLowerCase() === 'production') {
  console.error('[dev-api] NODE_ENV=production: use the production start command, not dev:api')
  process.exit(1)
}

let databaseUrl = null
let direct = null
try {
  databaseUrl = env.DATABASE_URL ? new URL(env.DATABASE_URL) : null
} catch {
  databaseUrl = null
}
try {
  direct = env.DIRECT_URL ? new URL(env.DIRECT_URL) : null
} catch {
  direct = null
}

if (!databaseUrl) {
  console.error('[dev-api] DATABASE_URL missing in backend/.env')
  process.exit(1)
}

if (LOCAL_HOSTS.has(databaseUrl.hostname.toLowerCase())) {
  console.error(
    `[dev-api] Refusing to start on local DB (host=${databaseUrl.hostname}). ` +
      `Point backend/.env at Supabase transaction pooler :6543 (ALLOW_REMOTE_DB=1). ` +
      `Tests use afterlead_test only inside Jest — do not export DATABASE_URL in the shell.`,
  )
  process.exit(1)
}

if (env.ALLOW_REMOTE_DB !== '1') {
  console.error('[dev-api] ALLOW_REMOTE_DB=1 is required for the local API → Supabase')
  process.exit(1)
}

if (databaseUrl.port !== '6543') {
  console.error(
    `[dev-api] DATABASE_URL must be transaction pooler :6543 (got ${databaseUrl.hostname}:${databaseUrl.port})`,
  )
  process.exit(1)
}

if (!direct) {
  console.error('[dev-api] DIRECT_URL missing in backend/.env (session pooler :5432)')
  process.exit(1)
}

if (LOCAL_HOSTS.has(direct.hostname.toLowerCase())) {
  console.error(
    `[dev-api] Refusing local DIRECT_URL (host=${direct.hostname}). Use Supabase session pooler :5432.`,
  )
  process.exit(1)
}

if (direct.port !== '5432') {
  console.error(
    `[dev-api] DIRECT_URL must be session pooler :5432 (got ${direct.hostname}:${direct.port})`,
  )
  process.exit(1)
}

const connLimit = Math.max(1, Number(env.DEV_API_CONNECTION_LIMIT || 10))
databaseUrl.searchParams.set('pgbouncer', 'true')
databaseUrl.searchParams.set('connection_limit', String(connLimit))
databaseUrl.searchParams.set('pool_timeout', env.DEV_API_POOL_TIMEOUT || '20')
env.DATABASE_URL = databaseUrl.toString()
env.PRISMA_USE_DIRECT_URL = '0'
env.PRISMA_TX_TIMEOUT_MS = env.PRISMA_TX_TIMEOUT_MS || '15000'
// Respect backend/.env — do not force DISABLE_BACKGROUND_JOBS (that was leaving jobs off forever).
const jobsFlag = (env.DISABLE_BACKGROUND_JOBS ?? 'false').trim().toLowerCase()
const jobsOn = !(jobsFlag === 'true' || jobsFlag === '1' || jobsFlag === 'yes')

console.log(
  `[dev-api] remote DB ${databaseUrl.hostname}:${databaseUrl.port} (transaction pooler, connection_limit=${connLimit}, pgbouncer=true); interactive txs → DIRECT_URL ${direct.hostname}:5432; backgroundJobs=${jobsOn ? 'on' : 'off'}`,
)

const child = spawn('npx', ['nest', 'start', '--watch'], {
  cwd: backend,
  env,
  stdio: 'inherit',
})
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => child.kill(sig))
}
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)))
