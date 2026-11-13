import { OrderStatus } from '@prisma/client'

import { ManifestShippingService } from './manifest-shipping.service'

describe('ManifestShippingService.listUnmanifested', () => {
  it('Prêt à expédier, not cancelled, in no manifest, scoped to the tenant', async () => {
    const findMany = jest.fn(async () => [])
    const svc = new (ManifestShippingService as unknown as new (...args: unknown[]) => ManifestShippingService)(
      { order: { findMany } },
      {},
      {},
      {},
      {},
      {},
      {},
    )
    await svc.listUnmanifested('t1')
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 't1',
          status: OrderStatus.READY_TO_SHIP,
          cancelled: false,
          manifestItems: { none: {} },
        },
      }),
    )
  })
})
