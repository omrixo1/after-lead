#!/usr/bin/env node
/**
 * Review servers (screenshots, UI checks) — isolated from the normal dev ports.
 *
 *   npm run test-server:api                     # Nest API (backend/dist) on TEST_API_PORT (5099), Supabase "public" from backend/.env
 *   npm run test-server:api -- --test-schema    # same API on the "test" schema (afterlead_test role, backend/.env.test.local)
 *   npm run test-server:app                     # merchant-app Vite on TEST_APP_PORT (3005) → proxy TEST_API_PORT
 *   npm run test-server:admin                   # admin-dashboard Vite on TEST_ADMIN_PORT (3007) → proxy TEST_API_PORT
 *
 * Refuses to start if a target is the dev port (5001), or if the branch has migrations that are
 * not applied in the target schema (use --test-schema after `npm run db:test-setup -w erp-backend -- --demo`).
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  TEST_ADMIN_PORT,
  TEST_API_ORIGIN,
  TEST_API_PORT,
  TEST_APP_PORT,
  TEST_SERVER_FLAG,
  assertNotDevApi,
} from '../dev-api-port.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const backendDir = path.join(root, 'backend')
const backendRequire = createRequire(path.join(backendDir, 'package.json'))

function fail(message) {
  console.error(`[test-server] Refusing to start: ${message}`)
  process.exit(1)
}

function readEnvFile(name) {
  const file = path.join(backendDir, name)
  if (!existsSync(file)) fail(`backend/${name} not found.`)
  return backendRequire('dotenv').parse(readFileSync(file))
}

function schemaOf(url) {
  return new URL(url).searchParams.get('schema') || 'public'
}

function databaseEnv(testSchema) {
  if (!testSchema) {
    const env = readEnvFile('.env')
    if (!env.DATABASE_URL) fail('DATABASE_URL missing in backend/.env.')
    return { DATABASE_URL: env.DATABASE_URL, DIRECT_URL: env.DIRECT_URL || env.DATABASE_URL }
  }
  const env = { ...readEnvFile('.env.test'), ...readEnvFile('.env.test.local') }
  const { assertTestDatabase } = backendRequire('./scripts/lib/assert-test-db.cjs')
  assertTestDatabase(env.DATABASE_URL, { label: 'test-server DATABASE_URL' })
  assertTestDatabase(env.DIRECT_URL, { label: 'test-server DIRECT_URL' })
  return { DATABASE_URL: env.DATABASE_URL, DIRECT_URL: env.DIRECT_URL, PRISMA_USE_DIRECT_URL: '0' }
}

/** Read-only: every migration of this checkout must already be applied in the target schema. */
async function assertMigrationsApplied(databaseUrl, testSchema) {
  const local = readdirSync(path.join(backendDir, 'prisma', 'migrations'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
  const { PrismaClient } = backendRequire('@prisma/client')
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  let applied
  try {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
    )
    applied = new Set(rows.map((r) => r.migration_name))
  } finally {
    await prisma.$disconnect()
  }
  const missing = local.filter((name) => !applied.has(name))
  if (missing.length === 0) return
  const hint = testSchema
    ? 'run `npm run db:test-setup -w erp-backend -- --demo` first.'
    : 'review this branch with `npm run test-server:api -- --test-schema`.'
  fail(`${missing.length} migration(s) not applied in schema "${schemaOf(databaseUrl)}": ${missing.join(', ')}; ${hint}`)
}

function run(cmd, args, cwd, env) {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' })
  child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)))
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig))
}

async function startApi() {
  const testSchema = process.argv.includes('--test-schema')
  assertNotDevApi('TEST_API_PORT', TEST_API_PORT)
  const dbEnv = databaseEnv(testSchema)
  const main = path.join(backendDir, 'dist', 'main.js')
  if (!existsSync(main)) fail('backend/dist/main.js missing; run `npm run build:api` first.')
  await assertMigrationsApplied(dbEnv.DATABASE_URL, testSchema)
  const url = new URL(dbEnv.DATABASE_URL)
  console.log(`[test-server] API on ${TEST_API_ORIGIN} (DB host=${url.hostname}:${url.port} schema=${schemaOf(dbEnv.DATABASE_URL)})`)
  run(process.execPath, ['--enable-source-maps', 'dist/main'], backendDir, {
    [TEST_SERVER_FLAG]: '1',
    PORT: String(TEST_API_PORT),
    NODE_ENV: 'development',
    ...dbEnv,
    ALLOW_REMOTE_DB: '1',
    DISABLE_BACKGROUND_JOBS: 'true',
  })
}

function startVite(workspace, port) {
  assertNotDevApi('TEST_API_PORT', TEST_API_PORT)
  console.log(`[test-server] ${workspace} on http://localhost:${port} → proxy ${TEST_API_ORIGIN}`)
  run('npx', ['vite', '--port', String(port), '--strictPort'], path.join(root, workspace), {
    [TEST_SERVER_FLAG]: '1',
    TEST_API_PORT: String(TEST_API_PORT),
    VITE_API_URL: TEST_API_ORIGIN,
  })
}

const target = process.argv[2]
try {
  if (target === 'api') await startApi()
  else if (target === 'app') startVite('merchant-app', TEST_APP_PORT)
  else if (target === 'admin') startVite('admin-dashboard', TEST_ADMIN_PORT)
  else fail('usage: node scripts/test-server.mjs <api|app|admin> [--test-schema]')
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
}
