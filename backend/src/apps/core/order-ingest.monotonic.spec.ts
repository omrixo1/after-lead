import { OrderIngestService } from './order-ingest.service'
import type { NormalizedOrder } from './normalized-order'

function baseOrder(over: Partial<NormalizedOrder> = {}): NormalizedOrder {
  return {
    externalId: 'ext-1',
    createdAt: new Date('2026-01-01'),
    currency: 'TND',
    total: 50,
    shippingFee: 0,
    isCod: true,
    customer: { name: 'Ali', phone: '+21622100187' },
    shipping: { city: 'Tunis', address: 'Centre' },
    lines: [{ title: 'Item', quantity: 1, unitPrice: 50 }],
    cancelled: false,
    ...over,
  }
}

describe('OrderIngestService monotonic + cancel', () => {
  it('flags cancel when already shipped instead of cancelling', async () => {
    const existing = {
      id: 'o1',
      tenantId: 't1',
      connectionId: 'c1',
      status: 'SHIPPED',
      externalStatus: 'fulfilled',
      raw: null,
    }
    const prisma = {
      order: {
        findUnique: jest.fn().mockResolvedValue(existing),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...existing, ...data })),
        create: jest.fn(),
      },
    }
    const service = new OrderIngestService(prisma as never)
    const result = await service.upsertFromNormalized({
      tenantId: 't1',
      connectionId: 'c1',
      source: 'shopify',
      order: baseOrder({ cancelled: true }),
    })
    expect(prisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ cancelFlagged: true }),
      }),
    )
    expect(result.order).toEqual(expect.objectContaining({ cancelFlagged: true }))
    expect(result.kind).toBe('updated')
  })

  it('rejects cross-tenant writes', async () => {
    const prisma = {
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'o1',
          tenantId: 'other',
          connectionId: 'c1',
          status: 'PENDING',
        }),
        update: jest.fn(),
        create: jest.fn(),
      },
    }
    const service = new OrderIngestService(prisma as never)
    await expect(
      service.upsertFromNormalized({
        tenantId: 't1',
        connectionId: 'c1',
        source: 'shopify',
        order: baseOrder(),
      }),
    ).rejects.toThrow(/tenant/)
  })
})
