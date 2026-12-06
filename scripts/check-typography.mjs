#!/usr/bin/env node
/**
 * Typography guard — Shopify §10 semantic utilities.
 *
 * Fails on:
 *   - font-bold / font-extrabold in merchant-app/src + packages/ui/src
 *   - text-[NNpx] unless the previous non-empty line contains `typography-ignore`
 *     (icon/badge glyph sizes only)
 *   - text-input: Tailwind also reads it as the `--color-input` border colour (12% white in dark) and the text
 *     disappears; the input font size is `text-field`
 *
 * Usage: node scripts/check-typography.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIRS = ['merchant-app/src', 'packages/ui/src']
const EXT = /\.(tsx?|jsx?|css)$/
const SKIP = new Set(['node_modules', 'dist', 'coverage', '.git'])

const BOLD_RE = /\bfont-(?:bold|extrabold)\b/g
const PX_RE = /text-\[(\d+)px\]/g
const INPUT_COLOR_RE = /(?<![\w-])text-input(?![\w-])/g

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(ent.name)) continue
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(full, out)
    else if (EXT.test(ent.name) && !/\.(test|spec)\.tsx?$/.test(ent.name)) out.push(full)
  }
  return out
}

function prevNonEmpty(lines, idx) {
  for (let i = idx - 1; i >= 0; i--) {
    const t = lines[i].trim()
    if (t) return t
  }
  return ''
}

const errors = []
let pxAllowed = 0

for (const dir of DIRS) {
  const base = path.join(root, dir)
  if (!fs.existsSync(base)) continue
  for (const file of walk(base)) {
    const rel = path.relative(root, file).split(path.sep).join('/')
    const src = fs.readFileSync(file, 'utf8')
    const lines = src.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const lineNo = i + 1
      for (const m of line.matchAll(BOLD_RE)) {
        errors.push(`${rel}:${lineNo}  forbidden weight '${m[0]}' — use font-medium (or font-semibold for KPI/nums only)`)
      }
      for (const _ of line.matchAll(INPUT_COLOR_RE)) {
        errors.push(`${rel}:${lineNo}  'text-input' is the input border colour — use text-field for the input font size`)
      }
      for (const m of line.matchAll(PX_RE)) {
        const prev = prevNonEmpty(lines, i)
        if (/typography-ignore/.test(prev) || /typography-ignore/.test(line)) {
          pxAllowed++
          continue
        }
        errors.push(
          `${rel}:${lineNo}  hardcoded text-[${m[1]}px] — use text-body-* / text-heading-* / … or mark with // typography-ignore`,
        )
      }
    }
  }
}

if (errors.length) {
  console.error(`Typography check failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):\n`)
  for (const e of errors.slice(0, 80)) console.error(`  ${e}`)
  if (errors.length > 80) console.error(`  … +${errors.length - 80} more`)
  process.exit(1)
}

console.log(`Typography check OK (allowed icon/badge px with typography-ignore: ${pxAllowed})`)
