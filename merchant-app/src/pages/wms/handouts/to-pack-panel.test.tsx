// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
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
vi.mock('./handout-queries', () => ({ usePrepackWaiting: () => ({ data: state.data }) }))

import { ToPackPanel } from './ToPackPanel'

function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => createRoot(host).render(node))
  return host
}

const format = (over: Partial<PrepackWaiting['formats'][number]>): PrepackWaiting['formats'][number] => ({
  templateId: 't1',
  name: 'Ski Wax',
  variantId: 'v1',
  productName: 'Ski Wax',
  unitsPerBag: 1,
  bags: 3,
  orders: 1,
  oldestConfirmedAt: null,
  looseUnits: 3,
  packable: 1,
  packPlan: [
    { unitsPerBag: 2, bags: 1 },
    { unitsPerBag: 1, bags: 1 },
  ],
  ...over,
})

describe('Colis à préparer', () => {
  it('one row per format: product, « Sac xN », bags, distinct orders and the loose-stock plan', () => {
    state.data = {
      orders: [{ id: 'o1', externalNumber: '#1062', warehouseId: 'w', confirmedAt: '2026-12-06T10:00:00Z', missing: [] }],
      formats: [format({}), format({ templateId: 't2', unitsPerBag: 2, bags: 1 })],
    }
    const host = mount(<ToPackPanel warehouseId="w" />)
    const rows = [...host.querySelectorAll('[data-testid="to-pack-format-row"]')]
    expect(rows).toHaveLength(2)
    const cells = [...rows[0]!.querySelectorAll('td')].map((td) => td.textContent)
    expect(cells.slice(0, 4)).toEqual(['Ski Wax', 'wmsHandout.toPack.format.bag|n=1', '3', '1'])
    expect(cells[5]).toBe(
      'wmsHandout.toPack.loose.possible|units=wmsHandout.toPack.loose.units.other|n=3,plan=wmsHandout.toPack.loose.bag.one|n=1,size=2 + wmsHandout.toPack.loose.bag.one|n=1,size=1',
    )
  })

  it('loose units that cannot make any waiting bag say so', () => {
    state.data = {
      orders: [{ id: 'o1', externalNumber: '#1', warehouseId: 'w', confirmedAt: '2026-12-06T10:00:00Z', missing: [] }],
      formats: [format({ unitsPerBag: 2, looseUnits: 1, packable: 0, packPlan: [] })],
    }
    const host = mount(<ToPackPanel warehouseId="w" />)
    expect(host.textContent).toContain('wmsHandout.toPack.loose.nonePossible|units=wmsHandout.toPack.loose.units.one|n=1')
  })
})
