import { describe, expect, it } from 'vitest'

import type { AddressValue } from '@/components/address/address-model'

import { confirmBlockReasons } from './confirm-block-reasons'

const address = (over: Partial<AddressValue> = {}): AddressValue =>
  ({ shippingGov: 'Ariana', shippingCity: 'Ariana Médina', shippingAddress: '10 rue', ...over }) as AddressValue

describe('confirmBlockReasons (every reason under « Confirmer »)', () => {
  it('missing délégation AND no ready bag: both lines, each with its fix', () => {
    const reasons = confirmBlockReasons({ emptyOrder: false, address: address({ shippingCity: '' }), parcelFormats: 'x1' })
    expect(reasons.map((r) => [r.key, r.params, r.fix])).toEqual([
      ['address.missing.delegation', undefined, 'address'],
      ['confirmationQueue.block.noParcel', { formats: 'x1' }, 'preparation'],
    ])
  })

  it('only the parcel rule blocks: one line', () => {
    expect(confirmBlockReasons({ emptyOrder: false, address: address(), parcelFormats: 'x2' }).map((r) => r.id)).toEqual([
      'noParcel',
    ])
  })

  it('empty order comes first; a missing gouvernorat is one address line, not two', () => {
    const reasons = confirmBlockReasons({
      emptyOrder: true,
      address: address({ shippingGov: '', shippingCity: '' }),
      parcelFormats: null,
    })
    expect(reasons.map((r) => r.id)).toEqual(['emptyOrder', 'governorate'])
  })
})
