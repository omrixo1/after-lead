/**
 * One-shot: backup Order + _prisma_migrations, then CREATE INDEX CONCURRENTLY
 * (outside a transaction) on DIRECT_URL. Prints hosts + timings only.
 */
import { config } from 'dotenv'
import { spawnSync } from 'child_process'
import { existsSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

config({ path: new URL('../.env', import.meta.url).pathname })

const DIRECT = process.env.DIRECT_URL
if (!DIRECT) {
  console.error('DIRECT_URL missing')
  process.exit(1)
}
const host = (() => {
  try {
    const u = new URL(DIRECT)
    return `${u.hostname}:${u.port || '5432'}`
  } catch {
    return '(bad)'
  }
})()
console.log('DIRECT host', host)

const pgRoot = '/Applications/Postgres.app/Contents/Versions/latest/bin'
const pgDump = join(pgRoot, 'pg_dump')
const psql = join(pgRoot, 'psql')
if (!existsSync(pgDump) || !existsSync(psql)) {
  console.error('Postgres.app pg_dump/psql not found')
  process.exit(1)
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const out = join(homedir(), 'AfterLeadBackups', `prod-pre-expedition-scale-indexes-${stamp}.dump`)

function run(bin, args, label) {
  const t0 = Date.now()
  const r = spawnSync(bin, args, { encoding: 'utf8' })
  const ms = Date.now() - t0
  console.log(`--- ${label} ms=${ms} status=${r.status}`)
  if (r.stdout?.trim()) console.log(r.stdout.trim().slice(0, 800))
  if (r.stderr?.trim()) console.log(r.stderr.trim().slice(0, 800))
  if (r.status !== 0) process.exit(r.status || 1)
  return ms
}

run(
  pgDump,
  ['--format=custom', '--no-owner', '--no-acl', '--table=public."Order"', '--table=public._prisma_migrations', '-f', out, DIRECT],
  `backup → ${out}`,
)

run(psql, [DIRECT, '-v', 'ON_ERROR_STOP=1', '-c', 'SELECT COUNT(*)::bigint AS order_count FROM "Order";'], 'order_count')

const t1 = run(
  psql,
  [
    DIRECT,
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    'CREATE INDEX CONCURRENTLY IF NOT EXISTS "Order_tenantId_lotId_status_idx" ON "Order" ("tenantId", "lotId", "status");',
  ],
  'idx_lotId_status',
)
const t2 = run(
  psql,
  [
    DIRECT,
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    'CREATE INDEX CONCURRENTLY IF NOT EXISTS "Order_tenantId_status_shipmentSyncedAt_idx" ON "Order" ("tenantId", "status", "shipmentSyncedAt");',
  ],
  'idx_status_synced',
)

console.log(JSON.stringify({ backup: out, idx_lotId_status_ms: t1, idx_status_synced_ms: t2, total_build_ms: t1 + t2 }))
