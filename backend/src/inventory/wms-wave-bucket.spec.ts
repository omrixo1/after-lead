import {
  classifyBucket,
  isMonoOrder,
  nextWaveCode,
  primaryVariantId,
  unitCountOf,
} from './wms-wave-bucket'

describe('wms-wave-bucket', () => {
  it('detects mono as 1 line × qty 1', () => {
    expect(isMonoOrder([{ variantId: 'a', quantity: 1 }])).toBe(true)
    expect(isMonoOrder([{ variantId: 'a', quantity: 2 }])).toBe(false)
    expect(isMonoOrder([{ variantId: 'a', quantity: 1 }, { variantId: 'b', quantity: 1 }])).toBe(false)
  })

  it('classifies LABEL_ONLY when prepack free', () => {
    const order = {
      id: 'o1',
      lines: [{ variantId: 'a', quantity: 1 }],
      shippingGov: 'Tunis',
      shippingCity: null,
      boutiqueId: null,
      carrierAccountId: null,
      confirmedAt: null,
      createdAt: new Date(),
    }
    const templateBySig = new Map([['a:1', { id: 'tpl1', free: 3 }]])
    expect(classifyBucket(order, { templateBySig }).bucket).toBe('LABEL_ONLY')
    expect(classifyBucket(order, { templateBySig: new Map() }).bucket).toBe('MONO')
  })

  it('blocks missing address', () => {
    const r = classifyBucket(
      {
        id: 'o1',
        lines: [{ variantId: 'a', quantity: 1 }],
        shippingGov: null,
        shippingCity: null,
        boutiqueId: null,
        carrierAccountId: null,
        confirmedAt: null,
        createdAt: new Date(),
      },
      { templateBySig: new Map() },
    )
    expect(r).toMatchObject({ bucket: 'BLOCKED', reason: 'ADDRESS' })
  })

  it('counts units and primary variant', () => {
    expect(unitCountOf([{ variantId: 'a', quantity: 2 }, { variantId: 'b', quantity: 3 }])).toBe(5)
    expect(primaryVariantId([{ variantId: 'a', quantity: 1 }])).toBe('a')
    expect(nextWaveCode(new Date('2026-11-14T12:00:00Z'), 14)).toBe('V-20261114-014')
  })
})
