import { describe, expect, it } from 'vitest'

import { kitStockLabel, maxKitPossible } from './kit-stock-label'

const t = (key: string, vars?: Record<string, string | number>) => {
  if (key === 'packs.kitsUpTo') return `Jusqu’à ${vars?.count} kits`
  if (key === 'packs.kitsPossible') return `${vars?.count} kits possibles`
  if (key === 'packs.kitsVariantPossible') return `${vars?.name} — ${vars?.count} kits possibles`
  return key
}

describe('kit product row', () => {
  it('shows the max of variants that share components, not the sum', () => {
    expect(maxKitPossible([2, 5, 1])).toBe(5)
    const row = kitStockLabel(5, null, t as never, [
      { id: '1', title: 'Pack 1', kitsPossible: 5 },
      { id: '2', title: 'Pack 2', kitsPossible: 2 },
      { id: '3', title: 'Pack 3', kitsPossible: 1 },
    ])
    expect(row.label).toBe('Jusqu’à 5 kits')
    expect(row.label).not.toContain('8')
    expect(row.tip).toContain('Pack 1 — 5 kits possibles')
    expect(row.tip).toContain('Pack 3 — 1 kits possibles')
  })
})
