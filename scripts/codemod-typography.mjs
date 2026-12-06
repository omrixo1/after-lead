#!/usr/bin/env node
/**
 * Typography codemod — map hardcoded text-[NNpx] / font-bold|extrabold|semibold
 * toward Shopify §10 semantic utilities. Conservative; skips icon/chart sizes.
 *
 * Usage: node scripts/codemod-typography.mjs <dir> [--dry]
 */
import fs from 'node:fs'
import path from 'node:path'

const root = process.argv[2]
const dry = process.argv.includes('--dry')
if (!root) {
  console.error('Usage: node scripts/codemod-typography.mjs <dir> [--dry]')
  process.exit(1)
}

const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git'])
const EXT = new Set(['.tsx', '.ts', '.jsx', '.js', '.css'])

/** Size → default utility (context overrides below). */
const SIZE_MAP = {
  '7px': null, // icon/chart — leave
  '9px': null,
  '10px': 'text-body-xs', // often badges/meta; still xs
  '11px': 'text-body-xs',
  '12px': 'text-body-sm',
  '13px': 'text-body-md',
  '14px': 'text-body-md',
  '15px': 'text-heading-lg',
  '16px': 'text-heading-lg',
  '17px': 'text-heading-lg',
  '18px': 'text-heading-lg',
  '19px': 'text-display-sm',
  '20px': 'text-chart-value',
  '22px': 'text-display-sm',
  '24px': 'text-display-sm',
  '26px': 'text-display-md',
  '28px': 'text-display-sm',
  '30px': 'text-display-md',
  '32px': 'text-display-md',
  '34px': 'text-display-lg',
  '40px': 'text-display-lg',
}

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else if (EXT.has(path.extname(ent.name))) out.push(p)
  }
  return out
}

function contextUtility(px, before, after) {
  const ctx = `${before} ${after}`.toLowerCase()
  if (/badge|pill|counter|cnt\b/.test(ctx) && (px === '11px' || px === '12px')) return 'text-badge'
  if (/\bth\b|table.?header|col.?header|uppercase tracking/.test(ctx) && px === '12px') return 'text-th'
  if (/button|btn|tab\b|segment|filter.?pill/.test(ctx) && (px === '12px' || px === '13px')) return 'text-button'
  if (/page.?title|shell.?topbar|\bh1\b|text-page/.test(ctx) && (px === '13px' || px === '14px' || px === '15px' || px === '17px' || px === '22px'))
    return 'text-page-title'
  if (/kpi.?label|chart.?title|dotted.?underline/.test(ctx)) return 'text-kpi-label'
  if (/kpi.?value|chart.?value|headline/.test(ctx) && (px === '13px' || px === '20px')) return px === '20px' ? 'text-chart-value' : 'text-kpi-value'
  if (/\bdelta\b|↗|↘/.test(ctx) && px === '11px') return 'text-delta'
  if (/nav.?section|section.?label/.test(ctx) && px === '12px') return 'text-nav-section'
  if (/nav.?sub|sidebar.?sub/.test(ctx) && px === '13px') return 'text-nav-sub'
  if (/\bnav\b|sidebar/.test(ctx) && px === '13px') return 'text-nav'
  if (/modal.?title|dialog.?title|settings.?section/.test(ctx) && (px === '15px' || px === '14px')) return 'text-heading-lg'
  if (/empty.?state|hero/.test(ctx) && Number.parseInt(px, 10) >= 18) return 'text-display-sm'
  if (/label/.test(ctx) && px === '13px') return 'text-label'
  if (/label/.test(ctx) && px === '12px') return 'text-label-sm'
  if (/caption|footnote|helper|hint/.test(ctx) && px === '12px') return 'text-details'
  if (/secondary|muted|helper/.test(ctx) && px === '12px') return 'text-body-sm'
  if (/title|heading|card.?title|section.?title/.test(ctx) && (px === '13px' || px === '14px')) return 'text-heading-md'
  return SIZE_MAP[px]
}

