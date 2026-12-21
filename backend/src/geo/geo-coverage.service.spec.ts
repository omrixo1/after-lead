import { GeoCoverageService } from './geo-coverage.service'

function setup(opts: {
  account?: { id: string; name: string; carrierKey: string; defaultDeliveryFee: number | null } | null
  governorates?: string[] | null
  tariff?: unknown
}) {
  const prisma = {
    carrierAccount: {
      findFirst: jest.fn().mockResolvedValue(
        opts.account === undefined ? { id: 'ca1', name: 'Intigo', carrierKey: 'intigo', defaultDeliveryFee: null } : opts.account,
      ),
    },
    shippingTariff: { findFirst: jest.fn().mockResolvedValue(opts.tariff ?? null) },
  }
  const accounts = {
    coverageByKey: jest.fn().mockResolvedValue(new Map([['intigo', opts.governorates ?? null]])),
  }
  const svc = new GeoCoverageService(prisma as never, accounts as never)
  return { svc, prisma, accounts }
}

const tariff = {
  versions: [
    {
      id: 'v1',
      validFrom: new Date('2020-01-01'),
      baseDeliveryFee: 8,
      returnFeeSameAsDelivery: true,
      returnFee: null,
      relanceFreeCount: 2,
      relanceFee: 0,
      zones: [
        { governorate: 'Tunis', delegation: null, deliveryFee: 6 },
        { governorate: 'Tunis', delegation: 'La Marsa', deliveryFee: 6.5 },
      ],
    },
  ],
}

describe('GeoCoverageService', () => {
  it('fee: délégation zone → gouvernorat zone → tariff base; coverage from the carrier regions', async () => {
    const { svc } = setup({ governorates: ['Tunis', 'Ariana'], tariff })
    const ctx = (await svc.carrierContext('t1', 'ca1'))!
    expect(ctx.carrier).toEqual({ id: 'ca1', name: 'Intigo', carrierKey: 'intigo' })
    expect(svc.coverageOf(ctx, { governorate: 'Tunis', delegation: 'La Marsa' })).toEqual({ covered: true, fee: 6.5 })
    expect(svc.coverageOf(ctx, { governorate: 'Tunis', delegation: 'Le Bardo' })).toEqual({ covered: true, fee: 6 })
    expect(svc.coverageOf(ctx, { governorate: 'Sfax', delegation: null })).toEqual({ covered: false, fee: 8 })
  })

  it('no region list → coverage unknown (null); no tariff → account fee, else 7 TND', async () => {
    const withFee = setup({ account: { id: 'ca1', name: 'Intigo', carrierKey: 'intigo', defaultDeliveryFee: 9 } })
    const a = (await withFee.svc.carrierContext('t1', 'ca1'))!
    expect(withFee.svc.coverageOf(a, { governorate: 'Sfax', delegation: null })).toEqual({ covered: null, fee: 9 })
    const plain = setup({})
    const b = (await plain.svc.carrierContext('t1', 'ca1'))!
    expect(plain.svc.coverageOf(b, { governorate: 'Sfax', delegation: null })).toEqual({ covered: null, fee: 7 })
  })

  it('scopes the carrier to the tenant, caches it, and never writes', async () => {
    const { svc, prisma } = setup({ tariff })
    await svc.carrierContext('t1', 'ca1')
    await svc.carrierContext('t1', 'ca1')
    expect(prisma.carrierAccount.findFirst).toHaveBeenCalledTimes(1)
    expect(prisma.carrierAccount.findFirst.mock.calls[0][0].where).toEqual({ id: 'ca1', tenantId: 't1' })
    expect(Object.keys(prisma.shippingTariff)).toEqual(['findFirst'])
    expect(await svc.carrierContext('t1', '')).toBeNull()
  })

  it('a carrier of another tenant yields no context', async () => {
    const { svc } = setup({ account: null })
    expect(await svc.carrierContext('t1', 'other')).toBeNull()
  })

  it('snapshotOf serialises zones and the tariff for the client', async () => {
    const { svc } = setup({ governorates: ['Tunis', 'Ariana'], tariff })
    const ctx = (await svc.carrierContext('t1', 'ca1'))!
    expect(svc.snapshotOf(ctx)).toEqual({
      carrier: { id: 'ca1', name: 'Intigo', carrierKey: 'intigo' },
      coveredGovernorates: ['Tunis', 'Ariana'],
      baseFee: 7,
      tariff: {
        baseDeliveryFee: 8,
        zones: [
          { governorate: 'Tunis', delegation: null, deliveryFee: 6 },
          { governorate: 'Tunis', delegation: 'La Marsa', deliveryFee: 6.5 },
        ],
      },
    })
  })
})
