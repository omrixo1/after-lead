import { describe, expect, it } from 'vitest'

import { legacyStockTab, STOCK_TABS } from '@/pages/products/stock-tabs'

describe('Stock tabs', () => {
  it('one stock page: Disponible / Mouvements / Comptage / Endommagé', () => {
    expect([...STOCK_TABS]).toEqual(['disponible', 'mouvements', 'comptage', 'endommage'])
  })

  it('maps old links to the merged tabs', () => {
    expect(legacyStockTab(new URLSearchParams('tab=historique'))).toBe('mouvements')
    expect(legacyStockTab(new URLSearchParams('tab=emplacements'))).toBe('warehouses')
    expect(legacyStockTab(new URLSearchParams('vue=qc'))).toBe('endommage')
    expect(legacyStockTab(new URLSearchParams('tab=endommage&vue=qc'))).toBe('endommage')
    expect(legacyStockTab(new URLSearchParams('tab=comptage'))).toBeNull()
    expect(legacyStockTab(new URLSearchParams(''))).toBeNull()
  })
})
