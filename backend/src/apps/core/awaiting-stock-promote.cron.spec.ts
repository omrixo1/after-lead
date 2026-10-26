import { AwaitingStockPromoteCron } from './awaiting-stock-promote.cron'

describe('AwaitingStockPromoteCron', () => {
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
})
