import {
  DEFAULT_BASE_DELIVERY_FEE,
  DEFAULT_DISCREPANCY_THRESHOLD_TND,
  estimateFromVersion,
  hasCostDiscrepancy,
  pickVersionAt,
  relanceChargeForAttempt,
  resolveDeliveryFee,
  round3,
  sumShippingTotal,
  type TariffVersionInput,
} from './shipping-cost.logic'

function version(partial: Partial<TariffVersionInput> & { id: string; validFrom: Date }): TariffVersionInput {
  return {
    baseDeliveryFee: DEFAULT_BASE_DELIVERY_FEE,
    returnFeeSameAsDelivery: true,
    returnFee: null,
    relanceFreeCount: 2,
    relanceFee: 3,
    zones: [],
    ...partial,
  }
}

describe('shipping-cost.logic', () => {
  it('préremplit la base à 7.000 TND (éditable via version)', () => {
    expect(DEFAULT_BASE_DELIVERY_FEE).toBe(7)
    const v = version({ id: 'v1', validFrom: new Date('2026-01-01'), baseDeliveryFee: 8.5 })
    expect(estimateFromVersion(v, 'Tunis').deliveryFee).toBe(8.5)
  })

  it('exception gouvernorat (et délégation) override la base', () => {
    const v = version({
      id: 'v1',
      validFrom: new Date('2026-01-01'),
      zones: [
        { governorate: 'Sfax', deliveryFee: 9 },
        { governorate: 'Sfax', delegation: 'Sakiet Ezzit', deliveryFee: 10.5 },
      ],
    })
    expect(resolveDeliveryFee(v, 'Sfax').fee).toBe(9)
    expect(resolveDeliveryFee(v, 'Sfax', 'Sakiet Ezzit').fee).toBe(10.5)
    expect(resolveDeliveryFee(v, 'Tunis').fee).toBe(7)
    expect(resolveDeliveryFee(v, 'Sfax').matched).toBe('governorate')
    expect(resolveDeliveryFee(v, 'Sfax', 'Sakiet Ezzit').matched).toBe('delegation')
  })

  it('versioning : version validFrom ≤ date de création', () => {
    const versions = [
      version({ id: 'old', validFrom: new Date('2026-01-01'), baseDeliveryFee: 6 }),
      version({ id: 'mid', validFrom: new Date('2026-06-01'), baseDeliveryFee: 7 }),
      version({ id: 'new', validFrom: new Date('2026-10-01'), baseDeliveryFee: 8 }),
    ]
    expect(pickVersionAt(versions, new Date('2026-03-15'))?.id).toBe('old')
    expect(pickVersionAt(versions, new Date('2026-07-01'))?.id).toBe('mid')
    expect(pickVersionAt(versions, new Date('2026-10-23'))?.id).toBe('new')
    expect(pickVersionAt(versions, new Date('2025-01-01'))).toBeNull()
  })

  it('retour « Identique aux frais de livraison »', () => {
    const same = version({
      id: 'v1',
      validFrom: new Date(),
      returnFeeSameAsDelivery: true,
      zones: [{ governorate: 'Tunis', deliveryFee: 9 }],
    })
    expect(estimateFromVersion(same, 'Tunis').returnFee).toBe(9)
    const fixed = version({
      id: 'v2',
      validFrom: new Date(),
      returnFeeSameAsDelivery: false,
      returnFee: 4.5,
      zones: [{ governorate: 'Tunis', deliveryFee: 9 }],
    })
    expect(estimateFromVersion(fixed, 'Tunis').returnFee).toBe(4.5)
  })

  it('relance : N gratuites puis montant fixe', () => {
    expect(relanceChargeForAttempt(1, 2, 3)).toBe(0)
    expect(relanceChargeForAttempt(2, 2, 3)).toBe(0)
    expect(relanceChargeForAttempt(3, 2, 3)).toBe(3)
    expect(relanceChargeForAttempt(4, 2, 3.125)).toBe(3.125)
  })

  it('écart de coût : seuil TND (défaut 1.000)', () => {
    expect(DEFAULT_DISCREPANCY_THRESHOLD_TND).toBe(1)
    expect(hasCostDiscrepancy(7, 7.5, 1)).toEqual({ flag: false, amount: 0.5 })
    expect(hasCostDiscrepancy(7, 8.5, 1)).toEqual({ flag: true, amount: 1.5 })
    expect(hasCostDiscrepancy(null, 8, 1).flag).toBe(false)
  })

  it('somme des frais (3 décimales)', () => {
    expect(sumShippingTotal({ deliveryFee: 7, returnFee: 7, relanceFees: 3, otherFees: 0.001 })).toBe(
      round3(17.001),
    )
  })
})
