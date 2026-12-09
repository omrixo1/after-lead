import { CarrierAccountsService } from './carrier-accounts.service'

function setup(opts: { govs: string[] }) {
  const prisma = {
    carrierRegion: { findMany: jest.fn().mockResolvedValue(opts.govs.map((matchedGov) => ({ matchedGov }))) },
  }
  return new CarrierAccountsService(prisma as never, {} as never, {} as never, {} as never, {} as never)
}

describe('CarrierAccountsService.coverageByKey', () => {
  it('Intigo: the synchronised regions once a full sync has completed', async () => {
    const svc = setup({ govs: ['Tunis', 'Ariana'] })
    expect(
      (await svc.coverageByKey(['intigo'], [{ regionsSyncedAt: '2026-12-07T11:05:00.000Z' }])).get('intigo'),
    ).toEqual(['Tunis', 'Ariana'])
  })

  it('Intigo: an interrupted sync (partial catalogue) is « unknown », never « Hors zone »', async () => {
    const svc = setup({ govs: ['Ariana', 'Béja', 'Ben Arous'] })
    expect((await svc.coverageByKey(['intigo'], [{ regionsSyncedAt: null }])).get('intigo')).toBeNull()
  })

  it('other carriers have no list', async () => {
    const svc = setup({ govs: [] })
    expect((await svc.coverageByKey(['shipper'])).get('shipper')).toBeNull()
  })
})
