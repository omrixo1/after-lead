import { AwaitingStockPromoteCron } from './awaiting-stock-promote.cron'

describe('AwaitingStockPromoteCron', () => {
  const prev = process.env.DISABLE_BACKGROUND_JOBS

  beforeEach(() => {
    // Unit tests call tick() directly — must not be muted by the Jest default flag.
    process.env.DISABLE_BACKGROUND_JOBS = 'false'
  })

  afterEach(() => {
    if (prev === undefined) delete process.env.DISABLE_BACKGROUND_JOBS
    else process.env.DISABLE_BACKGROUND_JOBS = prev
  })

  it('délègue à promoteAwaitingStockFifoAllTenants', async () => {
    const stock = {
      promoteAwaitingStockFifoAllTenants: jest.fn(async () => ({ tenants: 2, promoted: 3 })),
    }
    const cron = new AwaitingStockPromoteCron(stock as never)
    await cron.tick()
    expect(stock.promoteAwaitingStockFifoAllTenants).toHaveBeenCalledTimes(1)
  })

  it('avale les erreurs (filet de sécurité)', async () => {
    const stock = {
      promoteAwaitingStockFifoAllTenants: jest.fn(async () => {
        throw new Error('boom')
      }),
    }
    const cron = new AwaitingStockPromoteCron(stock as never)
    await expect(cron.tick()).resolves.toBeUndefined()
  })

  it('no-op when DISABLE_BACKGROUND_JOBS', async () => {
    process.env.DISABLE_BACKGROUND_JOBS = 'true'
    const stock = {
      promoteAwaitingStockFifoAllTenants: jest.fn(async () => ({ tenants: 0, promoted: 0 })),
    }
    const cron = new AwaitingStockPromoteCron(stock as never)
    await cron.tick()
    expect(stock.promoteAwaitingStockFifoAllTenants).not.toHaveBeenCalled()
  })
})
