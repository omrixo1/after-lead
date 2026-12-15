import { OrdersService } from '../../orders/orders.service'

describe('OrdersService PII', () => {
  it('ne sélectionne jamais Order.raw', async () => {
    const findMany = jest.fn().mockResolvedValue([])
    const count = jest.fn().mockResolvedValue(0)
    const svc = new OrdersService(
      {
        order: { findMany, count },
        variant: { findMany: jest.fn().mockResolvedValue([]) },
        tenantConfirmationSettings: { findUnique: jest.fn().mockResolvedValue(null) },
        $queryRaw: jest.fn().mockResolvedValue([
          {
            nonPhysical: [],
            peers: [],
            undefinedKits: [],
            locks: [],
            carriers: [],
            sla: null,
          },
        ]),
      } as never,
      { transition: jest.fn() } as never,
      { computeShortages: jest.fn().mockResolvedValue([]) } as never,
      { get: () => null, getOrSet: async (_k: string, fn: () => Promise<unknown>) => fn(), set: jest.fn() } as never,
    )
    await svc.list({ tenantId: 't1' })
    const select = findMany.mock.calls[0][0].select
    expect(select.raw).toBeUndefined()
    expect(select.externalChangedAt).toBe(true)
  })
})
