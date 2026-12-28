// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import type { PrepackWaiting } from '@/lib/wms-handout-api'

const state = vi.hoisted(() => ({ data: null as null | PrepackWaiting }))

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    t: (key: string, v?: Record<string, string | number>) =>
      v ? `${key}|${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(',')}` : key,
    locale: 'fr',
  }),
}))
vi.mock('./handout-queries', () => ({ usePrepackWaiting: () => ({ data: state.data, isPending: false }) }))

import { ToPackPanel } from './ToPackPanel'

function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => createRoot(host).render(<MemoryRouter>{node}</MemoryRouter>))
  return host
}

const format = (over: Partial<PrepackWaiting['formats'][number]>): PrepackWaiting['formats'][number] => ({
  templateId: 't1',
  name: 'Ski Wax',
  variantId: 'v1',
  productName: 'Ski Wax',
  productTitle: 'Ski Wax',
  variantTitle: 'Special',
  sku: 'WAX-SPECIAL',
  imageUrl: null,
  unitsPerBag: 1,
  bags: 8,
  orders: 4,
  orderRefs: [
    { id: 'o1', externalNumber: '#1062' },
    { id: 'o2', externalNumber: '#1066' },
  ],
  oldestConfirmedAt: null,
  shelfUnits: 3,
  withPackerUnits: 10,
  looseUnits: 3,
  packable: 1,
  packPlan: [],
  ...over,
})

describe('À emballer', () => {
  it('one compact row per format with bags/orders and stock line', () => {
    state.data = {
      orders: [{ id: 'o1', externalNumber: '#1062', warehouseId: 'w', confirmedAt: '2026-12-06T10:00:00Z', missing: [] }],
      formats: [format({}), format({ templateId: 't2', unitsPerBag: 2, bags: 1, variantTitle: 'Special', sku: 'WAX-SPECIAL' })],
    }
    const host = mount(<ToPackPanel warehouseId="w" />)
    const rows = [...host.querySelectorAll('[data-testid="to-pack-format-row"]')]
    expect(rows).toHaveLength(2)
    expect(host.textContent).toContain('Special')
    expect(host.textContent).toContain('Ski Wax')
    expect(host.textContent).toContain('orderDrawer.packQty|n=2')
    expect(host.textContent).toContain('wmsHandout.toPack.format.bag|n=1')
    expect(host.textContent).toContain('wmsHandout.toPack.bagsOrders|bags=8,orders=4')
    expect(host.textContent).toContain('wmsHandout.toPack.stockLine|shelf=3,held=10')
  })

  it('empty state when nothing is waiting', () => {
    state.data = { orders: [], formats: [] }
    const host = mount(<ToPackPanel warehouseId="w" />)
    expect(host.querySelector('[data-testid="to-pack-empty"]')?.textContent).toBe('wmsHandout.toPack.empty')
  })
})
