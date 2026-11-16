#!/usr/bin/env node
/**
 * `npm run dev:api` — Nest watch mode on 5001.
 *
 * When backend/.env points the local API at remote Supabase (ALLOW_REMOTE_DB=1):
 *   - Runtime uses DATABASE_URL transaction pooler :6543 (pgbouncer=true).
 *     Session pooler :5432 has pool_size≈15 (EMAXCONNSESSION) and cannot serve
 *     Accueil (many parallel queries) + 40-agent confirmation load.
 *   - DIRECT_URL (:5432) stays for migrate/backup and PrismaService interactive txs only.
 *   - connection_limit on DATABASE_URL (default 10); PRISMA_USE_DIRECT_URL=0.
 * A local Postgres keeps backend/.env untouched. Prints host:port only.
 */
const path = require('node:path')
const { spawn } = require('node:child_process')

const backend = path.resolve(__dirname, '..')
require(path.join(backend, 'node_modules', 'dotenv')).config({
  path: path.join(backend, '.env'),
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

const remote =
  env.ALLOW_REMOTE_DB === '1' &&
  databaseUrl &&
  !LOCAL_HOSTS.has(databaseUrl.hostname)

if (remote) {
  if (databaseUrl.port !== '6543') {
    console.error(
      `[dev-api] DATABASE_URL must be transaction pooler :6543 (got ${databaseUrl.hostname}:${databaseUrl.port})`,
    )
    process.exit(1)
  }
  if (direct && direct.port !== '5432') {
    console.error(
      `[dev-api] DIRECT_URL must be session pooler :5432 for interactive txs (got ${direct.hostname}:${direct.port})`,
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
  console.log(
    `[dev-api] remote DB ${databaseUrl.hostname}:${databaseUrl.port} (transaction pooler, connection_limit=${connLimit}, pgbouncer=true); interactive txs → DIRECT_URL :5432`,
  )
}

const child = spawn('npx', ['nest', 'start', '--watch'], {
  cwd: backend,
  env,
  stdio: 'inherit',
})
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => child.kill(sig))
}
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)))
