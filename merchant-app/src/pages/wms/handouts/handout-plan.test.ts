import { describe, expect, it } from 'vitest'

import type { HandoutDetail, PackTemplate } from '@/lib/wms-handout-api'

import {
  bagCount,
  declareRows,
  declaredDiffersFromPlan,
  declaredText,
  hasPackFormats,
  looseUnits,
  planText,
  plannedUnits,
  toPlan,
} from './handout-plan'
import { handoutSlipHtml } from './handout-print'

const t = (key: string, vars?: Record<string, string | number>) => {
  if (key === 'wmsHandout.bag.unit') return 'Unité'
  if (key === 'wmsHandout.bag.pack') return `×${vars?.n}`
  if (key === 'wmsHandout.plan.slipLoose') return 'En vrac'
  return key
}

describe('split by format', () => {
  it('units = 1·a + 2·b + 3·c, the rest is loose', () => {
    const counts = { 1: 5, 2: 10, 3: 5 }
    expect(plannedUnits(counts)).toBe(40)
    expect(looseUnits(50, counts)).toBe(10)
    expect(looseUnits(40, counts)).toBe(0)
    expect(looseUnits(30, counts)).toBe(-10)
  })

  it('sends only filled formats, sorted by size', () => {
    expect(toPlan({ 3: 2, 1: 0, 2: 4 })).toEqual([
      { size: 2, bags: 4 },
      { size: 3, bags: 2 },
    ])
    expect(toPlan({})).toEqual([])
  })

  it('counts bags and detects pack formats', () => {
    expect(bagCount({ 1: 10, 2: 5, 3: 0 })).toBe(15)
    expect(hasPackFormats([1])).toBe(false)
    expect(hasPackFormats([1, 2, 3])).toBe(true)
  })

  it('writes the packer instruction with the loose remainder', () => {
    const line = {
      taken: 50,
      plan: [
        { size: 1, bags: 5, done: 0 },
        { size: 2, bags: 10, done: 0 },
        { size: 3, bags: 5, done: 0 },
      ],
    }
    expect(planText(t as never, line)).toBe('Unité: 5 · ×2: 10 · ×3: 5 · En vrac: 10')
    expect(planText(t as never, { taken: 40, plan: line.plan })).toBe('Unité: 5 · ×2: 10 · ×3: 5')
    expect(planText(t as never, { taken: 10, plan: [] })).toBe('')
  })
})

describe('what was declared at closure', () => {
  it('lists the bags really declared, not the morning plan', () => {
    const line = {
      plan: [
        { size: 1, bags: 5, done: 3 },
        { size: 2, bags: 5, done: 2 },
      ],
      declared: [
        { size: 1, bags: 3 },
        { size: 2, bags: 2 },
      ],
    }
    expect(declaredText(t as never, line)).toBe('Unité: 3 · ×2: 2')
    expect(declaredDiffersFromPlan(line)).toBe(true)
    expect(declaredDiffersFromPlan({ plan: [{ size: 2, bags: 2, done: 2 }], declared: [{ size: 2, bags: 2 }] })).toBe(false)
    expect(declaredText(t as never, { declared: [] })).toBe('')
  })
})

function handout(): HandoutDetail {
  return {
    id: 'h1',
    status: 'OPEN',
    warehouse: { id: 'w', name: 'Main' },
    worker: { userId: 'u', name: 'Sami' },
    location: { id: 'l', code: 'HAND-1', barcode: null },
    shiftDate: '2026-11-26',
    shift: 'morning',
    openedAt: '2026-11-26T08:00:00Z',
    openedBy: null,
    closedAt: null,
    closedBy: null,
    closeNote: null,
    lines: [
      {
        id: 'l1',
        variantId: 'v1',
        variant: { id: 'v1', sku: 'SKU-1', barcode: null, title: 'Ski Wax', imageUrl: null },
        taken: 50,
        prepacked: 4,
        returnedGood: 0,
        returnedDamaged: 0,
        lost: 0,
        held: 46,
        packAs: null,
        plan: [
          { size: 1, bags: 5, done: 0 },
          { size: 2, bags: 10, done: 4 },
          { size: 3, bags: 5, done: 5 },
        ],
      },
    ],
    totals: { taken: 50, prepacked: 4, returnedGood: 0, returnedDamaged: 0, lost: 0, held: 46 },
    batches: [],
    damages: [],
  } as unknown as HandoutDetail
}

const tpl = (id: string, qty: number, variantId = 'v1'): PackTemplate =>
  ({
    id,
    code: `PK-${id}`,
    name: '',
    active: true,
    createdAt: '',
    units: qty,
    packQty: qty,
    lines: [{ variantId, qty, variant: null }],
    stock: { parcels: 0, reserved: 0, free: 0, byWarehouse: [] },
  }) as PackTemplate

describe('evening declare pre-fill', () => {
  it('one row per format with bags left to prepare (target − declared)', () => {
    const rows = declareRows(handout(), [tpl('a', 1), tpl('b', 2), tpl('c', 3)])
    expect(rows.map((r) => [r.size, r.target, r.templateId])).toEqual([
      [1, 5, 'a'],
      [2, 6, 'b'],
    ])
  })

  it('skips formats without a bag model or another product’s model', () => {
    expect(declareRows(handout(), [tpl('b', 2), tpl('x', 1, 'other')]).map((r) => r.size)).toEqual([2])
    expect(declareRows(handout(), [])).toEqual([])
  })
})

describe('handout slip', () => {
  it('prints the split and the loose remainder', () => {
    const html = handoutSlipHtml(t as never, handout(), 'fr')
    expect(html).toContain('Unité: 5 · ×2: 10 · ×3: 5 · En vrac: 10')
    expect(html).toContain('wmsHandout.col.plan')
  })
})
