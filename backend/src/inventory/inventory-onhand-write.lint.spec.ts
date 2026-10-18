import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

/**
 * Garde-fou : aucun `inventoryLevel.update/upsert` avec `onHand` hors StockService.
 * Les creates avec onHand: 0 (bootstrap niveau) restent autorisés uniquement dans StockService.
 */
const ROOT = join(__dirname, '..')
const ALLOW = new Set([
  join(__dirname, 'stock.service.ts'),
  join(__dirname, 'inventory-onhand-write.lint.spec.ts'),
])

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.endsWith('.spec.ts') || name.endsWith('.e2e.spec.ts')) {
      continue
    }
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (name.endsWith('.ts')) out.push(p)
  }
  return out
}

describe('lint: InventoryLevel.onHand writes', () => {
  it('no direct inventoryLevel onHand updates outside StockService', () => {
    const files = walk(ROOT)
    const offenders: string[] = []

    for (const file of files) {
      if (ALLOW.has(file)) continue
      const src = readFileSync(file, 'utf8')
      if (!src.includes('inventoryLevel')) continue

      // Split on inventoryLevel.update / upsert / create
      const re =
        /inventoryLevel\.(update|upsert|create)\(\s*\{[\s\S]{0,500}?onHand\s*:/g
      let m: RegExpExecArray | null
      while ((m = re.exec(src))) {
        const snippet = m[0].slice(0, 160).replace(/\s+/g, ' ')
        offenders.push(`${file} :: ${snippet}`)
      }
    }

    expect(offenders).toEqual([])
  })
})
