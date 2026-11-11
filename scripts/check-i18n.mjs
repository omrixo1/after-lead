#!/usr/bin/env node
/**
 * CI: i18n hygiene for the merchant app and the admin console.
 *
 * 1) FR / EN / AR key parity per app: lib/i18n.ts + every lib/*-messages.ts (`X_I18N = { fr, en, ar }`),
 *    plus the shared dictionaries in packages/shared/src/*-messages.ts (merchant app).
 * 2) Hardcoded user-visible strings in every .tsx and .ts under <app>/src
 *    (quoted literals + JSX text; .ts files: quoted/template literals only),
 *    ratcheted against the app's baseline file:
 *    - a file may never have MORE candidates than its baseline (new copy must use t()),
 *    - a file with FEWER candidates must lower its baseline (`--update-baseline`),
 *    - strictDirs (merchant WMS .ts/.tsx) must have zero, whatever the baseline says; designer
 *      history labels are user-visible there, so HISTORY_PREFIX does not exempt them.
 *    Files holding persisted/matched data values (never rendered) opt out with a
 *    first-lines comment containing `i18n-ignore-file`.
 *
 * Flags: --audit (per-module report), --list <path-substring> (print hits), --update-baseline.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TARGETS = [
  {
    name: 'merchant-app',
    src: path.join(root, 'merchant-app/src'),
    baseline: path.join(root, 'scripts/i18n-baseline.json'),
    strictDirs: ['pages/wms/', 'components/wms/'],
    /** `*-messages.ts` dictionaries in packages/shared spread into the merchant `i18n.ts`. */
    sharedDictDirs: [path.join(root, 'packages/shared/src')],
  },
  {
    name: 'admin-dashboard',
    src: path.join(root, 'admin-dashboard/src'),
    baseline: path.join(root, 'scripts/i18n-baseline-admin.json'),
    strictDirs: [],
  },
]
const SKIP = [
  /\.(test|spec)\.tsx?$/,
  /\.d\.ts$/,
  /^pages\/e2e\//,
  /^pages\/_ui\//, // internal component gallery (dev + owners), not product UI
  /^test\//,
  /^lib\/i18n\.ts$/,
  /^lib\/[^/]+-messages\.ts$/,
]

const args = process.argv.slice(2)
const audit = args.includes('--audit')
const updateBaseline = args.includes('--update-baseline')
const listIdx = args.indexOf('--list')
const listFilter = listIdx >= 0 ? args[listIdx + 1] : null

let failed = false
const fail = (msg) => {
  failed = true
  console.error(msg)
}

// ---------------------------------------------------------------- 1) parity

function diffKeys(a, b, label) {
  const missing = [...a].filter((k) => !b.has(k)).sort()
  if (!missing.length) return
  fail(`Missing in ${label} (${missing.length}):`)
  for (const k of missing.slice(0, 40)) console.error(`  - ${k}`)
  if (missing.length > 40) console.error(`  … +${missing.length - 40} more`)
}

function checkParity(fr, en, ar, file) {
  diffKeys(fr, en, `EN (${file})`)
  diffKeys(fr, ar, `AR (${file})`)
  diffKeys(en, fr, `FR vs EN (${file})`)
  diffKeys(ar, fr, `FR vs AR (${file})`)
}

/** lib/i18n.ts: top-level `  fr: {` / `  en: {` / `  ar: {` blocks, keys at 4-space indent. */
function mainDictionaryKeys(libDir) {
  const lines = fs.readFileSync(path.join(libDir, 'i18n.ts'), 'utf8').split('\n')
  const start = (loc) => lines.findIndex((l) => l === `  ${loc}: {`)
  const fr = start('fr')
  const en = start('en')
  const ar = start('ar')
  const end = lines.findIndex((l, i) => i > ar && /^}( as const.*)?$/.test(l))
  if (fr < 0 || en < 0 || ar < 0 || end < 0) return null
  const keys = (from, to) => {
    const set = new Set()
    for (let i = from; i < to; i++) {
      const m = lines[i].match(/^ {4}(?:'([^']+)'|"([^"]+)"|\.\.\.([A-Z_]+_I18N)\.\w+)/)
      if (m) set.add(m[1] ?? m[2] ?? `...${m[3]}`)
    }
    return set
  }
  return { fr: keys(fr, en), en: keys(en, ar), ar: keys(ar, end) }
}

