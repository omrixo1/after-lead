#!/usr/bin/env node
/**
 * Map raw Tailwind palette / hex colours → Shopify §1 semantic tokens.
 * Usage: node scripts/codemod-shopify-colors.mjs <dir> [--dry]
 */
import fs from 'node:fs'
import path from 'node:path'

const root = process.argv[2]
const dry = process.argv.includes('--dry')
if (!root) {
  console.error('Usage: node scripts/codemod-shopify-colors.mjs <dir> [--dry]')
  process.exit(1)
}

const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git'])
const EXT = new Set(['.tsx', '.ts', '.jsx', '.js', '.css'])

/** Prefix groups → tone family */
const STATUS = {
  emerald: 'success',
  green: 'success',
  lime: 'success',
  sky: 'info',
  blue: 'info',
  cyan: 'info',
  indigo: 'info',
  teal: 'info',
  amber: 'warning',
  orange: 'warning',
  rose: 'critical',
  red: 'critical',
  fuchsia: 'critical',
  pink: 'critical',
  yellow: 'caution',
  violet: 'caution',
  purple: 'caution',
}

const NEUTRAL = new Set(['neutral', 'gray', 'slate', 'zinc', 'stone'])

const HEX_MAP = [
  [/#[fF]{3,8}\b/, 'bg-surface'],
  [/#f7f7f7\b/i, 'surface-secondary'],
  [/#f2f2f2\b/i, 'fill'],
  [/#ebebeb\b/i, 'fill-hover'],
  [/#dddddd\b/i, 'fill-active'],
  [/#101010\b/i, 'ink'],
  [/#0a0a0a\b/i, 'surface-0'],
  [/#4a4a4a\b/i, 'ink-secondary'],
  [/#a6a6a6\b/i, 'ink-disabled'],
  [/#fc5a31\b/i, 'brand-orange'],
  [/#ffbf80\b/i, 'tone-warning'],
  [/#6f2e01\b/i, 'tone-warning-fg'],
  [/#8ce1f8\b/i, 'tone-info'],
  [/#01596f\b/i, 'tone-info-fg'],
  [/#b3f782\b/i, 'tone-success'],
  [/#214b03\b/i, 'tone-success-fg'],
  [/#ffd0cc\b/i, 'tone-critical'],
  [/#7e100c\b/i, 'tone-critical-fg'],
  [/#ffe45c\b/i, 'tone-caution'],
  [/#574100\b/i, 'tone-caution-fg'],
]

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else if (EXT.has(path.extname(ent.name))) out.push(p)
  }
  return out
}

function neutralToken(prefix, shade, ctx) {
  const n = Number(shade)
  const isBg = /^(bg|from|to|via|fill|outline)$/.test(prefix)
  const isBorder = /^(border|divide|ring|outline)$/.test(prefix)
  const isText = prefix === 'text' || prefix === 'decoration' || prefix === 'placeholder'
  const hover = /hover|active|focus|group-hover|data-\[state=/.test(ctx)

  if (isBorder) {
    if (n <= 100) return `${prefix}-subtle`
    if (n <= 300) return `${prefix}-default`
    return `${prefix}-default`
  }
  if (isText || prefix === 'placeholder') {
    if (n <= 400) return prefix === 'placeholder' ? 'placeholder:text-ink-disabled' : 'text-ink-disabled'
    if (n <= 500) return 'text-ink-secondary'
    return 'text-ink'
  }
  if (isBg || prefix === 'fill' || prefix === 'stroke') {
    if (hover && n <= 200) return `${prefix === 'bg' ? 'bg' : prefix}-surface-hover`
    if (n <= 100) return n === 50 ? 'bg-surface-secondary' : 'bg-fill'
    if (n <= 200) return 'bg-fill-hover'
    if (n <= 300) return 'bg-fill-active'
    if (n >= 800) return 'bg-surface-0'
    if (n >= 600) return 'bg-fill-active'
    return 'bg-fill'
  }
  return null
}

function statusToken(prefix, family, shade) {
  const n = Number(shade)
  const tone = STATUS[family]
  if (!tone) return null
  // Light pastel shades → bg tone; dark text shades → fg
  if (prefix === 'text' || prefix === 'decoration') {
    if (n >= 600) return `text-tone-${tone}-fg`
    if (n >= 400) return `text-tone-${tone}-fg`
    return `text-tone-${tone}`
  }
  if (prefix === 'border' || prefix === 'ring' || prefix === 'divide' || prefix === 'outline') {
    return `${prefix}-tone-${tone}`
  }
  if (prefix === 'bg' || prefix === 'from' || prefix === 'to' || prefix === 'via' || prefix === 'fill') {
    if (n >= 600) return `bg-tone-${tone}-fg`
    return `bg-tone-${tone}`
  }
  return null
}

function transform(src) {
  let text = src
  let hits = 0
  let skipped = 0

  // Strip dark: palette companions when we replace the light token (best-effort pass after)
  // 1) Raw palette classes with optional opacity / dark: / hover: prefixes
  text = text.replace(
    /((?:(?:dark|hover|focus|active|focus-visible|group-hover|group-focus|data-\[[^\]]+\]|aria-\[[^\]]+\]):)*)(bg|text|border|ring|from|to|via|divide|outline|fill|stroke|placeholder|decoration)-(neutral|slate|gray|zinc|stone|emerald|amber|rose|sky|blue|green|red|orange|violet|cyan|yellow|lime|teal|indigo|fuchsia|pink|purple)-(\d{2,3})((?:\/\d{1,3})?)/g,
    (m, mods, prefix, family, shade, opacity, offset) => {
      const before = text.slice(Math.max(0, offset - 60), offset)
      // Skip only real chart/illustration colour props — not typography token `text-chart-value`
      if (
        /shopify-color-ignore|recharts|AvatarHue|AVATAR_HUES|stroke=|fill=\{/.test(before + m) ||
        /(?:^|[\s"`'])(?:stroke|fill|stopColor|color)-(?:neutral|slate|gray)/.test(before)
      ) {
        skipped++
        return m
      }
      // brand orange stays via brand token
      if (family === 'orange' && /brand|accent|logo|marker|progress/.test(before)) {
        skipped++
        return m
      }

      let token = null
      if (NEUTRAL.has(family)) {
        // placeholder:text-neutral-400 special-cased in neutralToken
        if (prefix === 'placeholder') {
          token = 'placeholder:text-ink-disabled'
        } else {
          token = neutralToken(prefix, shade, mods + before)
        }
      } else {
        token = statusToken(prefix, family, shade)
      }
      if (!token) {
        skipped++
        return m
      }

      // Drop dark: / redundant state if token already handles light+dark
      const keepMods = (mods || '')
        .split(/(?=:)/)
        .join('')
        .replace(/dark:/g, '')
        // Keep hover/focus/active/group-*
        .replace(/^:+/, '')

      // Rebuild mods without dark:
      const cleaned = (mods || '').replace(/dark:/g, '')
      hits++
      // Avoid double prefix on placeholder
      if (token.startsWith('placeholder:')) return cleaned.replace(/placeholder:$/, '') + token
      return cleaned + token + (opacity || '')
    },
  )

  // 2) Hex arbitrary values bg-[#…] text-[#…]
  text = text.replace(
    /((?:(?:dark|hover|focus|active|focus-visible|group-hover):)*)(bg|text|border|ring|from|to|via|fill|stroke)-\[(#[0-9a-fA-F]{3,8})\]/g,
    (m, mods, prefix, hex) => {
      const cleaned = (mods || '').replace(/dark:/g, '')
      const h = hex.toLowerCase()
      // Brand orange
      if (h === '#fc5a31' || h === '#f07a5f') {
        hits++
        return cleaned + `${prefix}-brand-orange`
      }
      for (const [re, name] of HEX_MAP) {
        if (re.test(hex)) {
          hits++
          if (name === 'bg-surface' && prefix === 'bg') return cleaned + 'bg-surface'
          if (name.startsWith('tone-')) {
            if (prefix === 'text') return cleaned + (name.endsWith('-fg') ? `text-${name}` : `text-${name}-fg`)
            if (prefix === 'bg') return cleaned + (name.endsWith('-fg') ? `bg-${name}` : `bg-${name}`)
            return cleaned + `${prefix}-${name}`
          }
          if (name === 'ink' || name === 'ink-secondary' || name === 'ink-disabled') {
            return cleaned + (prefix === 'text' ? `text-${name}` : `${prefix}-${name}`)
          }
          if (name === 'surface-0') return cleaned + (prefix === 'bg' ? 'bg-surface-0' : `${prefix}-surface-0`)
          if (name === 'surface-secondary' || name === 'fill' || name === 'fill-hover' || name === 'fill-active') {
            return cleaned + (prefix === 'bg' ? `bg-${name}` : `${prefix}-${name}`)
          }
          if (name === 'brand-orange') return cleaned + `${prefix}-brand-orange`
        }
      }
      // Fallback neutrals by luminance heuristic
      if (/^#([0-9a-f]{6})$/i.test(hex)) {
        const full = hex.slice(1)
        const r = parseInt(full.slice(0, 2), 16)
        const g = parseInt(full.slice(2, 4), 16)
        const b = parseInt(full.slice(4, 6), 16)
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
        hits++
        if (prefix === 'text') {
          if (lum > 0.7) return cleaned + 'text-ink'
          if (lum > 0.4) return cleaned + 'text-ink-secondary'
          return cleaned + 'text-ink'
        }
        if (prefix === 'bg') {
          if (lum > 0.93) return cleaned + 'bg-surface'
          if (lum > 0.85) return cleaned + 'bg-surface-secondary'
          if (lum > 0.7) return cleaned + 'bg-fill'
          if (lum < 0.15) return cleaned + 'bg-surface-0'
          return cleaned + 'bg-fill-active'
        }
        if (prefix === 'border' || prefix === 'ring') return cleaned + `${prefix}-default`
      }
      skipped++
      return m
    },
  )

  // 3) bg-white / bg-black / text-white (common)
  text = text.replace(
    /((?:(?:dark|hover|focus|active|focus-visible|group-hover):)*)(bg|text|border)-(white|black)((?:\/\d{1,3})?)/g,
    (m, mods, prefix, color, opacity) => {
      const cleaned = (mods || '').replace(/dark:/g, '')
      hits++
      if (color === 'white') {
        if (prefix === 'bg') return cleaned + 'bg-surface' + (opacity || '')
        if (prefix === 'text') return cleaned + 'text-ink' + (opacity || '')
        return cleaned + `${prefix}-default`
      }
      // black
      if (prefix === 'bg') return cleaned + 'bg-surface-0' + (opacity || '')
      if (prefix === 'text') return cleaned + 'text-ink' + (opacity || '')
      return cleaned + `${prefix}-default`
    },
  )

  // 4) Orphan dark:text-ink / dark:bg-surface left from partial edits — strip lone dark: semantic duplicates
  text = text.replace(
    /\bdark:(bg-surface(?:-secondary|-hover|-0)?|bg-fill(?:-hover|-active)?|text-ink(?:-secondary|-disabled)?|border-default|border-subtle|bg-tone-\w+|text-tone-\w+)\b/g,
    '',
  )
  text = text.replace(/  +/g, ' ')

  return { text, hits, skipped, changed: text !== src }
}

const files = walk(path.resolve(root))
const totals = { files: 0, changed: 0, hits: 0, skipped: 0 }
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8')
  if (!/(neutral|slate|gray|zinc|stone|emerald|amber|rose|sky|blue|green|red|orange|violet|cyan|yellow|lime|teal|indigo|fuchsia|pink|purple)-\d{2,3}|\[#[0-9a-fA-F]{3,8}\]|\b(bg|text|border)-(white|black)\b/.test(src))
    continue
  totals.files++
  const r = transform(src)
  if (r.changed) {
    totals.changed++
    if (!dry) fs.writeFileSync(file, r.text)
  }
  totals.hits += r.hits
  totals.skipped += r.skipped
}
console.log(JSON.stringify({ root, dry, ...totals }, null, 2))
