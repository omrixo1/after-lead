import { describe, expect, it } from 'vitest'

import type { ShippingManifestListItem, UnmanifestedOrder } from '@/lib/shipping-api'

import {
  MANIFEST_CARRIER_ALL,
  MANIFEST_CARRIER_NONE,
  addOrdersToManifests,
  manifestCarrierOptions,
  matchesCarrierFilter,
  pickManifestForOrder,
} from './manifest-logic'

const intigo = { id: 'acc-intigo', name: 'Intigo', carrierKey: 'intigo' }
const shipper = { id: 'acc-shipper', name: 'Shipper', carrierKey: 'shipper' }
const wh = { id: 'wh1', name: 'Tunis' }

function manifest(partial: Partial<ShippingManifestListItem>): ShippingManifestListItem {
  return {
    id: 'm1',
    code: 'MAN-1',
    status: 'OPEN',
    locked: false,
    validatedAt: null,
    createdAt: '2026-11-13T00:00:00Z',
    warehouse: wh,
    carrierAccount: intigo,
    _count: { items: 0 },
    ...partial,
  }
}

describe('pickManifestForOrder', () => {
  const today = '2026-11-18T12:00:00+01:00'
  const now = new Date(today)

  it('joins an open manifest of the same carrier, never another carrier', () => {
    const list = [
      manifest({ id: 'shipper', carrierAccount: shipper, createdAt: today }),
      manifest({ id: 'intigo', createdAt: today }),
    ]
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh }, null, now)?.id).toBe(
      'intigo',
    )
    expect(pickManifestForOrder(list, { carrierAccount: null, warehouse: wh }, null, now)).toBeNull()
  })

  it('skips locked / validated manifests and prefers the active one', () => {
    const list = [
      manifest({ id: 'locked', locked: true, createdAt: today }),
      manifest({ id: 'a', createdAt: today }),
      manifest({ id: 'b', createdAt: today }),
    ]
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh }, 'b', now)?.id).toBe('b')
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh }, null, now)?.id).toBe('a')
  })

  it('no carrier joins a no-carrier manifest; other warehouse is refused', () => {
    const list = [
      manifest({ id: 'none', carrierAccount: null, createdAt: today }),
      manifest({ id: 'other-wh', warehouse: { id: 'wh2', name: 'Sfax' }, createdAt: today }),
    ]
    expect(pickManifestForOrder(list, { carrierAccount: null, warehouse: wh }, null, now)?.id).toBe(
      'none',
    )
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh }, null, now)).toBeNull()
  })

  it('ignores open manifests from a previous day (creates a new sheet)', () => {
    const list = [
      manifest({ id: 'old', createdAt: '2026-11-01T10:00:00+01:00' }),
      manifest({ id: 'today', createdAt: today }),
    ]
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh }, null, now)?.id).toBe(
      'today',
    )
    expect(
      pickManifestForOrder(
        [manifest({ id: 'old', createdAt: '2026-11-01T10:00:00+01:00' })],
        { carrierAccount: intigo, warehouse: wh },
        null,
        now,
      ),
    ).toBeNull()
  })
})

describe('carrier filter', () => {
  it('lists carriers once, « none » last', () => {
    const opts = manifestCarrierOptions(
      [manifest({ carrierAccount: shipper }), manifest({ carrierAccount: null })],
      [{ carrierAccount: intigo }, { carrierAccount: shipper }],
    )
    expect(opts.map((o) => o.key)).toEqual(['acc-intigo', 'acc-shipper', MANIFEST_CARRIER_NONE])
  })

  it('matches all / a carrier / none', () => {
    expect(matchesCarrierFilter(intigo, MANIFEST_CARRIER_ALL)).toBe(true)
    expect(matchesCarrierFilter(intigo, 'acc-intigo')).toBe(true)
    expect(matchesCarrierFilter(shipper, 'acc-intigo')).toBe(false)
    expect(matchesCarrierFilter(null, MANIFEST_CARRIER_NONE)).toBe(true)
  })
})

function pending(id: string, carrierAccount: UnmanifestedOrder['carrierAccount']): UnmanifestedOrder {
  return {
    id,
    externalNumber: id,
    customerName: 'C',
    shippingCity: null,
    shippingGov: null,
    carrier: null,
    trackingNumber: null,
    shipmentSyncedAt: null,
    updatedAt: '2026-11-13T00:00:00Z',
    warehouse: wh,
    carrierAccount,
  }
}

describe('addOrdersToManifests', () => {
  it('reuses a fitting manifest, creates one per carrier otherwise, reports failures', async () => {
    const adds: Array<[string, string]> = []
    let n = 0
    const today = new Date().toISOString()
    const res = await addOrdersToManifests(
      [pending('o1', intigo), pending('o2', shipper), pending('o3', shipper), pending('bad', intigo)],
      {
        manifests: [manifest({ id: 'open-intigo', createdAt: today })],
        create: async () => `new-${++n}`,
        add: async (manifestId, orderId) => {
          if (orderId === 'bad') throw new Error('locked')
          adds.push([manifestId, orderId])
        },
      },
    )
    expect(adds).toEqual([
      ['open-intigo', 'o1'],
      ['new-1', 'o2'],
      ['new-1', 'o3'],
    ])
    expect(res.added).toBe(3)
    expect(res.firstManifestId).toBe('open-intigo')
    expect(res.failures.map((f) => f.order.id)).toEqual(['bad'])
  })
})
