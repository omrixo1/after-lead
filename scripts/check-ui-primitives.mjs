#!/usr/bin/env node
/**
 * Garde-fou design system (motion) — dans `npm run verify`.
 *
 * 1. Interdit (erreur, sans exception) : importer des primitives brutes
 *    (radix-ui, @radix-ui/*, @headlessui/*, vaul, cmdk) hors de packages/ui.
 *    Les apps passent par @afterlead/ui (ou leurs re-exports components/ui).
 * 2. Cliquet par fichier (baseline figée) sur les implémentations ad hoc :
 *    overlays `fixed inset-0`, spinners bruts `animate-spin`, état toast local,
 *    onglets/dialogues faits main, animations Motion de propriétés de layout.
 *    Un fichier ne peut jamais dépasser son compteur ; un nouveau fichier part de 0.
 *
 *   node scripts/check-ui-primitives.mjs                    # vérifie
 *   node scripts/check-ui-primitives.mjs --update-baseline  # après migration (compteurs en baisse)
 *   node scripts/check-ui-primitives.mjs --report           # liste des fichiers restants
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const baselinePath = path.join(root, 'scripts', 'ui-primitives-baseline.json')
const APP_DIRS = ['merchant-app/src', 'admin-dashboard/src']

const FORBIDDEN_IMPORT =
  /(?:from\s+|import\s*\(\s*|import\s+)['"](radix-ui|@radix-ui\/[^'"]+|@headlessui\/[^'"]+|vaul|cmdk)['"]/g

/** Motifs ad hoc à migrer vers les composants partagés (Dialog, Sheet, Tabs, toast, AsyncBoundary…). */
const RATCHETS = {
  overlay: {
    re: /\bfixed inset-0\b/g,
    hint: 'ad-hoc overlay — use Dialog / Sheet from @/components/ui',
  },
  spinner: {
    re: /\banimate-spin\b/g,
    hint: 'raw spinner — use Button loading, AsyncBoundary or a page skeleton',
  },
  localToast: {
    re: /\[\s*toast\w*\s*,\s*setToast\w*\s*\]\s*=\s*useState/g,
    hint: 'local toast state — use toast() from @afterlead/ui',
  },
  floatingNotice: {
    re: /\bfixed\b[^"'`\n]*\b(?:top|bottom)-\d+[^"'`\n]*\b(?:left|start)-1\/2\b/g,
    hint: 'floating notice bar — use toast() from @afterlead/ui (supports an action)',
  },
  handTabs: {
    re: /role=["']tablist["']/g,
    hint: 'hand-rolled tabs without a sliding indicator — use Tabs / AnimatedTabs',
  },
  handDialog: {
    re: /role=["'](?:dialog|alertdialog)["']|aria-modal=/g,
    hint: 'hand-rolled dialog — use Dialog / Sheet',
  },
  layoutAnimation: {
    re: /\b(?:animate|initial|exit|whileHover|whileTap)=\{\{[^}]*\b(?:width|height|top|left|right|bottom|margin\w*|padding\w*)\s*:/g,
    hint: 'animating layout properties — transform/opacity only (Collapsible handles height)',
  },
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) out.push(full)
  }
  return out
}

const files = APP_DIRS.flatMap((d) => walk(path.join(root, d)))
const importErrors = []
const counts = {}

for (const file of files) {
  const rel = path.relative(root, file).split(path.sep).join('/')
  const src = fs.readFileSync(file, 'utf8')
  for (const m of src.matchAll(FORBIDDEN_IMPORT)) {
    const line = src.slice(0, m.index).split('\n').length
    importErrors.push(`${rel}:${line}  import '${m[1]}'`)
  }
  for (const [name, { re }] of Object.entries(RATCHETS)) {
    if (name === 'handTabs' && src.includes('layoutId')) continue
    const n = (src.match(re) || []).length
    if (n > 0) (counts[rel] ??= {})[name] = n
  }
}

const args = new Set(process.argv.slice(2))

if (args.has('--update-baseline')) {
  const sorted = Object.fromEntries(Object.keys(counts).sort().map((k) => [k, counts[k]]))
  fs.writeFileSync(baselinePath, `${JSON.stringify(sorted, null, 2)}\n`)
  console.log(`[check-ui-primitives] baseline written (${Object.keys(sorted).length} files)`)
  process.exit(importErrors.length ? 1 : 0)
}

const baseline = fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, 'utf8')) : {}

if (args.has('--report')) {
  for (const name of Object.keys(RATCHETS)) {
    const hits = Object.entries(counts).filter(([, c]) => c[name])
    console.log(`\n${name} — ${RATCHETS[name].hint} (${hits.length} files)`)
    for (const [rel, c] of hits) console.log(`  ${rel}  ×${c[name]}`)
  }
  process.exit(0)
}

const regressions = []
for (const [rel, c] of Object.entries(counts)) {
  for (const [name, n] of Object.entries(c)) {
    const allowed = baseline[rel]?.[name] ?? 0
    if (n > allowed) regressions.push(`${rel}  ${name} ${allowed} → ${n}  (${RATCHETS[name].hint})`)
  }
}

let improved = 0
for (const [rel, c] of Object.entries(baseline)) {
  for (const [name, n] of Object.entries(c)) if ((counts[rel]?.[name] ?? 0) < n) improved += 1
}

if (importErrors.length) {
  console.error('[check-ui-primitives] raw primitives imported outside packages/ui (use @afterlead/ui):')
  for (const e of importErrors) console.error(`  ${e}`)
}
if (regressions.length) {
  console.error('[check-ui-primitives] new ad-hoc UI implementations (use the shared components):')
  for (const r of regressions) console.error(`  ${r}`)
}
if (importErrors.length || regressions.length) process.exit(1)

const remaining = Object.values(counts).reduce((s, c) => s + Object.values(c).reduce((a, b) => a + b, 0), 0)
console.log(
  `[check-ui-primitives] ok — ${remaining} legacy hits in ${Object.keys(counts).length} files` +
    (improved ? ` (${improved} counters below baseline: run with --update-baseline)` : ''),
)
