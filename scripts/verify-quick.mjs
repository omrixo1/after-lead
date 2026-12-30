#!/usr/bin/env node
/**
 * Fast local gate. Only checks what changed. Never runs *.e2e.spec.ts
 * (e2e stays in CI). Full `npm run verify` stays in CI before deploy.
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
    env: { ...process.env, ...(opts.env || {}) },
    shell: false,
  })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

function listNames(out) {
  return out
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean)
}

function changedFiles() {
  const dirty = new Set()
  try {
    for (const f of listNames(sh('git diff --name-only HEAD'))) dirty.add(f)
    for (const f of listNames(sh('git diff --name-only --cached'))) dirty.add(f)
    for (const f of listNames(sh('git ls-files --others --exclude-standard'))) dirty.add(f)
  } catch {
    /* ignore */
  }
  const relevantDirty = [...dirty].filter(isVerifyRelevant)
  // Local edits: check only the working tree so an unpushed backend commit
  // does not pull API tsc/jest into a UI-only change.
  if (relevantDirty.length) return relevantDirty

  try {
    const base = sh('git merge-base HEAD origin/main')
    if (base) return listNames(sh(`git diff --name-only ${base}...HEAD`))
  } catch {
    try {
      return listNames(sh('git diff --name-only HEAD~1'))
    } catch {
      /* ignore */
    }
  }
  return []
}

function isShared(f) {
  return f.startsWith('packages/shared/')
}
function isBackend(f) {
  return f.startsWith('backend/')
}
function isMerchant(f) {
  return f.startsWith('merchant-app/')
}
function isAdmin(f) {
  return f.startsWith('admin-dashboard/')
}
function isUiPkg(f) {
  return f.startsWith('packages/ui/')
}
function isUi(f) {
  return isMerchant(f) || isAdmin(f) || isUiPkg(f)
}
function isVerifyRelevant(f) {
  return (
    isShared(f) ||
    isBackend(f) ||
    isUi(f) ||
    f.startsWith('scripts/') ||
    f.includes('i18n') ||
    f.includes('messages')
  )
}

const files = changedFiles().filter(isVerifyRelevant)
const sharedChanged = files.some(isShared)
const backendChanged = files.some(isBackend)
const merchantChanged = files.some(isMerchant)
const adminChanged = files.some(isAdmin)
const uiPkgChanged = files.some(isUiPkg)
const uiChanged = files.some(isUi)
const uiOnly = uiChanged && !backendChanged && !sharedChanged

if (sharedChanged) {
  console.log('verify:quick — build:shared')
  run('npm', ['run', 'build:shared'])
} else {
  console.log('verify:quick — build:shared skipped (packages/shared unchanged)')
}

if (backendChanged || sharedChanged) {
  console.log('verify:quick — tsc --noEmit (api)')
  run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.verify.json'], { cwd: join(ROOT, 'backend') })
  console.log('verify:quick — handler permission lint')
  run('node', ['backend/scripts/scan-handler-permissions.mjs', '--fail'])
} else {
  console.log('verify:quick — backend tsc skipped')
}

if (merchantChanged || uiPkgChanged || sharedChanged) {
  console.log('verify:quick — tsc --noEmit (merchant-app)')
  run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.app.json'], { cwd: join(ROOT, 'merchant-app') })
  run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.node.json'], { cwd: join(ROOT, 'merchant-app') })
} else {
  console.log('verify:quick — merchant-app tsc skipped')
}

if (adminChanged || uiPkgChanged || sharedChanged) {
  console.log('verify:quick — tsc --noEmit (admin-dashboard)')
  run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.app.json'], { cwd: join(ROOT, 'admin-dashboard') })
  run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.node.json'], { cwd: join(ROOT, 'admin-dashboard') })
} else {
  console.log('verify:quick — admin-dashboard tsc skipped')
}

const backendFiles = files
  .filter((f) => isBackend(f) && /\.(ts|js|cjs|mjs)$/.test(f) && existsSync(join(ROOT, f)))
  .map((f) => f.replace(/^backend\//, ''))
const merchantFiles = files
  .filter((f) => (isMerchant(f) || isUiPkg(f)) && /\.(ts|tsx|js|jsx)$/.test(f) && existsSync(join(ROOT, f)))
  .map((f) => (f.startsWith('merchant-app/') ? f.replace(/^merchant-app\//, '') : `../${f}`))

if ((backendChanged || sharedChanged) && backendFiles.length) {
  console.log(`verify:quick — jest unit related (${backendFiles.length} file(s), e2e ignored)`)
  run(
    'npm',
    ['run', 'test', '-w', 'erp-backend', '--', '--findRelatedTests', '--passWithNoTests', ...backendFiles],
    { env: { VERIFY_QUICK: '1' } },
  )
} else {
  console.log('verify:quick — jest skipped')
}

if ((merchantChanged || uiPkgChanged || sharedChanged) && merchantFiles.length) {
  console.log(`verify:quick — vitest related (${merchantFiles.length} file(s))`)
  run('npx', ['vitest', 'related', '--run', '--passWithNoTests', ...merchantFiles], {
    cwd: join(ROOT, 'merchant-app'),
  })
} else {
  console.log('verify:quick — vitest skipped')
}

if (uiChanged || files.some((f) => f.includes('i18n') || f.includes('messages'))) {
  console.log('verify:quick — check:i18n')
  run('npm', ['run', 'check:i18n'])
} else {
  console.log('verify:quick — check:i18n skipped')
}

const elapsedMs = Date.now() - started
const elapsedSec = (elapsedMs / 1000).toFixed(1)
console.log(`verify:quick — total ${elapsedSec}s`)
if (uiOnly && elapsedMs > 90_000) {
  console.error(`verify:quick UI-only exceeded 90s (${elapsedSec}s)`)
  process.exit(1)
}
