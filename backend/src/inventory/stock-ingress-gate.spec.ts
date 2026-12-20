import { OrderStatus, StockSourceMode } from '@prisma/client'

import { formatStockHoldReason, type StoredOrderLine } from './inventory.types'
import { StockService } from './stock.service'

function line(partial: Partial<StoredOrderLine> & { title: string; quantity: number }): StoredOrderLine {
  return {
    unitPrice: 10,
    mappingStatus: 'MAPPED',
    variantId: 'v1',
    ...partial,
  }
}

describe('formatStockHoldReason', () => {
  it('formats drawer message', () => {
    expect(
      formatStockHoldReason([
        {
          variantId: 'v1',
          title: 'The Collection Snowboard: Liquid',
          sku: null,
          need: 1,
          available: 0,
        },
      ]),
    ).toBe('The Collection Snowboard: Liquid : 0 dispo, 1 demandé')
  })
})

describe('StockService evaluateIngressStock / promote', () => {
  function makeStock(opts: {
    onHand: number
    reserved?: number
    sellWithoutStock?: boolean
    mode?: 'AFTER_LEAD' | 'CHANNEL'
  }) {
    const levelRow = {
      id: 'lvl1',
      onHand: opts.onHand,
      reserved: opts.reserved ?? 0,
      variantId: 'v1',
      warehouseId: 'wh1',
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prisma: any = {
      inventoryLevel: {
        findUnique: jest.fn(async () => levelRow),
        findMany: jest.fn(async () => [levelRow]),
        aggregate: jest.fn(async () => ({ _sum: { onHand: levelRow.onHand, reserved: levelRow.reserved } })),
        create: jest.fn(async () => levelRow),
        update: jest.fn(async ({ data }: { data: Record<string, number> }) => {
          Object.assign(levelRow, data)
          return levelRow
        }),
      },
      warehouse: {
        findFirst: jest.fn(async () => ({ id: 'wh1', name: 'Main', tenantId: 't1' })),
      },
      order: {
        findMany: jest.fn(async () => []),
        findFirst: jest.fn(async () => ({ warehouseId: 'wh1', shippingGov: null })),
        update: jest.fn(async ({ data }: { data: { status: OrderStatus } }) => ({
          status: data.status,
        })),
      },
      variant: {
        findFirst: jest.fn(async () => ({
          id: 'v1',
          title: 'The Collection Snowboard: Liquid',
          sku: 'LIQUID',
          requiresShipping: true,
          isBundle: false,
          bundleComponents: [],
          product: { id: 'p1', sellWithoutStock: opts.sellWithoutStock ?? false },
        })),
        findMany: jest.fn(async () => [
          {
            id: 'v1',
            title: 'The Collection Snowboard: Liquid',
            sku: 'LIQUID',
            requiresShipping: true,
            inventoryTracked: true,
            isBundle: false,
            bundleComponents: [],
            product: { id: 'p1', sellWithoutStock: opts.sellWithoutStock ?? false },
          },
        ]),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
      $queryRaw: jest.fn(async (qs: TemplateStringsArray | string, ...params: unknown[]) => {
        const sql = Array.isArray(qs) ? qs.join('?') : String(qs)
        if (sql.includes('INSERT INTO "InventoryMovement"')) {
          return [{ id: params[0] }]
        }
        return [levelRow]
      }),
      inventoryMovement: {
        create: jest.fn(async () => ({})),
        findFirst: jest.fn(async () => null),
        count: jest.fn(async () => 0),
      },
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn(async () => ({
        id: 'wh1',
        name: 'Main',
        isDefault: true,
        priority: 0,
        governorate: null,
      })),
      listActiveOrdered: jest.fn(async () => [
        {
          id: 'wh1',
          name: 'Main',
          isDefault: true,
          priority: 0,
          governorate: null,
          archivedAt: null,
          active: true,
        },
      ]),
    }
    const inventorySettings = {
      getSettings: jest.fn(async () => ({
        stockSourceMode:
          opts.mode === 'CHANNEL' ? StockSourceMode.CHANNEL : StockSourceMode.AFTER_LEAD,
        allowConfirmUnmapped: true,
        defaultReorderPoint: 0,
        warehouseSelectionMode: 'DEFAULT',
      })),
      shouldSkipLocalReserveShip: jest.fn(async () => opts.mode === 'CHANNEL'),
      assertStockMutationsAllowed: jest.fn(async () => undefined),
    }
    const { WarehouseSelectionService } = require('./warehouse-selection.service')
    const warehouseSelection = new WarehouseSelectionService(
      prisma,
      warehouses,
      inventorySettings,
    )
    const wmsLocations = {
      defaultLocationId: jest.fn(async (_t: string, warehouseId: string) => warehouseId),
      sumLevelsForWarehouse: jest.fn(async () => ({
        onHand: levelRow.onHand,
        reserved: levelRow.reserved,
        qualityControl: 0,
        damaged: 0,
        safetyStock: 0,
        incoming: 0,
        reorderPoint: 0,
      })),
    }
    const stock = new StockService(
      prisma as never,
      warehouses as never,
      warehouseSelection as never,
      wmsLocations as never,
      { createInbound: jest.fn(), consumeAtLocation: jest.fn(async () => []), splitMove: jest.fn() } as never,
      { notifyTenantManagers: jest.fn(async () => undefined) } as never,
      inventorySettings as never,
    )
    return { stock, prisma }
  }

  const mappedLines = [line({ title: 'The Collection Snowboard: Liquid', quantity: 1, variantId: 'v1' })]

  it('Hors stock OFF + 0 dispo → gate fail (hors file)', async () => {
    const { stock } = makeStock({ onHand: 0, sellWithoutStock: false })
    const gate = await stock.evaluateIngressStock({ tenantId: 't1', lines: mappedLines })
    expect(gate.ok).toBe(false)
    if (!gate.ok) {
      expect(gate.shortages[0]?.available).toBe(0)
      expect(gate.shortages[0]?.need).toBe(1)
    }
  })

  it('Hors stock ON + 0 dispo → gate ok (entre en file)', async () => {
    const { stock } = makeStock({ onHand: 0, sellWithoutStock: true })
    const gate = await stock.evaluateIngressStock({ tenantId: 't1', lines: mappedLines })
    expect(gate.ok).toBe(true)
    if (gate.ok) expect(gate.warehouseId).toBe('wh1')
  })

  it('PROXIMITY à l’ingest utilise shippingGov', async () => {
    const { stock, prisma } = makeStock({ onHand: 2, sellWithoutStock: false })
    const tunis = {
      id: 'wh-tunis',
      name: 'Tunis',
      isDefault: true,
      priority: 0,
      governorate: 'Tunis',
    }
    const sfax = {
      id: 'wh-sfax',
      name: 'Sfax',
      isDefault: false,
      priority: 1,
      governorate: 'Sfax',
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn(async () => tunis),
      listActiveOrdered: jest.fn(async () => [tunis, sfax]),
    }
    prisma.inventoryLevel.findUnique = jest.fn(
      async ({
        where,
      }: {
        where: { variantId_warehouseId: { warehouseId: string } }
      }) => {
        const wid = where.variantId_warehouseId.warehouseId
        return {
          id: `lvl-${wid}`,
          onHand: wid === 'wh-sfax' ? 10 : 0,
          reserved: 0,
          variantId: 'v1',
          warehouseId: wid,
        }
      },
    )
    const inventorySettings = {
      getSettings: jest.fn(async () => ({
        stockSourceMode: StockSourceMode.AFTER_LEAD,
        sellWithoutStock: false,
        allowConfirmUnmapped: false,
        warehouseSelectionMode: 'PROXIMITY',
      })),
      shouldSkipLocalReserveShip: jest.fn(async () => false),
      assertStockMutationsAllowed: jest.fn(async () => undefined),
    }
    const { WarehouseSelectionService } = require('./warehouse-selection.service')
    const warehouseSelection = new WarehouseSelectionService(
      prisma,
      warehouses,
      inventorySettings,
    )
    const stock2 = new StockService(
      prisma as never,
      warehouses as never,
      warehouseSelection as never,
      {
        defaultLocationId: jest.fn(async (_t: string, warehouseId: string) => warehouseId),
        sumLevelsForWarehouse: jest.fn(async () => ({
          onHand: 0,
          reserved: 0,
          qualityControl: 0,
          damaged: 0,
          safetyStock: 0,
          incoming: 0,
          reorderPoint: 0,
        })),
      } as never,
      { createInbound: jest.fn(), consumeAtLocation: jest.fn(async () => []), splitMove: jest.fn() } as never,
      { notifyTenantManagers: jest.fn() } as never,
      inventorySettings as never,
    )
    const gate = await stock2.evaluateIngressStock({
      tenantId: 't1',
      lines: mappedLines,
      shippingGov: 'Sfax',
    })
    expect(gate.ok).toBe(true)
    if (gate.ok) expect(gate.warehouseId).toBe('wh-sfax')
  })

  it('lignes mixtes : une ligne OFF sans stock → fail', async () => {
    const { stock, prisma } = makeStock({ onHand: 0, sellWithoutStock: false })
    prisma.variant.findFirst = jest.fn(async ({ where }: { where: { id: string } }) => {
      if (where.id === 'v2') {
        return {
          id: 'v2',
          title: 'OK product',
          sku: 'OK',
          isBundle: false,
          bundleComponents: [],
          product: { sellWithoutStock: true },
        }
      }
      return {
        id: 'v1',
        title: 'Liquid',
        sku: 'LIQUID',
        isBundle: false,
        bundleComponents: [],
        product: { sellWithoutStock: false },
      }
    })
    const lines = [
      line({ title: 'Liquid', quantity: 1, variantId: 'v1' }),
      line({ title: 'OK', quantity: 1, variantId: 'v2' }),
    ]
    const gate = await stock.evaluateIngressStock({ tenantId: 't1', lines })
    expect(gate.ok).toBe(false)
  })

  it('promote AWAITING_STOCK → PENDING FIFO + SSE when stock recovers', async () => {
    const { stock, prisma } = makeStock({ onHand: 5, sellWithoutStock: false })
    const uncalled = [
      {
        id: 'o-old',
        lines: mappedLines,
        isCod: true,
        unreachableAt: null,
        externalNumber: '1001',
        confirmedAt: null,
        createdAt: new Date('2026-01-01'),
      },
      {
        id: 'o-new',
        lines: mappedLines,
        isCod: true,
        unreachableAt: null,
        externalNumber: '1002',
        confirmedAt: null,
        createdAt: new Date('2026-01-02'),
      },
    ]
    prisma.order.findMany = jest.fn(async (q: { where?: { confirmedAt?: unknown } }) => {
      if (q.where && 'confirmedAt' in q.where && q.where.confirmedAt === null) return uncalled
      return []
    })
    const transitioned: string[] = []
    stock.setTransitionService({
      transition: async (orderId, toStatus) => {
        transitioned.push(`${orderId}:${toStatus}`)
        return { appliedStatus: toStatus, shortages: undefined }
      },
    })
    const notified: string[] = []
    stock.setQueueEvents({
      notifyOrderAvailable: (tenantId, opts) => {
        notified.push(`${tenantId}:${opts?.orderId}`)
      },
    })

    await stock.promoteAwaitingStockFifo('t1')

    expect(transitioned).toEqual(['o-old:PENDING', 'o-new:PENDING'])
    expect(notified).toEqual(['t1:o-old', 't1:o-new'])
  })

  it('promote confirmed waiting before uncalled (FIFO confirmedAt)', async () => {
    const { stock, prisma } = makeStock({ onHand: 1, sellWithoutStock: false })
    const confirmed = [
      {
        id: 'o-confirmed-late',
        lines: mappedLines,
        isCod: false,
        unreachableAt: null,
        externalNumber: '2002',
        confirmedAt: new Date('2026-01-02'),
        shippingGov: null,
      },
      {
        id: 'o-confirmed-early',
        lines: mappedLines,
        isCod: false,
        unreachableAt: null,
        externalNumber: '2001',
        confirmedAt: new Date('2026-01-01'),
        shippingGov: null,
      },
    ]
    const uncalled = [
      {
        id: 'o-uncalled',
        lines: mappedLines,
        isCod: true,
        unreachableAt: null,
        externalNumber: '1000',
        confirmedAt: null,
        shippingGov: null,
      },
    ]
    prisma.order.findMany = jest.fn(async (q: { where?: { confirmedAt?: unknown }; orderBy?: unknown }) => {
      if (q.where && typeof q.where.confirmedAt === 'object' && q.where.confirmedAt !== null) {
        // confirmedAt: { not: null } — return sorted as DB would (asc confirmedAt)
        return [...confirmed].sort(
          (a, b) => a.confirmedAt!.getTime() - b.confirmedAt!.getTime(),
        )
      }
      if (q.where && q.where.confirmedAt === null) return uncalled
      return []
    })
    // Only 1 unit: first confirmed consumes via transition mock without real reserve;
    // gate always sees onHand 5 from makeStock — use onHand 1 and fail gate after first
    // by decrementing mock. Simpler: assert call order of transitions.
    let remaining = 1
    const origEval = stock.evaluateIngressStock.bind(stock)
    jest.spyOn(stock, 'evaluateIngressStock').mockImplementation(async (args) => {
      if (remaining <= 0) {
        return {
          ok: false as const,
          shortages: [{ variantId: 'v1', title: 'x', sku: null, need: 1, available: 0 }],
        }
      }
      remaining -= 1
      return origEval(args)
    })
    const transitioned: string[] = []
    stock.setTransitionService({
      transition: async (orderId, toStatus) => {
        transitioned.push(`${orderId}:${toStatus}`)
        return { appliedStatus: toStatus, shortages: undefined }
      },
    })

    await stock.promoteAwaitingStockFifo('t1')

    expect(transitioned[0]).toBe('o-confirmed-early:CONFIRMED')
    expect(transitioned).not.toContain('o-uncalled:PENDING')
  })

  it('confirm + stock OK → reserve succeeds (En préparation path)', async () => {
    const { stock, prisma } = makeStock({ onHand: 4, sellWithoutStock: false })
    prisma.order.findFirst = jest.fn(async () => ({
      shippingGov: null,
      warehouseId: 'wh1',
    }))
    prisma.$transaction = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma))
    const result = await stock.tryReserveOrder({
      tenantId: 't1',
      orderId: 'o1',
      lines: mappedLines,
    })
    expect(result.ok).toBe(true)
  })

  it('confirm + 0 stock → reserve fails with the shortage (Attente stock path)', async () => {
    const { stock, prisma } = makeStock({ onHand: 0, sellWithoutStock: false })
    prisma.order.findFirst = jest.fn(async () => ({
      shippingGov: null,
      warehouseId: 'wh1',
    }))
    prisma.$transaction = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma))
    const result = await stock.tryReserveOrder({
      tenantId: 't1',
      orderId: 'o1',
      lines: mappedLines,
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.shortages[0]).toMatchObject({ variantId: 'v1', need: 1, available: 0 })
    }
  })

  it('tryReserve at 0 succeeds when Vente sans stock is ON and records the reservation', async () => {
    const { stock, prisma } = makeStock({ onHand: 0, sellWithoutStock: true })
    prisma.order.findFirst = jest.fn(async () => ({
      shippingGov: null,
      warehouseId: 'wh1',
    }))
    prisma.$transaction = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma))
    const result = await stock.tryReserveOrder({
      tenantId: 't1',
      orderId: 'o1',
      lines: mappedLines,
    })
    expect(result.ok).toBe(true)
    expect(prisma.inventoryLevel.update).toHaveBeenCalled()
  })

  it('promote skips when stock still insufficient', async () => {
    const { stock, prisma } = makeStock({ onHand: 0, sellWithoutStock: false })
    prisma.order.findMany = jest.fn(async () => [
      {
        id: 'o1',
        lines: mappedLines,
        isCod: true,
        unreachableAt: null,
        externalNumber: '1',
        confirmedAt: null,
        createdAt: new Date(),
      },
    ])
    const transition = jest.fn()
    stock.setTransitionService({ transition })
    await stock.promoteAwaitingStockFifo('t1')
    expect(transition).not.toHaveBeenCalled()
  })

  it('promote advances sellWithoutStock ON at 0 when selling without stock is allowed', async () => {
    const { stock, prisma } = makeStock({ onHand: 0, sellWithoutStock: true })
    prisma.order.findMany = jest.fn(async (q: { where?: { confirmedAt?: unknown } }) => {
      if (q.where && typeof q.where.confirmedAt === 'object') {
        return [
          {
            id: 'o-conf',
            lines: mappedLines,
            isCod: false,
            unreachableAt: null,
            externalNumber: '1',
            confirmedAt: new Date(),
            shippingGov: null,
            warehouseId: null,
            createdAt: new Date(),
          },
        ]
      }
      return []
    })
    const transition = jest.fn(async (_id: string, toStatus: OrderStatus) => ({
      appliedStatus: toStatus,
    }))
    stock.setTransitionService({ transition })
    await stock.promoteAwaitingStockFifo('t1')
    expect(transition).toHaveBeenCalled()
  })

  it('promote parcourt au-delà de 50 sans stock (ex. #1047 plus loin)', async () => {
    const { stock, prisma } = makeStock({ onHand: 5, sellWithoutStock: false })
    const blocked = Array.from({ length: 50 }, (_, i) => ({
      id: `blocked-${i}`,
      lines: mappedLines,
      isCod: false,
      unreachableAt: null,
      externalNumber: String(1000 + i),
      confirmedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
      shippingGov: null,
      warehouseId: null,
      createdAt: new Date(),
    }))
    const target = {
      id: 'o-1047',
      lines: mappedLines,
      isCod: false,
      unreachableAt: null,
      externalNumber: '1047',
      confirmedAt: new Date('2026-01-02T00:00:00Z'),
      shippingGov: null,
      warehouseId: null,
      createdAt: new Date(),
    }
    prisma.order.findMany = jest.fn(async (q: { where?: { OR?: unknown; confirmedAt?: unknown } }) => {
      if (!(q.where && typeof q.where.confirmedAt === 'object' && q.where.confirmedAt !== null)) {
        return []
      }
      if (!q.where.OR) return blocked
      return [target]
    })
    let scanned = 0
    jest.spyOn(stock, 'evaluateIngressStock').mockImplementation(async () => {
      scanned += 1
      if (scanned <= 50) {
        return {
          ok: false as const,
          shortages: [{ variantId: 'v1', title: 'x', sku: null, need: 1, available: 0 }],
        }
      }
      return { ok: true as const, warehouseId: 'wh1' }
    })
    const transitioned: string[] = []
    stock.setTransitionService({
      transition: async (orderId, toStatus) => {
        transitioned.push(`${orderId}:${toStatus}`)
        return { appliedStatus: toStatus }
      },
    })

    const res = await stock.promoteAwaitingStockFifo('t1')
    expect(scanned).toBe(51)
    expect(transitioned).toEqual(['o-1047:CONFIRMED'])
    expect(res.promoted).toBe(1)
  })
})
