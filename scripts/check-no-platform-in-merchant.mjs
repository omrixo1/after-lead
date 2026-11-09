import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(repoRoot, 'merchant-app', 'src')
const forbidden = [
  [/path:\s*['"]\/platform['"]/, 'route /platform'],
  [/PlatformShell/, 'PlatformShell'],
  [/pages\/platform\//, 'pages/platform import'],
  [/platform-admin-api/, 'platform-admin-api'],
  [/ShopifyConnectPanel/, 'ShopifyConnectPanel'],
]

const hits = []
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) { walk(full); continue }
    if (!/\.(tsx?|jsx?)$/.test(name)) continue
    // skeletons folder name "platform" is OK for shared ShellSkeleton
    if (full.includes(`${join('components','platform')}`)) continue
    const text = readFileSync(full, 'utf8')
    for (const [re, label] of forbidden) {
      if (re.test(text)) hits.push(`${full}: ${label}`)
    }
  }
}
walk(root)
if (hits.length) {
  console.error('Merchant frontend still contains platform code:\n' + hits.join('\n'))
  process.exit(1)
}
console.log('OK — no platform routes/code in merchant merchant-app/src')
