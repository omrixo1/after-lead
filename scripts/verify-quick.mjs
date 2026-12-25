#!/usr/bin/env node
/**
 * Fast local gate: shared build, tsc --noEmit (api/app/admin),
 * related Jest + Vitest, i18n check. Full `npm run verify` stays in CI.
 */
import { execSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const started = Date.now()

function sh(cmd) {
  return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim()
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd || ROOT,
    stdio: 'inherit',
    env: process.env,
    shell: false,
  })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

function changedFiles() {
  const names = new Set()
  const add = (out) => {
    for (const line of out.split('\n')) {
      const f = line.trim()
      if (f) names.add(f)
    }
  }
  try {
    add(sh('git diff --name-only HEAD'))
    add(sh('git diff --name-only --cached'))
    add(sh('git ls-files --others --exclude-standard'))
  } catch {
    /* ignore */
  }
  try {
    const base = sh('git rev-parse --abbrev-ref origin/main >/dev/null && git merge-base HEAD origin/main')
    if (base) add(sh(`git diff --name-only ${base}...HEAD`))
  } catch {
    try {
      add(sh('git diff --name-only HEAD~1'))
    } catch {
      /* ignore */
    }
  }
  return [...names].filter((f) => existsSync(join(ROOT, f)))
}

console.log('verify:quick — build:shared')
run('npm', ['run', 'build:shared'])

console.log('verify:quick — tsc --noEmit (api, app, admin)')
run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.verify.json'], { cwd: join(ROOT, 'backend') })
run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.app.json'], { cwd: join(ROOT, 'merchant-app') })
run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.node.json'], { cwd: join(ROOT, 'merchant-app') })
run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.app.json'], { cwd: join(ROOT, 'admin-dashboard') })
run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.node.json'], { cwd: join(ROOT, 'admin-dashboard') })

const files = changedFiles()
const backendFiles = files
  .filter((f) => f.startsWith('backend/') && /\.(ts|js|cjs|mjs)$/.test(f))
  .map((f) => f.replace(/^backend\//, ''))
const merchantFiles = files
  .filter((f) => f.startsWith('merchant-app/') && /\.(ts|tsx|js|jsx)$/.test(f))
  .map((f) => f.replace(/^merchant-app\//, ''))

if (backendFiles.length) {
  console.log(`verify:quick — jest --findRelatedTests (${backendFiles.length} file(s))`)
  run(
    'npm',
    ['run', 'test', '-w', 'erp-backend', '--', '--findRelatedTests', '--passWithNoTests', ...backendFiles],
  )
} else {
  console.log('verify:quick — jest skipped (no backend source changes)')
}

if (merchantFiles.length) {
  console.log(`verify:quick — vitest related (${merchantFiles.length} file(s))`)
  run('npx', ['vitest', 'related', '--run', '--passWithNoTests', ...merchantFiles], {
    cwd: join(ROOT, 'merchant-app'),
  })
} else {
  console.log('verify:quick — vitest skipped (no merchant-app source changes)')
}

console.log('verify:quick — check:i18n')
run('npm', ['run', 'check:i18n'])

const elapsedMs = Date.now() - started
const elapsedSec = (elapsedMs / 1000).toFixed(1)
console.log(`verify:quick — done in ${elapsedSec}s`)
if (elapsedMs > 180_000) {
  console.error(`verify:quick exceeded 3 min (${elapsedSec}s)`)
  process.exit(1)
}
