import { StockLayerSourceType } from '@prisma/client'

import { StockLayerService } from './stock-layer.service'

describe('StockLayerService FIFO', () => {
  it('consumeAtLocation takes oldest receivedAt first', async () => {
    const layers = [
      {
        id: 'l2',
        qtyRemaining: 3,
        receivedAt: new Date('2026-10-20'),
        unitCost: null,
        batchNumber: null,
        expiryDate: null,
        sourceType: StockLayerSourceType.RECEPTION,
        sourceRef: null,
      },
      {
        id: 'l1',
        qtyRemaining: 5,
        receivedAt: new Date('2026-10-12'),
        unitCost: null,
        batchNumber: null,
        expiryDate: null,
        sourceType: StockLayerSourceType.RECEPTION,
        sourceRef: null,
      },
    ]
    const updates: Array<{ id: string; qtyRemaining: number }> = []
    const tx = {
      stockLayer: {
        findMany: jest.fn(async () =>
          [...layers].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime()),
        ),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: { qtyRemaining: number } }) => {
          updates.push({ id: where.id, qtyRemaining: data.qtyRemaining })
          return {}
        }),
        create: jest.fn(),
      },
      warehouseLocation: {
        findFirst: jest.fn(async () => ({ warehouseId: 'wh1' })),
      },
    }
    const svc = new StockLayerService({} as never)
    const slices = await svc.consumeAtLocation(tx as never, {
      tenantId: 't1',
      variantId: 'v1',
      locationId: 'loc1',
      qty: 6,
    })
    expect(slices.map((s) => s.layerId)).toEqual(['l1', 'l2'])
    expect(slices.map((s) => s.qty)).toEqual([5, 1])
    expect(updates).toEqual([
      { id: 'l1', qtyRemaining: 0 },
      { id: 'l2', qtyRemaining: 2 },
    ])
  })

  it('allocateFifoLocations groups by location then sorts by pick path', async () => {
    const db = {
      stockLayer: {
        findMany: jest.fn(async () => [
          {
            locationId: 'b',
            qtyRemaining: 2,
            receivedAt: new Date('2026-10-01'),
            location: { id: 'b', code: 'B-01', sortOrder: 20 },
          },
          {
            locationId: 'a',
            qtyRemaining: 4,
            receivedAt: new Date('2026-10-05'),
            location: { id: 'a', code: 'A-01', sortOrder: 10 },
          },
        ]),
      },
    }
    const svc = new StockLayerService({} as never)
    const alloc = await svc.allocateFifoLocations(db as never, {
      tenantId: 't1',
      warehouseId: 'wh1',
      variantId: 'v1',
      qty: 5,
    })
    // FIFO : 2 de B (plus ancien) puis 3 de A ; chemin : A puis B
    expect(alloc).toEqual([
      {
        locationId: 'a',
        locationCode: 'A-01',
        sortOrder: 10,
        qty: 3,
        oldestReceivedAt: new Date('2026-10-05'),
      },
      {
        locationId: 'b',
        locationCode: 'B-01',
        sortOrder: 20,
        qty: 2,
        oldestReceivedAt: new Date('2026-10-01'),
      },
    ])
  })
})