function moduleDictionaryKeys(src) {
  const block = (re) => {
    const m = src.match(re)
    if (!m) return null
    const set = new Set()
    for (const km of m[1].matchAll(/^\s*'([^']+)':/gm)) set.add(km[1])
    return set
  }
  const fr = block(/fr:\s*\{([\s\S]*?)\n\s*\},\s*en:/)
  const en = block(/en:\s*\{([\s\S]*?)\n\s*\},\s*ar:/)
  const ar = block(/ar:\s*\{([\s\S]*?)\n\s*\},\s*\n\} as const/)
  return fr && en && ar ? { fr, en, ar } : null
}

function checkTargetParity(target) {
  const libDir = path.join(target.src, 'lib')
  let keyCount = 0
  const main = mainDictionaryKeys(libDir)
  if (!main) fail(`check-i18n: failed to parse ${target.name} lib/i18n.ts locales`)
  else {
    keyCount += main.fr.size
    checkParity(main.fr, main.en, main.ar, `${target.name} i18n.ts`)
  }
  for (const dir of [libDir, ...(target.sharedDictDirs ?? [])]) {
    const rel = path.relative(root, dir)
    for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('-messages.ts'))) {
      const src = fs.readFileSync(path.join(dir, name), 'utf8')
      if (!/_I18N\s*=\s*\{/.test(src)) continue
      const dict = moduleDictionaryKeys(src)
      if (!dict) {
        fail(`check-i18n: failed to parse locales in ${rel}/${name}`)
        continue
      }
      keyCount += dict.fr.size
      checkParity(dict.fr, dict.en, dict.ar, `${target.name} ${rel}/${name}`)
    }
  }
  return keyCount
}

// ---------------------------------------------------------------- 2) hardcoded strings

const ALLOW_EXACT = new Set([
  'Draft',
  'OK',
  'Esc',
  'Enter',
  'Tab',
  'Space',
  'ALL',
  'STORAGE',
  'ZONE',
  'DOOR',
  'WALL',
  'Storage',
  'Storage area', // persisted element default name; UI chrome uses t()
  'After Lead',
  'AfterLead',
  'Shopify',
  'WooCommerce',
  'WhatsApp',
  'Google',
  'Intigo',
  'Shipper',
  'Content-Type',
  'Accept-Language',
])

/** Designer history / undo labels — not end-user chrome. */
const HISTORY_PREFIX =
  /^(Add |Edit |Move |Delete |Duplicate|Rotate|Align|Array|Paste|Nudge|Unlock|Lock|Toggle|Reorder|Rename|Ready |Resize |Angle |Publish|Save|Transform )/

const BARE_UTILITIES = new Set([
  'flex', 'grid', 'group', 'peer', 'block', 'inline', 'hidden', 'contents', 'truncate', 'relative', 'absolute',
  'fixed', 'sticky', 'static', 'italic', 'underline', 'uppercase', 'lowercase', 'capitalize', 'border', 'rounded',
  'shadow', 'transition', 'grow', 'shrink', 'invisible', 'visible', 'antialiased', 'isolate', 'outline', 'ring',
])

