import { describe, expect, it } from 'vitest'

import type { PackTemplate } from '@/lib/wms-handout-api'

import { computeHandover, fillFromWaiting, handoutPayload, parcelModels, sumExpr } from './handout-parcel-plan'

const tpl = (
  id: string,
  name: string,
  lines: Array<{ variantId: string; qty: number; title: string }>,
): PackTemplate =>
  ({
    id,
    code: id,
    name,
    active: true,
    createdAt: '',
    units: lines.reduce((s, l) => s + l.qty, 0),
    packQty: lines.length === 1 ? lines[0]!.qty : null,
    lines: lines.map((l) => ({
      variantId: l.variantId,
      qty: l.qty,
      variant: { id: l.variantId, sku: null, barcode: null, title: l.title, imageUrl: null, productTitle: l.title },
    })),
    stock: { parcels: 0, reserved: 0, free: 0, byWarehouse: [] },
  }) as PackTemplate

const catalog = [
  tpl('gel1', 'Gel · sac ×1', [{ variantId: 'gel', qty: 1, title: 'Gel' }]),
  tpl('g1', 'Gélules · sac ×1', [{ variantId: 'gelules', qty: 1, title: 'Gélules' }]),
  tpl('g2', 'Gélules · sac ×2', [{ variantId: 'gelules', qty: 2, title: 'Gélules' }]),
  tpl('pack2', 'Pack 2', [
    { variantId: 'gel', qty: 1, title: 'Gel' },
    { variantId: 'gelules', qty: 2, title: 'Gélules' },
  ]),
]

describe('handout parcel plan', () => {
  it('3 × Pack 2 + 4 × Gélules ×2 hands out exactly 3 Gel + 14 Gélules', () => {
    const models = parcelModels(catalog)
    const qty = { pack2: 3, g2: 4 }
    const rows = computeHandover(models, qty, {}, { gel: 74, gelules: 74 })
    expect(rows.find((r) => r.variantId === 'gel')).toMatchObject({ parts: [3], total: 3, missing: 0 })
    expect(rows.find((r) => r.variantId === 'gelules')).toMatchObject({ parts: [8, 6], total: 14, missing: 0 })
    expect(sumExpr([8, 6])).toBe('8 + 6 = 14')
    const payload = handoutPayload(models, qty, rows, { gel: 'loc', gelules: 'loc' })
    expect(payload.packPlanMixed).toEqual([{ templateId: 'pack2', parcels: 3 }])
    expect(payload.lines).toEqual([
      { variantId: 'gel', qty: 3, fromLocationId: 'loc', packPlan: [] },
      { variantId: 'gelules', qty: 14, fromLocationId: 'loc', packPlan: [{ size: 2, bags: 4 }] },
    ])
  })

  it('insufficient stock reports the missing count and keeps the planned total', () => {
    const models = parcelModels(catalog)
    const rows = computeHandover(models, { pack2: 3, g2: 4 }, {}, { gel: 2, gelules: 10 })
    expect(rows.find((r) => r.variantId === 'gel')).toMatchObject({ total: 3, available: 2, missing: 1 })
    expect(rows.find((r) => r.variantId === 'gelules')).toMatchObject({ total: 14, available: 10, missing: 4 })
  })

  it('fills quantities from waiting orders and leaves other models at zero', () => {
    const models = parcelModels(catalog)
    expect(fillFromWaiting(models, new Map([['g2', { orders: 2, bags: 4 }]]))).toEqual({
      gel1: 0,
      g1: 0,
      g2: 4,
      pack2: 0,
    })
  })
})
