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
 * Local opt-in: DEV_API_DB_MODE=session (backend/.env) runs the API on the session pooler :5432.
 * Prints host:port only (never secrets).
 *
 * Single-instance: refuses if :5001 is taken; kills orphaned dist/main
 * from this repo that still hold Prisma pool slots without listening.
 */
const path = require('node:path')
const { spawn, execSync } = require('node:child_process')
const fs = require('node:fs')

const backend = path.resolve(__dirname, '..')
const repoRoot = path.resolve(backend, '..')
const envPath = path.join(backend, '.env')
const PID_FILE = path.join(backend, '.dev-api.pid')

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

const port = Number(env.PORT || 5001)

function pidsListeningOn(p) {
  try {
    const out = execSync(`lsof -nP -iTCP:${p} -sTCP:LISTEN -t`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return out
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function pgrepOrphans(pattern) {
  try {
    const out = execSync(`pgrep -f ${JSON.stringify(pattern)}`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return out
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function killPids(pids, label) {
  const list = [...new Set(pids)].filter((p) => p && String(process.pid) !== p)
  if (!list.length) return
  console.warn(`[dev-api] Killing ${label}: ${list.join(', ')}`)
  for (const p of list) {
    try {
      process.kill(Number(p), 'SIGTERM')
    } catch {
      /* gone */
    }
  }
  const deadline = Date.now() + 2000
  while (Date.now() < deadline) {
    const alive = list.filter((p) => {
      try {
        process.kill(Number(p), 0)
        return true
      } catch {
        return false
      }
    })
    if (!alive.length) return
    try {
      execSync('sleep 0.1')
    } catch {
      /* ignore */
    }
  }
  for (const p of list) {
    try {
      process.kill(Number(p), 'SIGKILL')
    } catch {
      /* gone */
    }
  }
}

// 1) Healthy API already up → refuse (never kill the listener).
const listeners = pidsListeningOn(port)
if (listeners.length) {
  console.error(
    `[dev-api] Port ${port} already in use by PID(s) ${listeners.join(', ')}. ` +
      `Only one local API is allowed (each opens connection_limit slots on the Supabase pooler). ` +
      `Stop it: kill ${listeners.join(' ')}   or   lsof -nP -iTCP:${port} -sTCP:LISTEN`,
  )
  process.exit(1)
}

// 2) Port free but orphans still hold Prisma pools (prior agent shells / failed restarts).
const listenSet = new Set(listeners)
const mainPattern = `${repoRoot}/backend/dist/main`.replace(/'/g, '')
killPids(
  pgrepOrphans(mainPattern).filter((p) => !listenSet.has(p)),
  'orphaned dist/main (not listening)',
)
killPids(
  [
    ...pgrepOrphans(`${repoRoot}/backend/scripts/dev-api.cjs`),
    ...pgrepOrphans('erp-backend/node_modules/.bin/nest start --watch'),
  ].filter((p) => p !== String(process.pid) && !listenSet.has(p)),
  'stale nest/dev-api trees',
)

// Re-check after orphan cleanup (race with another starter).
const listenersAfter = pidsListeningOn(port)
if (listenersAfter.length) {
  console.error(
    `[dev-api] Port ${port} became busy during startup (PID ${listenersAfter.join(', ')}). Abort.`,
  )
  process.exit(1)
}

const connLimit = Math.max(1, Math.min(Number(env.DEV_API_CONNECTION_LIMIT || 10), 20))
const poolTimeout = env.DEV_API_POOL_TIMEOUT || '10'
databaseUrl.searchParams.set('pgbouncer', 'true')
databaseUrl.searchParams.set('connection_limit', String(connLimit))
databaseUrl.searchParams.set('pool_timeout', String(poolTimeout))
databaseUrl.searchParams.set('application_name', 'afterlead-api-dev')
env.DATABASE_URL = databaseUrl.toString()

// Opt-in (backend/.env, local only): DEV_API_DB_MODE=session → the whole API runs on the
// session pooler :5432 (no pgbouncer statement wrapping, fewer round trips per query).
// Default stays the transaction pooler :6543 with a tiny session pool for interactive txs.
const sessionMode = String(env.DEV_API_DB_MODE || '').toLowerCase() === 'session'

direct.searchParams.set(
  'connection_limit',
  sessionMode ? String(connLimit) : env.DEV_API_SESSION_CONNECTION_LIMIT || '3',
)
direct.searchParams.set('pool_timeout', poolTimeout)
direct.searchParams.set('application_name', sessionMode ? 'afterlead-api-dev' : 'afterlead-api-dev-session')
env.DIRECT_URL = direct.toString()

env.PRISMA_USE_DIRECT_URL = sessionMode ? '1' : '0'
env.PRISMA_TX_TIMEOUT_MS = env.PRISMA_TX_TIMEOUT_MS || '15000'
// Background jobs on this dev API → remote DB (mirrors backend/src/common/background-jobs.ts):
//   DISABLE_BACKGROUND_JOBS=true → off, even if JOBS_TENANT_ALLOWLIST is set
//   DISABLE_BACKGROUND_JOBS=false + JOBS_TENANT_ALLOWLIST=vea,wms-demo-test
//     → jobs run ONLY for those tenant slugs
//   otherwise → off ("all tenants" is never allowed from a dev machine against the remote DB).
const jobsDisabled = ['1', 'true', 'yes', 'on'].includes(
  String(env.DISABLE_BACKGROUND_JOBS || '')
    .trim()
    .toLowerCase(),
)
const jobsAllowlist = (env.JOBS_TENANT_ALLOWLIST || '')
  .split(/[\s,;]+/)
  .map((s) => s.trim().toLowerCase())
  .filter((s, i, a) => /^[a-z0-9][a-z0-9_-]*$/.test(s) && a.indexOf(s) === i)
const jobsLabel = !jobsDisabled && jobsAllowlist.length
  ? `allowlist[${jobsAllowlist.join(',')}]`
  : 'off'

console.log(
  sessionMode
    ? `[dev-api] remote DB ${direct.hostname}:${direct.port} (SESSION pooler, connection_limit=${connLimit}, pool_timeout=${poolTimeout}s, connect_timeout=${env.PRISMA_CONNECT_TIMEOUT_SEC || 'default'}s); backgroundJobs=${jobsLabel}`
    : `[dev-api] remote DB ${databaseUrl.hostname}:${databaseUrl.port} (transaction pooler, connection_limit=${connLimit}, pool_timeout=${poolTimeout}s, pgbouncer=true); interactive txs → DIRECT_URL ${direct.hostname}:5432 (connection_limit=${direct.searchParams.get('connection_limit')}); backgroundJobs=${jobsLabel}`,
)

try {
  fs.writeFileSync(PID_FILE, String(process.pid))
} catch {
  /* non-fatal */
}

// Always on for local hang diagnosis (ReqTiming + DbTrafficMeter). Never unset from here.
env.LOG_REQ_TIMING = '1'
// Local remote-DB: floor cron stamps so jobs cannot starve the HTTP pool.
if (!env.JOBS_MIN_INTERVAL_MS) env.JOBS_MIN_INTERVAL_MS = '60000'

const logsDir = path.join(backend, 'logs')
fs.mkdirSync(logsDir, { recursive: true })
const day = new Date()
const yyyymmdd = `${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`
const logPath = path.join(logsDir, `dev-api-${yyyymmdd}.log`)
const logStream = fs.createWriteStream(logPath, { flags: 'a' })
const stamp = () => new Date().toISOString()
const teeLine = (chunk, to) => {
  to.write(chunk)
  try {
    logStream.write(chunk)
  } catch {
    /* disk full / closed — keep console */
  }
}
teeLine(`[dev-api ${stamp()}] logging → ${logPath} (LOG_REQ_TIMING=1)\n`, process.stdout)

// Own process group: Nest's watcher does not stop its compiled child (dist/main) on SIGTERM, which left an
// orphan holding :5001 and blocked every restart. Signals go to the whole group instead.
const child = spawn('npx', ['nest', 'start', '--watch'], {
  cwd: backend,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
})
if (child.stdout) {
  child.stdout.on('data', (buf) => teeLine(buf, process.stdout))
}
if (child.stderr) {
  child.stderr.on('data', (buf) => teeLine(buf, process.stderr))
}
const killGroup = (sig) => {
  try {
    process.kill(-child.pid, sig)
  } catch {
    try {
      child.kill(sig)
    } catch {
      /* gone */
    }
  }
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    const msg = `[dev-api] received ${sig} at ${stamp()} — stopping nest\n`
    teeLine(msg, process.stderr)
    killGroup(sig)
    setTimeout(() => killGroup('SIGKILL'), 5000).unref()
    try {
      fs.unlinkSync(PID_FILE)
    } catch {
      /* ignore */
    }
  })
}
child.on('exit', (code, signal) => {
  const msg = `[dev-api] nest exited at ${stamp()} code=${code} signal=${signal ?? 'none'}\n`
  teeLine(msg, process.stderr)
  // The watcher is gone: never leave its compiled child behind.
  killGroup('SIGTERM')
  try {
    fs.unlinkSync(PID_FILE)
  } catch {
    /* ignore */
  }
  try {
    logStream.end()
  } catch {
    /* ignore */
  }
  process.exit(signal ? 1 : (code ?? 0))
})
