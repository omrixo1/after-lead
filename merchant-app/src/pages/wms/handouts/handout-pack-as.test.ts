import { describe, expect, it } from 'vitest'

import type { HandoutDetail } from '@/lib/wms-handout-api'

import { handoutSlipHtml } from './handout-print'
import { bagKindLabel } from './handout-utils'

const t = (key: string, vars?: Record<string, string | number>) =>
  vars && 'n' in vars ? `${key}:${vars.n}` : vars && 'name' in vars ? `${key}:${vars.name}` : key

function handout(packAs: number | null): HandoutDetail {
  return {
    id: 'h1',
    status: 'OPEN',
    warehouse: { id: 'w', name: 'Main' },
    worker: { userId: 'u', name: 'Sami' },
    location: { id: 'l', code: 'HAND-1', barcode: null },
    shiftDate: '2026-11-25',
    shift: 'morning',
    openedAt: '2026-11-25T08:00:00Z',
    openedBy: null,
    closedAt: null,
    closedBy: null,
    closeNote: null,
    lines: [
      {
        id: 'l1',
        variantId: 'v1',
        variant: { id: 'v1', sku: 'SKU-1', barcode: null, title: 'Ski Wax', imageUrl: null },
        taken: 300,
        prepacked: 0,
        returnedGood: 0,
        returnedDamaged: 0,
        lost: 0,
        held: 300,
        packAs,
      },
    ],
    totals: { taken: 300, prepacked: 0, returnedGood: 0, returnedDamaged: 0, lost: 0, held: 300 },
    batches: [],
    damages: [],
  } as unknown as HandoutDetail
}

describe('handout « À emballer en »', () => {
  it('labels bag formats: unit and pack ×N', () => {
    expect(bagKindLabel(t as never, 1)).toBe('wmsHandout.bag.unit')
    expect(bagKindLabel(t as never, 3)).toBe('wmsHandout.bag.pack:3')
    expect(bagKindLabel(t as never, null)).toBeNull()
  })

  it('prints the packer instruction on the slip', () => {
    expect(handoutSlipHtml(t as never, handout(3), 'fr')).toContain('wmsHandout.bag.pack:3')
    expect(handoutSlipHtml(t as never, handout(null), 'fr')).not.toContain('wmsHandout.bag.pack')
  })
})
