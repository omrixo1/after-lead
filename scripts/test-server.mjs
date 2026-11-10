#!/usr/bin/env node
/**
 * Serveurs de test temporaires (captures, vérifs UI) — isolés du dev normal.
 *
 *   npm run test-server:api     # API Nest (backend/dist) sur TEST_API_PORT (5099), Postgres local uniquement
 *   npm run test-server:app     # merchant-app Vite sur TEST_APP_PORT (3005) → proxy TEST_API_PORT
 *   npm run test-server:admin   # admin-dashboard Vite sur TEST_ADMIN_PORT (3007) → proxy TEST_API_PORT
 *
 * Refuse de démarrer si une cible est le port dev (5001) ou si la base n’est pas locale (Supabase).
 * DB par défaut : la base locale `afterlead` (dérivée de backend/.env.test) ; surcharge : TEST_DATABASE_URL.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  TEST_ADMIN_PORT,
  TEST_API_ORIGIN,
  TEST_API_PORT,
  TEST_APP_PORT,
  TEST_SERVER_FLAG,
  assertLocalDatabase,
  assertNotDevApi,
} from '../dev-api-port.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const backendDir = path.join(root, 'backend')

function fail(message) {
  console.error(`[test-server] Refusing to start: ${message}`)
  process.exit(1)
}

function localDatabaseUrl() {
  const explicit = process.env.TEST_DATABASE_URL?.trim()
  if (explicit) return explicit
  const envTest = path.join(backendDir, '.env.test')
  if (!existsSync(envTest)) fail('backend/.env.test not found; set TEST_DATABASE_URL to a local Postgres URL.')
  const dotenv = createRequire(path.join(backendDir, 'package.json'))('dotenv')
  const testUrl = dotenv.parse(readFileSync(envTest)).DATABASE_URL
  if (!testUrl) fail('DATABASE_URL missing in backend/.env.test.')
  const url = new URL(testUrl)
  url.pathname = url.pathname.replace(/_test$/, '')
  return url.toString()
}

function run(cmd, args, cwd, env) {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' })
  child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)))
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig))
}

function startApi() {
  const databaseUrl = localDatabaseUrl()
  assertNotDevApi('TEST_API_PORT', TEST_API_PORT)
  assertLocalDatabase('DATABASE_URL', databaseUrl)
  const main = path.join(backendDir, 'dist', 'main.js')
  if (!existsSync(main)) fail('backend/dist/main.js missing; run `npm run build:api` first.')
  console.log(`[test-server] API on ${TEST_API_ORIGIN} (local DB ${new URL(databaseUrl).host}${new URL(databaseUrl).pathname})`)
  run(process.execPath, ['--enable-source-maps', 'dist/main'], backendDir, {
    [TEST_SERVER_FLAG]: '1',
    PORT: String(TEST_API_PORT),
    NODE_ENV: 'development',
    DATABASE_URL: databaseUrl,
    DIRECT_URL: databaseUrl,
    PRISMA_USE_DIRECT_URL: '1',
    ALLOW_REMOTE_DB: '',
    SUPABASE_ACTIVE_TARGET: 'local',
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
  if (target === 'api') startApi()
  else if (target === 'app') startVite('merchant-app', TEST_APP_PORT)
  else if (target === 'admin') startVite('admin-dashboard', TEST_ADMIN_PORT)
  else fail('usage: node scripts/test-server.mjs <api|app|admin>')
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
}
