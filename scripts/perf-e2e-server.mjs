#!/usr/bin/env node
/**
 * Servers for the performance e2e, started and stopped by Playwright (merchant-app/playwright.perf.config.ts).
 *
 *   api  build + seed (local `afterlead_perf_test` only) + Nest on 5098
 *   app  production build of merchant-app + vite preview on 3098 → 5098
 */
import { execFileSync, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { assertLocalDatabase } from '../dev-api-port.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const backend = path.join(root, 'backend')
const app = path.join(root, 'merchant-app')
const API_PORT = '5098'
const APP_PORT = '3098'
const DB = 'afterlead_perf_test'

const sh = (cmd, args, cwd, env = {}) =>
  execFileSync(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' })

function serve(cmd, args, cwd, env) {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' })
  child.on('exit', (code) => process.exit(code ?? 1))
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
}

function apiEnv() {
  const dotenv = createRequire(path.join(backend, 'package.json'))('dotenv')
  let env
  try {
    env = dotenv.parse(readFileSync(path.join(backend, '.env.test')))
  } catch {
    env = dotenv.parse(readFileSync(path.join(backend, '.env.test.example')))
  }
  const url = new URL(env.DATABASE_URL)
  url.pathname = `/${DB}`
  assertLocalDatabase('DATABASE_URL', url.toString())
  return {
    ...env,
    DATABASE_URL: url.toString(),
    DIRECT_URL: url.toString(),
    PRISMA_USE_DIRECT_URL: '1',
    NODE_ENV: 'test',
    PORT: API_PORT,
    DISABLE_BACKGROUND_JOBS: 'true',
    ALLOW_REMOTE_DB: '',
    SUPABASE_ACTIVE_TARGET: 'local',
    AFTERLEAD_TEST_SERVER: '1',
  }
}

if (process.argv[2] === 'api') {
  const env = apiEnv()
  try {
    execFileSync('psql', ['-h', '127.0.0.1', '-d', 'postgres', '-c', `CREATE DATABASE ${DB} OWNER afterlead`], {
      env: { ...process.env, PATH: `/Applications/Postgres.app/Contents/Versions/latest/bin:${process.env.PATH}` },
      stdio: 'ignore',
    })
  } catch {
    /* already there */
  }
  sh('node', ['scripts/prisma-migrate-deploy.mjs'], backend, env)
  sh('npx', ['ts-node', '--compiler-options', '{"module":"CommonJS"}', 'scripts/seed-perf-tenant.ts'], backend, env)
  sh('npx', ['tsc', '-p', 'tsconfig.build.json', '--outDir', 'dist-perf'], backend)
  serve(process.execPath, ['dist-perf/main'], backend, env)
} else {
  const env = { AFTERLEAD_TEST_SERVER: '1', TEST_API_PORT: API_PORT, VITE_API_URL: '' }
  // PERF_NO_MINIFY=1 keeps component names readable in CPU profiles.
  const minify = process.env.PERF_NO_MINIFY ? ['--minify', 'false'] : []
  sh('npx', ['vite', 'build', '--mode', 'production', '--outDir', 'dist-perf', '--emptyOutDir', ...minify], app, env)
  serve('npx', ['vite', 'preview', '--mode', 'production', '--outDir', 'dist-perf', '--host', '127.0.0.1', '--port', APP_PORT, '--strictPort'], app, env)
}
