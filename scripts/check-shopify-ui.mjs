#!/usr/bin/env node
/**
 * Shopify 2026 UI guard (extends typography check).
 *
 * Fails on merchant-app/src + packages/ui/src:
 *   1. font-bold / font-extrabold
 *   2. text-[NNpx] without typography-ignore on previous non-empty line
 *   3. Raw Tailwind palette colours (neutral|slate|gray|…-NNN)
 *      unless previous line has shopify-color-ignore
 *   4. Hex colours in className utilities (bg-[#…], text-[#…])
 *      unless previous line has shopify-color-ignore
 *   5. Hand-made bordered boxes outside packages/ui:
 *      rounded-(md|lg|xl|2xl) … border  (same line / class string)
 *      unless previous line has shopify-card-ignore
 *
 * Usage: node scripts/check-shopify-ui.mjs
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
const PALETTE_RE =
  /\b(?:bg|text|border|ring|from|to|via|divide|outline|fill|stroke)-(?:neutral|slate|gray|zinc|stone|emerald|amber|rose|sky|blue|green|red|orange|violet|cyan|yellow|lime|teal|indigo|fuchsia|pink|purple)-\d{2,3}\b/g
const HEX_RE = /\b(?:bg|text|border|ring|from|to|via|fill|stroke)-\[#[0-9a-fA-F]{3,8}\]/g
const BOX_RE = /\brounded-(?:md|lg|xl|2xl)\b(?=[^"'`\n]{0,120}\bborder\b)|\bborder\b(?=[^"'`\n]{0,120}\brounded-(?:md|lg|xl|2xl)\b)/g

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
const allowed = { px: 0, palette: 0, hex: 0, box: 0 }

for (const dir of DIRS) {
  const base = path.join(root, dir)
  if (!fs.existsSync(base)) continue
  const inUiPkg = dir.startsWith('packages/ui')
  for (const file of walk(base)) {
    const rel = path.relative(root, file).split(path.sep).join('/')
    const src = fs.readFileSync(file, 'utf8')
    const lines = src.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const lineNo = i + 1
      const prev = prevNonEmpty(lines, i)

      for (const m of line.matchAll(BOLD_RE)) {
        errors.push(`${rel}:${lineNo}  forbidden weight '${m[0]}'`)
      }
      for (const m of line.matchAll(PX_RE)) {
        if (/typography-ignore/.test(prev) || /typography-ignore/.test(line)) {
          allowed.px++
          continue
        }
        errors.push(`${rel}:${lineNo}  hardcoded text-[${m[1]}px] — use text-body-* / … or // typography-ignore`)
      }
      for (const m of line.matchAll(PALETTE_RE)) {
        if (/shopify-color-ignore/.test(prev) || /shopify-color-ignore/.test(line)) {
          allowed.palette++
          continue
        }
        errors.push(`${rel}:${lineNo}  raw palette '${m[0]}' — use bg-surface/fill/ink/tone-* or // shopify-color-ignore`)
      }
      for (const m of line.matchAll(HEX_RE)) {
        if (/shopify-color-ignore/.test(prev) || /shopify-color-ignore/.test(line)) {
          allowed.hex++
          continue
        }
        errors.push(`${rel}:${lineNo}  hex colour '${m[0]}' — use a semantic token or // shopify-color-ignore`)
      }
      // Bordered panel boxes (not fields/pills) — skip inside packages/ui
      if (!inUiPkg) {
        const looksLikePanel =
          /\brounded-(?:md|lg|xl|2xl)\b/.test(line) &&
          /\bborder\b/.test(line) &&
          /\b(?:bg-surface|bg-card|bg-background|bg-popover|p-[4-8]|px-[4-8]|py-[4-8]|shadow)\b/.test(line)
        if (looksLikePanel) {
          if (/shopify-card-ignore/.test(prev) || /shopify-card-ignore/.test(line)) {
            allowed.box++
          } else if (/\b(?:h-[6789]|rounded-full|shadow-field|shadow-card|border-0)\b/.test(line)) {
            allowed.box++
          } else {
            errors.push(
              `${rel}:${lineNo}  bordered rounded panel — use <Card> / variant="subtle" or // shopify-card-ignore`,
            )
          }
        }
      }
    }
  }
}

if (errors.length) {
  console.error(`Shopify UI check failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):\n`)
  for (const e of errors.slice(0, 100)) console.error(`  ${e}`)
  if (errors.length > 100) console.error(`  … +${errors.length - 100} more`)
  process.exit(1)
}

console.log(
  `Shopify UI check OK (ignored: px=${allowed.px} palette=${allowed.palette} hex=${allowed.hex} box=${allowed.box})`,
)
