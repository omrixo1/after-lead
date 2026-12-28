import { describe, expect, it } from 'vitest'

import type { AddressValue } from '@/components/address/address-model'

import { confirmBlockReasons, resolveConfirmReasonSlot } from './confirm-block-reasons'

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

  it('an empty exact address does not block Confirmer once gouvernorat and délégation are set', () => {
    expect(
      confirmBlockReasons({ emptyOrder: false, address: address({ shippingAddress: '' }), parcelFormats: null }).map((r) => r.id),
    ).toEqual([])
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

  it('edit mode not yet saved: « Adresse non enregistrée »', () => {
    expect(
      confirmBlockReasons({ emptyOrder: false, address: address(), parcelFormats: null, addressUnsaved: true }).map((r) => r.key),
    ).toEqual(['address.unsavedConfirm'])
  })

  it('a place outside the carrier zone: « Hors zone Intigo » with « Changer de livreur », never confirmed silently', () => {
    const reasons = confirmBlockReasons({ emptyOrder: false, address: address(), parcelFormats: null, outOfZone: 'Intigo' })
    expect(reasons.map((r) => [r.id, r.key, r.params, r.fix])).toEqual([
      ['outOfZone', 'confirmationQueue.block.outOfZone', { carrier: 'Intigo' }, 'carrier'],
    ])
    // The zone itself is missing: complete it first (coverage of an unknown place means nothing).
    expect(
      confirmBlockReasons({ emptyOrder: false, address: address({ shippingCity: '' }), parcelFormats: null, outOfZone: 'Intigo' }).map(
        (r) => r.id,
      ),
    ).toEqual(['delegation'])
  })
})

describe('resolveConfirmReasonSlot (outcome grid never moves after first paint)', () => {
  it('missing délégation + parcel check loading: reserves 2 rows with a skeleton line, then swaps in noParcel with zero row delta', () => {
    const first = resolveConfirmReasonSlot(null, {
      orderId: 'o1',
      emptyOrder: false,
      address: address({ shippingCity: '' }),
      parcelFormats: null,
      parcelChecking: true,
    })
    expect(first.reasons.map((r) => r.id)).toEqual(['delegation'])
    expect(first.showParcelSkeleton).toBe(true)
    expect(first.reservedRows).toBe(2)
    expect(first.spacerRows).toBe(0)

    const settledBlocked = resolveConfirmReasonSlot(first.nextState, {
      orderId: 'o1',
      emptyOrder: false,
      address: address({ shippingCity: '' }),
      parcelFormats: 'x1',
      parcelChecking: false,
    })
    expect(settledBlocked.reasons.map((r) => r.id)).toEqual(['delegation', 'noParcel'])
    expect(settledBlocked.showParcelSkeleton).toBe(false)
    expect(settledBlocked.reservedRows).toBe(2)
    expect(settledBlocked.spacerRows).toBe(0)
  })

  it('keeps the reserved row count when the parcel turns out ready or the agent completes the délégation', () => {
    const first = resolveConfirmReasonSlot(null, {
      orderId: 'o1',
      emptyOrder: false,
      address: address({ shippingCity: '' }),
      parcelFormats: null,
      parcelChecking: true,
    })
    const parcelReady = resolveConfirmReasonSlot(first.nextState, {
      orderId: 'o1',
      emptyOrder: false,
      address: address({ shippingCity: '' }),
      parcelFormats: null,
      parcelChecking: false,
    })
    expect(parcelReady.reservedRows).toBe(2)
    expect(parcelReady.spacerRows).toBe(1)

    const addressFixed = resolveConfirmReasonSlot(parcelReady.nextState, {
      orderId: 'o1',
      emptyOrder: false,
      address: address(),
      parcelFormats: null,
      parcelChecking: false,
    })
    expect(addressFixed.reservedRows).toBe(2)
    expect(addressFixed.spacerRows).toBe(2)
  })

  it('complete address + parcel check loading: 1 skeleton row on first paint, kept whether blocked or ready; resets on next order', () => {
    const first = resolveConfirmReasonSlot(null, {
      orderId: 'o1',
      emptyOrder: false,
      address: address(),
      parcelFormats: null,
      parcelChecking: true,
    })
    expect(first.showParcelSkeleton).toBe(true)
    expect(first.reservedRows).toBe(1)

    const ready = resolveConfirmReasonSlot(first.nextState, {
      orderId: 'o1',
      emptyOrder: false,
      address: address(),
      parcelFormats: null,
      parcelChecking: false,
    })
    expect(ready.reservedRows).toBe(1)
    expect(ready.spacerRows).toBe(1)

    const nextOrder = resolveConfirmReasonSlot(ready.nextState, {
      orderId: 'o2',
      emptyOrder: false,
      address: address(),
      parcelFormats: null,
      parcelChecking: false,
    })
    expect(nextOrder.reservedRows).toBe(0)
    expect(nextOrder.spacerRows).toBe(0)
  })
})
