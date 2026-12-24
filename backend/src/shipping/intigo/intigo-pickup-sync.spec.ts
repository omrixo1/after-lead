import {
  pickupSummaryLine,
  resolveIntigoCityId,
  resolvePickupAddressSource,
} from './intigo-pickup-sync'

describe('intigo-pickup-sync', () => {
  it('prefers warehouse address over company', () => {
    const src = resolvePickupAddressSource({
      warehouse: { address: 'Rue A', city: 'La Soukra', governorate: 'Ariana' },
      company: { address: 'Rue B', city: 'Tunis', governorate: 'Tunis' },
    })
    expect(src?.source).toBe('warehouse')
    expect(src?.street).toBe('Rue A')
    expect(pickupSummaryLine(src!)).toBe('La Soukra, Ariana')
  })

  it('falls back to company when warehouse address empty', () => {
    const src = resolvePickupAddressSource({
      warehouse: { address: null, city: null, governorate: null },
      company: { address: '12 Av Habib Bourguiba', city: 'Tunis', governorate: 'Tunis' },
    })
    expect(src?.source).toBe('company')
    expect(src?.street).toContain('Habib')
  })

  it('accepts warehouse gouvernorat + délégation without a street', () => {
    const src = resolvePickupAddressSource({
      warehouse: { address: '', city: 'La Soukra', governorate: 'Ariana' },
      company: { address: 'Rue B', city: 'Tunis', governorate: 'Tunis' },
    })
    expect(src?.source).toBe('warehouse')
    expect(src?.street).toBe('La Soukra, Ariana')
  })

  it('returns null when neither address exists', () => {
    expect(
      resolvePickupAddressSource({
        warehouse: { address: '', city: '', governorate: '' },
        company: null,
      }),
    ).toBeNull()
  })

  it('maps gouvernorat to Intigo city id', () => {
    const mapped = resolveIntigoCityId({
      governorate: 'Ariana',
      cityRegions: [
        { externalId: 42, name: 'Ariana', matchedGov: 'Ariana', matchKind: 'matched' },
      ],
    })
    expect(mapped).toEqual({ cityId: 42, reason: 'matched' })
  })

  it('uses manual override when provided', () => {
    const mapped = resolveIntigoCityId({
      governorate: 'Unknown',
      overrideCityId: 7,
      cityRegions: [],
    })
    expect(mapped).toEqual({ cityId: 7, reason: 'override' })
  })

  it('reports unmatched when no city region fits', () => {
    const mapped = resolveIntigoCityId({
      governorate: 'Zaghouan',
      cityRegions: [
        { externalId: 1, name: 'Tunis', matchedGov: 'Tunis', matchKind: 'matched' },
      ],
    })
    expect(mapped.cityId).toBeNull()
    expect(mapped.reason).toBe('unmatched')
  })
})
