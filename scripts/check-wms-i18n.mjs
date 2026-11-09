#!/usr/bin/env node
/**
 * CI: WMS i18n hygiene
 * 1) FR / EN / AR key parity in the WMS message files (layout designer + structure)
 * 2) Fail on likely user-visible string literals in the WMS layout + structure .tsx
 * 3) --audit: report other frontend modules (non-failing)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const messageFiles = [
  path.join(root, 'merchant-app/src/lib/wms-layout-messages.ts'),
  path.join(root, 'merchant-app/src/lib/wms-structure-messages.ts'),
]
const scannedRoots = [
  path.join(root, 'merchant-app/src/pages/wms/layout'),
  path.join(root, 'merchant-app/src/pages/wms/structure'),
]
const pagesRoot = path.join(root, 'merchant-app/src/pages')
const audit = process.argv.includes('--audit')

function extractLocaleKeys(src, locale) {
  const alt =
    locale === 'ar'
      ? /ar:\s*\{([\s\S]*?)\n\s*\},\s*\n\} as const/
      : locale === 'fr'
        ? /fr:\s*\{([\s\S]*?)\n\s*\},\s*en:/
        : /en:\s*\{([\s\S]*?)\n\s*\},\s*ar:/
  const m = src.match(alt)
  if (!m) return null
  const keys = new Set()
  for (const km of m[1].matchAll(/'([^']+)':/g)) keys.add(km[1])
  return keys
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    const st = fs.statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (name.endsWith('.tsx')) out.push(p)
  }
  return out
}

const ALLOW_EXACT = new Set([
  'Draft',
  'X',
  'Y',
  'W',
  'H',
  'N',
  'OK',
  'Esc',
  'Enter',
  'F8',
  'Tab',
  'Space',
  'ALL',
  'STORAGE',
  'ZONE',
  'DOOR',
  'WALL',
  'Storage',
  'Storage area', // persisted element default name; UI chrome uses t()
])

/** History / undo labels — not end-user chrome; tracked separately. */
const HISTORY_PREFIX =
  /^(Add |Edit |Move |Delete |Duplicate|Rotate|Align|Array|Paste|Nudge|Unlock|Lock|Toggle|Reorder|Rename|Ready |Resize |Angle |Publish|Save)/

function looksLikeUiCopy(s) {
  const t = s.trim()
  if (t.length < 4) return false
  if (ALLOW_EXACT.has(t)) return false
  if (HISTORY_PREFIX.test(t)) return false
  if (/^(does not|layout tables|relation|p2021|warehouselayout)/i.test(t)) return false
  if (/^(Escape|Shift|Backspace|Delete|Arrow|ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Meta|Control|Alt)$/.test(t))
    return false
  if (/^(rgba?\(|hsla?\(|ui-monospace|SFMono|Menlo|monospace)/i.test(t)) return false
  if (/failed$/i.test(t) && /^(Load|Save|Live|Preview|Diff|Publish|Layout)/i.test(t)) {
    // still UI — keep flagging toast messages
  } else if (/^[a-z]+(-[a-z0-9:[\]/%.]+)+$/.test(t)) return false
  if (/^(flex|grid|group |text-|bg-|border-|ring-|absolute|relative|pointer|font-|min-|max-|w-|h-|ms-|me-|px-|py-|mt-|mb-|rounded)/.test(t))
    return false
  if (t.includes(' || ') || t.includes(' && ') || t.includes('===') || t.includes('fontStyle=')) return false
  if (t.includes('}-{') || t.includes('? "') || t.includes('? \'') || t.includes('}-{item')) return false
  if (t.startsWith('}-') || t.includes('.entrance')) return false
  if (t.includes('modeParam') || t.includes('? mode')) return false
  if (!/[A-Za-z]/.test(t)) return false
  if (/\s/.test(t)) return /[A-Za-z]{3,}/.test(t)
  return /^[A-Z][a-z]{3,}/.test(t)
}

function scanFile(file) {
  const src = fs.readFileSync(file, 'utf8')
  const findings = []
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
  const lines = stripped.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/\bt\s*\(|\btranslate\s*\(/.test(line)) continue
    if (/className\s*=/.test(line)) continue
    if (/^\s*import\b|from ['"]/.test(line)) continue
    if (/console\.(log|warn|error)/.test(line)) continue
    let m
    const re = /["']([^"']{3,})["']/g
    while ((m = re.exec(line))) {
      const s = m[1]
      if (!looksLikeUiCopy(s)) continue
      findings.push({ line: i + 1, text: s })
    }
  }
  return findings
}

let failed = false
let keyCount = 0
for (const file of messageFiles) {
  const src = fs.readFileSync(file, 'utf8')
  const fr = extractLocaleKeys(src, 'fr')
  const en = extractLocaleKeys(src, 'en')
  const ar = extractLocaleKeys(src, 'ar')
  if (!fr || !en || !ar) {
    console.error(`check-wms-i18n: failed to parse locales in ${path.relative(root, file)}`)
    process.exit(1)
  }
  keyCount += fr.size
  checkParity(fr, en, ar, path.basename(file))
}

function checkParity(fr, en, ar, file) {
  diffKeys(fr, en, `EN (${file})`)
  diffKeys(fr, ar, `AR (${file})`)
  diffKeys(en, fr, `FR vs EN (${file})`)
  diffKeys(ar, fr, `FR vs AR (${file})`)
}

function diffKeys(a, b, label) {
  const missing = [...a].filter((k) => !b.has(k)).sort()
  if (missing.length) {
    failed = true
    console.error(`Missing in ${label} (${missing.length}):`)
    for (const k of missing.slice(0, 40)) console.error(`  - ${k}`)
    if (missing.length > 40) console.error(`  … +${missing.length - 40} more`)
  }
}
const layoutFiles = scannedRoots.flatMap((dir) => walk(dir))
const hits = []
for (const f of layoutFiles) {
  for (const h of scanFile(f)) {
    hits.push({ file: path.relative(root, f), ...h })
  }
}

if (hits.length) {
  failed = true
  console.error(`\nHardcoded WMS UI strings (${hits.length}):`)
  for (const h of hits.slice(0, 80)) {
    console.error(`  ${h.file}:${h.line}  "${h.text}"`)
  }
  if (hits.length > 80) console.error(`  … +${hits.length - 80} more`)
}

if (audit) {
  const byModule = new Map()
  for (const f of walk(pagesRoot)) {
    const rel = path.relative(pagesRoot, f)
    const mod = rel.split(path.sep)[0] || rel
    const found = scanFile(f)
    if (!found.length) continue
    byModule.set(mod, (byModule.get(mod) || 0) + found.length)
  }
  console.log('\n--- Frontend i18n audit (candidate literals; not failing) ---')
  const ranked = [...byModule.entries()].sort((a, b) => b[1] - a[1])
  for (const [mod, n] of ranked) console.log(`  ${mod}: ~${n} candidate string(s)`)
  console.log(`Modules with candidates: ${ranked.length}`)
}

if (failed) {
  console.error('\ncheck-wms-i18n: FAILED')
  process.exit(1)
}
console.log(
  `check-wms-i18n: OK (${keyCount} keys × FR/EN/AR, ${layoutFiles.length} WMS tsx scanned)`,
)
