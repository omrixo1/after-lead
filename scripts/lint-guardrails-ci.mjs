#!/usr/bin/env node
/**
 * CI: run focused guardrails eslint only on .ts/.tsx changed vs base.
 * Pre-commit (lint-staged) already covers staged files; this mirrors that
 * without failing on legacy debt outside the diff.
 */
import { execSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

function sh(cmd) {
  return execSync(cmd, { encoding: 'utf8' }).trim()
}

const eventName = process.env.GITHUB_EVENT_NAME ?? ''
let base = process.env.GUARDRAILS_BASE ?? ''

if (!base) {
  if (eventName === 'pull_request' && process.env.GITHUB_BASE_REF) {
    base = `origin/${process.env.GITHUB_BASE_REF}`
  } else if (process.env.GITHUB_EVENT_BEFORE && /^[0-9a-f]{40}$/i.test(process.env.GITHUB_EVENT_BEFORE) && process.env.GITHUB_EVENT_BEFORE !== '0000000000000000000000000000000000000000') {
    base = process.env.GITHUB_EVENT_BEFORE
  } else if (existsSync('.git')) {
    try {
      base = sh('git merge-base HEAD origin/main 2>/dev/null || git merge-base HEAD main 2>/dev/null || echo HEAD~1')
    } catch {
      base = 'HEAD~1'
    }
  }
}

if (!base) {
  console.log('lint:guardrails (CI): no base ref — running full tree (errors only)')
  const r = spawnSync(
    'npx',
    [
      'eslint',
      '-c',
      'eslint.guardrails.config.mjs',
      '--quiet',
      '--no-error-on-unmatched-pattern',
      'merchant-app/src/**/*.{ts,tsx}',
      'admin-dashboard/src/**/*.{ts,tsx}',
      'packages/ui/src/**/*.{ts,tsx}',
    ],
    { stdio: 'inherit', shell: process.platform === 'win32' },
  )
  process.exit(r.status ?? 1)
}

let files = []
try {
  const out = sh(`git diff --name-only --diff-filter=ACMR ${base}...HEAD`)
  files = out
    .split('\n')
    .map((f) => f.trim())
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .filter((f) =>
      /^(merchant-app|admin-dashboard|packages\/ui)\//.test(f),
    )
    .filter((f) => existsSync(f))
} catch (e) {
  console.warn('lint:guardrails (CI): diff failed, skipping', e.message)
  process.exit(0)
}

if (files.length === 0) {
  console.log('lint:guardrails (CI): no changed TS/TSX in scope — ok')
  process.exit(0)
}

console.log(`lint:guardrails (CI): ${files.length} file(s) vs ${base}`)
const r = spawnSync(
  'npx',
  ['eslint', '-c', 'eslint.guardrails.config.mjs', '--quiet', ...files],
  { stdio: 'inherit', shell: process.platform === 'win32' },
)
process.exit(r.status ?? 1)