/** Every token is a Tailwind-style utility (`a-b`, `x:y`, `a/b`, `[..]`, or a bare utility). */
function isClassList(t) {
  const tokens = t.split(/\s+/)
  return tokens.every(
    (tok) => /^!?-?[a-z0-9@][\w\-:/[\].%#(),&>*=_'@~+!]*$/.test(tok) && (/[-:/[]/.test(tok) || BARE_UTILITIES.has(tok)),
  )
}

function looksLikeUiCopy(s, strict = false) {
  const t = s.trim()
  if (t.length < 4) return false
  if (isClassList(t)) return false
  if (ALLOW_EXACT.has(t)) return false
  if (!strict && HISTORY_PREFIX.test(`${t} `)) return false
  if (/^Bearer\b/.test(t)) return false
  if (/^(does not|layout tables|relation|p2021|warehouselayout)/i.test(t)) return false
  if (/^(Escape|Shift|Backspace|Delete|Arrow\w*|Meta|Control|Alt)$/.test(t)) return false
  if (/^(rgba?\(|hsla?\(|var\(|calc\(|ui-monospace|SFMono|Menlo|monospace|https?:|mailto:|tel:|\/|#|@|\.\/|data:)/i.test(t))
    return false
  if (/^[a-z]+(-[a-z0-9:[\]/%.]+)+$/.test(t)) return false
  if (/^[a-z][\w.:-]*$/.test(t)) return false
  if (/^[A-Z0-9_]+$/.test(t)) return false
  if (/^(flex|grid|group |text-|bg-|border-|border |cursor-|hover:|dark:|ring-|absolute|relative|pointer|font-|min-|max-|w-|h-|ms-|me-|px-|py-|mt-|mb-|rounded|inline|hidden|block|size-|gap-|items-|justify-|shrink|truncate|sr-only|z-|space-|motion-)/.test(t))
    return false
  if (/[{}]|=>|===|\|\||&&|\$\{/.test(t)) return false
  if (/^\)\s|\s=\s*$/.test(t)) return false
  if (/^[a-z-]+:[^\s:][^;]*(;[a-z-]+:[^;]+)*;?$/.test(t)) return false
  if (/^[,:?;]|[,(]\s*$/.test(s)) return false
  // ` ? ` / ` : ` usually means a code fragment, but French puts a space before ? and : in prose.
  if (/\s[?:]\s/.test(s) && !/[«»]|[a-zà-ÿ]{3,} [a-zà-ÿ]{3,} [a-zà-ÿ]{3,}/.test(s)) return false
  if (/^[\w⌘⇧⌥]+( · [\w⌘⇧⌥]+)+$/.test(t) && t.split(' · ').every((k) => k.length <= 6)) return false
  if (!/[A-Za-zÀ-ÿ]/.test(t)) return false
  if (/\s/.test(t)) return /[A-Za-zÀ-ÿ]{3,}/.test(t)
  return /^[A-ZÀ-Ý][a-zà-ÿ]{3,}/.test(t)
}

/** Lines whose literals are not user copy (code, keys, classes, logs, imports, test ids). */
const SKIP_LINE =
  /\bt\s*\(|\btranslate\s*\(|[cC]lassName\s*=|^\s*import\b|from ['"]|console\.(log|warn|error|info|debug)|\bdebugLog\(|data-testid|queryKey|localStorage|sessionStorage|new Error\(|throw new|import\.meta|addEventListener|removeEventListener|dispatchEvent|\bcase ['"]/

const NOT_COPY_START =
  /^(type|interface|export|const|let|return|import|from|async|await|case|default|else|Promise|Record|Array|Partial|Omit|Pick|Awaited|ReturnType|Set|Map|React|Readonly|Required|Exclude|Extract|NonNullable|Parameters)\b/

/** Lines that can never carry rendered JSX copy. */
const SKIP_JSX_LINE = /^\s*import\b|from ['"]|console\.(log|warn|error|info)/

function scanFile(file, strict = false) {
  const src = fs.readFileSync(file, 'utf8')
  if (/i18n-ignore-file/.test(src.split('\n').slice(0, 5).join('\n'))) return []
  const jsx = file.endsWith('.tsx')
  const stripped = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, '')).replace(/(^|[^:])\/\/.*$/gm, '$1')
  const lines = stripped.split('\n')
  const hits = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (SKIP_JSX_LINE.test(line)) continue
    if (!SKIP_LINE.test(line)) {
      for (const m of line.matchAll(/(["'])((?:(?!\1).){3,}?)\1/g)) {
        if (looksLikeUiCopy(m[2], strict)) hits.push({ line: i + 1, text: m[2] })
      }
      for (const m of line.matchAll(/`([^`]*)`/g)) {
        const text = m[1].replace(/\$\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim()
        const words = /[A-Za-zÀ-ÿ]{3,}\s+[A-Za-zÀ-ÿ]{3,}/.test(text) || (m[1].includes('${') && /^[A-ZÀ-Ý][a-zà-ÿ]{3,}/.test(text))
        if (words && looksLikeUiCopy(text, strict)) hits.push({ line: i + 1, text })
      }
    }
    if (!jsx) continue
    for (const m of line.matchAll(/(?<![=-])>([^<>{}]*[A-Za-zÀ-ÿ]{3,}[^<>{}]*)</g)) {
      const text = m[1].trim()
      if (text && !/[=;]|^\w+\s*\(/.test(text) && looksLikeUiCopy(text, strict)) hits.push({ line: i + 1, text })
    }
    const lead = line.match(/^\s+([A-ZÀ-Ý«][^<>{}=;()`"'|&]*?)\s*[<{]/)
    if (lead && !NOT_COPY_START.test(lead[1]) && /[a-zà-ÿ]{2,}/.test(lead[1]) && looksLikeUiCopy(lead[1].trim() + (/\s/.test(lead[1].trim()) ? '' : ' ·'), strict))
      hits.push({ line: i + 1, text: lead[1].trim() })
    const solo = line.match(/^\s+([A-ZÀ-Ýa-zà-ÿ«][^<>{}=;()`"|&]*[A-Za-zÀ-ÿ.!?…:»%])\s*$/)
    if (solo && /^[A-ZÀ-Ý«]/.test(solo[1]) && !NOT_COPY_START.test(solo[1]) && looksLikeUiCopy(solo[1], strict))
      hits.push({ line: i + 1, text: solo[1].trim() })
  }
  return hits
}

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    if (fs.statSync(p).isDirectory()) walk(p, out)
    else if (/\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

const summaries = []
for (const target of TARGETS) {
  const keyCount = checkTargetParity(target)
  const label = (rel) => (target.name === 'merchant-app' ? rel : `${target.name}/${rel}`)
  const isStrict = (f) => target.strictDirs.some((d) => f.startsWith(d))

  const counts = {}
  const allHits = []
  for (const file of walk(target.src)) {
    const rel = path.relative(target.src, file).split(path.sep).join('/')
    if (SKIP.some((re) => re.test(rel))) continue
    const hits = scanFile(file, isStrict(rel))
    if (!hits.length) continue
    counts[rel] = hits.length
    for (const h of hits) allHits.push({ file: rel, ...h })
  }

  if (updateBaseline) {
    const sorted = Object.fromEntries(
      Object.entries(counts)
        .filter(([f]) => !isStrict(f))
        .sort(([a], [b]) => a.localeCompare(b)),
    )
    fs.writeFileSync(target.baseline, `${JSON.stringify(sorted, null, 2)}\n`)
    console.log(`check-i18n: ${target.name} baseline written (${Object.keys(sorted).length} files)`)
  }

  const baseline = fs.existsSync(target.baseline) ? JSON.parse(fs.readFileSync(target.baseline, 'utf8')) : {}
  const grew = []
  const shrank = []
  for (const [file, n] of Object.entries(counts)) {
    const allowed = isStrict(file) ? 0 : (baseline[file] ?? 0)
    if (n > allowed) grew.push({ file, n, allowed })
    else if (n < allowed) shrank.push({ file, n, allowed })
  }
  for (const [file, allowed] of Object.entries(baseline)) {
    if (!(file in counts) && allowed > 0) shrank.push({ file, n: 0, allowed })
  }

  if (grew.length) {
    fail(`\n${target.name}: hardcoded UI strings above baseline (${grew.length} file(s)) — use t() with FR/EN/AR keys:`)
    for (const g of grew) {
      console.error(`  ${label(g.file)}: ${g.n} (allowed ${g.allowed})`)
      for (const h of allHits.filter((x) => x.file === g.file).slice(0, 12)) console.error(`    :${h.line}  "${h.text}"`)
    }
  }
  if (shrank.length && !updateBaseline) {
    fail(`\n${target.name}: baseline is stale (${shrank.length} file(s) improved) — run: npm run i18n:baseline`)
    for (const s of shrank.slice(0, 20)) console.error(`  ${label(s.file)}: ${s.n} (baseline ${s.allowed})`)
  }

  if (listFilter) {
    for (const h of allHits.filter((x) => label(x.file).includes(listFilter))) console.log(`${label(h.file)}:${h.line}  "${h.text}"`)
  }

  if (audit) {
    const byModule = new Map()
    for (const [file, n] of Object.entries(counts)) {
      const parts = file.split('/')
      const mod = parts[0] === 'pages' || parts[0] === 'components' ? `${parts[0]}/${parts[1]}` : parts[0]
      byModule.set(mod, (byModule.get(mod) || 0) + n)
    }
    console.log(`\n--- i18n audit: ${target.name} (candidate literals per module) ---`)
    for (const [mod, n] of [...byModule.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${mod}: ${n}`)
  }

  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const strictNote = target.strictDirs.length ? `, 0 in ${target.strictDirs.join(', ')}` : ''
  summaries.push(`${target.name}: ${keyCount} keys × FR/EN/AR in parity; ${total} legacy literal(s) frozen in baseline${strictNote}`)
}

if (failed) {
  console.error('\ncheck-i18n: FAILED')
  process.exit(1)
}
console.log(`check-i18n: OK (${summaries.join(' | ')})`)
