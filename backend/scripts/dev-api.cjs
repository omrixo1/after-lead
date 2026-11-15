#!/usr/bin/env node
/**
 * `npm run dev:api` — Nest watch mode on 5001.
 *
 * When backend/.env points the local API at remote Supabase (ALLOW_REMOTE_DB=1), every query pays a
 * ~0.4–0.9 s round trip. Dev-only settings, applied to this process tree only (never to production,
 * which keeps the transaction pooler :6543 and Prisma's 5 s transaction timeout):
 *   - runtime on the session pooler (DIRECT_URL :5432): interactive transactions keep their
 *     connection, no second client; connection_limit=3, pool_timeout=20
 *   - PRISMA_TX_TIMEOUT_MS=30000 (unless already set)
 * A local Postgres keeps backend/.env untouched. Prints host:port only.
 */
const path = require('node:path')
const { spawn } = require('node:child_process')

const backend = path.resolve(__dirname, '..')
require(path.join(backend, 'node_modules/dotenv')).config({ path: path.join(backend, '.env') })

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])
const env = { ...process.env }
delete env.PUBLIC_API_URL

if ((env.NODE_ENV || '').toLowerCase() === 'production') {
  console.error('[dev-api] NODE_ENV=production: use the production start command, not dev:api')
  process.exit(1)
}

let direct = null
try {
  direct = env.DIRECT_URL ? new URL(env.DIRECT_URL) : null
} catch {
  direct = null
}

const remote = env.ALLOW_REMOTE_DB === '1' && direct && !LOCAL_HOSTS.has(direct.hostname)
if (remote) {
  if (direct.port !== '5432') {
    console.error(`[dev-api] DIRECT_URL is not a session pooler (${direct.hostname}:${direct.port})`)
    process.exit(1)
  }
  // Supabase session pooler typically caps at pool_size≈15 (EMAXCONNSESSION).
  // Stay well under that so the load script + Nest can share the pool.
  const connLimit = Math.min(12, Math.max(1, Number(env.DEV_API_CONNECTION_LIMIT || 3)))
  direct.searchParams.delete('pgbouncer')
  direct.searchParams.set('connection_limit', String(connLimit))
  direct.searchParams.set('pool_timeout', '20')
  env.DIRECT_URL = direct.toString()
  env.PRISMA_USE_DIRECT_URL = '1'
  env.PRISMA_TX_TIMEOUT_MS = env.PRISMA_TX_TIMEOUT_MS || '30000'
  console.log(
    `[dev-api] remote DB ${direct.hostname}:${direct.port} (session pooler, connection_limit=${connLimit}), tx timeout ${Number(env.PRISMA_TX_TIMEOUT_MS) / 1000} s`,
  )
}

const child = spawn('npx', ['nest', 'start', '--watch'], { cwd: backend, env, stdio: 'inherit' })
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => child.kill(sig))
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)))
