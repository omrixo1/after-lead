import { describe, expect, it } from 'vitest'

import type { ShippingManifestListItem } from '@/lib/shipping-api'

import {
  MANIFEST_CARRIER_ALL,
  MANIFEST_CARRIER_NONE,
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
  it('joins an open manifest of the same carrier, never another carrier', () => {
    const list = [manifest({ id: 'shipper', carrierAccount: shipper }), manifest({ id: 'intigo' })]
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh })?.id).toBe('intigo')
    expect(pickManifestForOrder(list, { carrierAccount: null, warehouse: wh })).toBeNull()
  })

  it('skips locked / validated manifests and prefers the active one', () => {
    const list = [
      manifest({ id: 'locked', locked: true }),
      manifest({ id: 'a' }),
      manifest({ id: 'b' }),
    ]
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh }, 'b')?.id).toBe('b')
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh })?.id).toBe('a')
  })

  it('no carrier joins a no-carrier manifest; other warehouse is refused', () => {
    const list = [manifest({ id: 'none', carrierAccount: null }), manifest({ id: 'other-wh', warehouse: { id: 'wh2', name: 'Sfax' } })]
    expect(pickManifestForOrder(list, { carrierAccount: null, warehouse: wh })?.id).toBe('none')
    expect(pickManifestForOrder(list, { carrierAccount: intigo, warehouse: wh })).toBeNull()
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
