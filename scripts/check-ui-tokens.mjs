#!/usr/bin/env node
/**
 * Soft lint: flag hardcoded hex colors and arbitrary px outside packages/ui.
 * Exit 0 with warnings for now (tighten to exit 1 after full migration).
 */
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const globs = [
  'merchant-app/src/**/*.{ts,tsx}',
  'admin-dashboard/src/**/*.{ts,tsx}',
]

let out = ''
try {
  out = execSync(
    `rg -n --glob '!**/node_modules/**' -e '#[0-9a-fA-F]{3,8}\\b' -e 'text-\\[[0-9]+px\\]' -e 'h-\\[[0-9]+px\\]' -e 'bg-\\[#' ${globs.join(' ')} || true`,
    { cwd: root, encoding: 'utf8', shell: '/bin/zsh' },
  )
} catch (e) {
  out = e.stdout?.toString?.() || ''
}

const lines = out
  .split('\n')
  .filter(Boolean)
  .filter((l) => !l.includes('packages/ui'))
  .filter((l) => !l.includes('.test.'))
  .filter((l) => !l.includes('.spec.'))

if (lines.length) {
  console.warn(`[check-ui-tokens] ${lines.length} ad-hoc style hits outside packages/ui (warn):`)
  for (const l of lines.slice(0, 40)) console.warn(' ', l)
  if (lines.length > 40) console.warn(`  … +${lines.length - 40} more`)
} else {
  console.log('[check-ui-tokens] clean')
}

process.exit(0)
