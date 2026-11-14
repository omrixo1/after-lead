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
    const batches: unknown[][] = []
    const tx = {
      stockLayer: {
        findMany: jest.fn(async () =>
          [...layers].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime()),
        ),
        update: jest.fn(),
        create: jest.fn(),
      },
      $executeRaw: jest.fn(async (_sql: TemplateStringsArray, rows: { values: unknown[] }) => {
        batches.push(rows.values)
        return 2
      }),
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
    // Both layers in one statement: (id, qtyRemaining) pairs in FIFO order.
    expect(tx.stockLayer.update).not.toHaveBeenCalled()
    expect(batches).toEqual([['l1', 0, 'l2', 2]])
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
