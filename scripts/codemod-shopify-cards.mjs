#!/usr/bin/env node
/**
 * Replace hand-made bordered rounded boxes with Shopify §5 Card chrome classes.
 * Does NOT rewrite JSX structure to <Card> — class-level only (safe UI).
 *
 * Usage: node scripts/codemod-shopify-cards.mjs <dir> [--dry]
 */
import fs from 'node:fs'
import path from 'node:path'

const rootArg = process.argv[2]
const dry = process.argv.includes('--dry')
if (!rootArg) {
  console.error('Usage: node scripts/codemod-shopify-cards.mjs <dir> [--dry]')
  process.exit(1)
}

const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git'])
const EXT = new Set(['.tsx', '.ts', '.jsx', '.js'])

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else if (EXT.has(path.extname(ent.name))) out.push(p)
  }
  return out
}

/**
 * Heuristic: class chunks that look like cards/panels (not inputs/buttons/badges).
 * Skip if h-7/h-8/h-9 (controls), rounded-full (pills), or input/button context nearby.
 */
function transform(src) {
  let text = src
  let hits = 0

  // Outer card: rounded-(lg|xl|2xl) + border + bg surface/card/white → Card default
  text = text.replace(
    /\brounded-(?:lg|xl|2xl)\b([^"'`]*?)\bborder(?:-\w+)?\b([^"'`]*?)\b(?:bg-surface(?:-2)?|bg-card|bg-background)\b/g,
    (m, a, b, offset) => {
      const ctx = text.slice(Math.max(0, offset - 40), offset + m.length + 40)
      if (/\bh-[789]\b|rounded-full|input|button|badge|pill|tab\b|shopify-card-ignore/.test(ctx)) return m
      if (/\bshadow-card\b|\bdata-slot="card"/.test(m)) return m
      hits++
      // Drop border* tokens, force radius 20 + shadow-card
      let out = m
        .replace(/\brounded-(?:lg|xl|2xl)\b/, 'rounded-[20px]')
        .replace(/\bborder(?:-[a-z0-9\[\]\/.-]+)?\b/g, '')
        .replace(/\bring-1\b/g, '')
        .replace(/\bring-(?:foreground|black|white|default)\/?\d*\b/g, '')
      if (!/\bshadow-card\b/.test(out)) out += ' shadow-card'
      if (!/\bborder-0\b/.test(out)) out += ' border-0'
      return out.replace(/\s+/g, ' ').trim()
    },
  )

  // Inner tiles: rounded-(md|lg) + border + bg-fill/surface-secondary → subtle
  text = text.replace(
    /\brounded-(?:md|lg)\b([^"'`]*?)\bborder(?:-\w+)?\b([^"'`]*?)\b(?:bg-fill|bg-surface-secondary|bg-muted|bg-surface-hover)\b/g,
    (m, a, b, offset) => {
      const ctx = text.slice(Math.max(0, offset - 40), offset + m.length + 40)
      if (/\bh-[789]\b|rounded-full|input|button|badge|shopify-card-ignore/.test(ctx)) return m
      hits++
      let out = m
        .replace(/\brounded-(?:md|lg)\b/, 'rounded-xl')
        .replace(/\bborder(?:-[a-z0-9\[\]\/.-]+)?\b/g, '')
        .replace(/\bshadow-card\b/g, '')
        .replace(/\bshadow-sm\b/g, '')
      if (!/\bbg-surface-secondary\b/.test(out) && !/\bbg-fill\b/.test(out)) out += ' bg-surface-secondary'
      if (!/\bborder-0\b/.test(out)) out += ' border-0'
      if (!/\bshadow-none\b/.test(out)) out += ' shadow-none'
      return out.replace(/\s+/g, ' ').trim()
    },
  )

  // Bare bordered panels with padding that look like cards: rounded-xl border p-4/p-5
  text = text.replace(
    /\brounded-(?:xl|2xl)\b([^"'`]*?)\bborder(?:-default|-subtle)?\b([^"'`]*?)\b(p-[456]|p-5|px-5|py-5)\b/g,
    (m, a, b, pad, offset) => {
      const ctx = text.slice(Math.max(0, offset - 40), offset + m.length + 40)
      if (/\bh-[789]\b|rounded-full|input|button|shopify-card-ignore|border-dashed/.test(ctx)) return m
      if (/\bshadow-card\b/.test(m)) return m
      hits++
      let out = m
        .replace(/\brounded-(?:xl|2xl)\b/, 'rounded-[20px]')
        .replace(/\bborder(?:-default|-subtle)?\b/g, 'border-0')
      if (!/\bshadow-card\b/.test(out)) out += ' shadow-card'
      return out.replace(/\s+/g, ' ').trim()
    },
  )

  return { text, hits, changed: text !== src }
}

const files = walk(path.resolve(rootArg))
const totals = { files: 0, changed: 0, hits: 0 }
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8')
  if (!/rounded-(?:md|lg|xl|2xl)/.test(src) || !/\bborder\b/.test(src)) continue
  totals.files++
  const r = transform(src)
  if (r.changed) {
    totals.changed++
    totals.hits += r.hits
    if (!dry) fs.writeFileSync(file, r.text)
  }
}
console.log(JSON.stringify({ root: rootArg, dry, ...totals }, null, 2))