function transform(src, file) {
  let text = src
  let sizeHits = 0
  let weightHits = 0
  let skipped = 0

  // text-[NNpx] → semantic (preserve surrounding classes)
  text = text.replace(/text-\[(\d+)px\]/g, (m, n, offset) => {
    const px = `${n}px`
    const before = text.slice(Math.max(0, offset - 80), offset)
    const after = text.slice(offset, offset + m.length + 80)
    // Skip SVG / canvas / chart axis raw sizes in comments already handled
    if (/stroke-width|viewBox|icon-only|\/\* typography-ignore/.test(before + after)) {
      skipped++
      return m
    }
    // Keep very small icon glyph sizes if next to size-* for lucide
    if ((n === '7' || n === '9' || n === '10') && /size-[0-9]|lucide|svg/.test(before + after)) {
      skipped++
      return m
    }
    const util = contextUtility(px, before, after)
    if (!util) {
      skipped++
      return m
    }
    sizeHits++
    return util
  })

  // Drop redundant leading/tracking that utilities already set (best-effort adjacent)
  text = text.replace(
    /\b(text-(?:display|heading|page-title|body|details|button|label|input|badge|th|nav|kpi|chart|delta|period)[\w-]*)\s+leading-\[[^\]]+\]/g,
    '$1',
  )
  text = text.replace(
    /\b(text-(?:display|heading|page-title|body|details|button|label|input|badge|th|nav|kpi|chart|delta|period)[\w-]*)\s+tracking-\[[^\]]+\]/g,
    '$1',
  )
  text = text.replace(
    /\b(text-(?:display|heading|page-title|body|details|button|label|input|badge|th|nav|kpi|chart|delta|period)[\w-]*)\s+leading-(?:none|tight|snug|normal|relaxed|5|4|6)\b/g,
    '$1',
  )

  // Weights: bold/extrabold → medium (or semibold only near KPI/number context)
  const keepSemibold = (ctx) =>
    /kpi|chart.?value|delta|tabular|\.nums|nums\b|money|total|count|order.?#|orderNumber|order-number|font-variant-numeric/.test(
      ctx,
    )

  text = text.replace(/\bfont-extrabold\b/g, (m, offset) => {
    weightHits++
    const ctx = text.slice(Math.max(0, offset - 80), offset + 60).toLowerCase()
    if (keepSemibold(ctx)) return 'font-semibold'
    return 'font-medium'
  })
  text = text.replace(/\bfont-bold\b/g, (m, offset) => {
    weightHits++
    const ctx = text.slice(Math.max(0, offset - 80), offset + 60).toLowerCase()
    if (keepSemibold(ctx)) return 'font-semibold'
    return 'font-medium'
  })
  // Demote leftover font-semibold → medium unless KPI / numeric / order #
  text = text.replace(/\bfont-semibold\b/g, (m, offset) => {
    const ctx = text.slice(Math.max(0, offset - 80), offset + 60).toLowerCase()
    if (keepSemibold(ctx)) return m
    // Keep if already next to a utility that owns 600 (kpi-value, chart-value, delta)
    if (/text-(?:kpi-value|chart-value|delta|display)/.test(ctx)) return m
    weightHits++
    return 'font-medium'
  })

  // Remove font-medium/semibold redundant with utilities that already set weight
  // (utilities include weight — adjacent font-medium is noise)
  text = text.replace(
    /\b(text-(?:display-(?:lg|md|sm)|heading-(?:lg|md|sm)|page-title|button|label|badge|th|nav(?:-sub|-section)?|kpi-label|kpi-value|chart-value|delta))\s+font-(?:medium|semibold|normal)\b/g,
    '$1',
  )
  text = text.replace(
    /\bfont-(?:medium|semibold|normal)\s+(text-(?:display-(?:lg|md|sm)|heading-(?:lg|md|sm)|page-title|button|label|badge|th|nav(?:-sub|-section)?|kpi-label|kpi-value|chart-value|delta))\b/g,
    '$1',
  )
  // body utilities default 400 — strip font-medium from plain body
  text = text.replace(/\b(text-body-(?:lg|md|sm|xs)|text-details|text-field|text-period)\s+font-medium\b/g, '$1')
  text = text.replace(/\bfont-medium\s+(text-body-(?:lg|md|sm|xs)|text-details|text-field|text-period)\b/g, '$1')

  if (text !== src) {
    if (!dry) fs.writeFileSync(file, text)
  }
  return { sizeHits, weightHits, skipped, changed: text !== src }
}

const files = walk(path.resolve(root))
let totals = { files: 0, changed: 0, sizeHits: 0, weightHits: 0, skipped: 0 }
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8')
  if (!/text-\[\d+px\]|font-bold|font-extrabold|font-semibold/.test(src)) continue
  totals.files++
  const r = transform(src, file)
  if (r.changed) totals.changed++
  totals.sizeHits += r.sizeHits
  totals.weightHits += r.weightHits
  totals.skipped += r.skipped
}
console.log(JSON.stringify({ root, dry, ...totals }, null, 2))
