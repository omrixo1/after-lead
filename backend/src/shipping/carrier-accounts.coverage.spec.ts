import { CarrierAccountsService } from './carrier-accounts.service'

function setup(opts: { regionsSyncedAt: string | null; govs: string[] }) {
  const prisma = {
    carrierAccount: { findMany: jest.fn().mockResolvedValue([{ settingsJson: { regionsSyncedAt: opts.regionsSyncedAt } }]) },
    carrierRegion: { findMany: jest.fn().mockResolvedValue(opts.govs.map((matchedGov) => ({ matchedGov }))) },
  }
  return new CarrierAccountsService(prisma as never, {} as never, {} as never, {} as never, {} as never)
}

describe('CarrierAccountsService.coverageByKey', () => {
  it('Intigo: the synchronised regions once a full sync has completed', async () => {
    const svc = setup({ regionsSyncedAt: '2026-12-07T11:05:00.000Z', govs: ['Tunis', 'Ariana'] })
    expect((await svc.coverageByKey(['intigo'])).get('intigo')).toEqual(['Tunis', 'Ariana'])
  })

  it('Intigo: an interrupted sync (partial catalogue) is « unknown », never « Hors zone »', async () => {
    const svc = setup({ regionsSyncedAt: null, govs: ['Ariana', 'Béja', 'Ben Arous'] })
    expect((await svc.coverageByKey(['intigo'])).get('intigo')).toBeNull()
  })

  it('other carriers have no list', async () => {
    const svc = setup({ regionsSyncedAt: null, govs: [] })
    expect((await svc.coverageByKey(['shipper'])).get('shipper')).toBeNull()
  })
})
