import { InventoryMovementType, OrderStatus } from '@prisma/client'

import { StockService } from './stock.service'

/**
 * Simule 2 RESERVE concurrentes sur 1 unité : la 2e voit reserved déjà incrémenté
 * grâce au FOR UPDATE (ici mocké séquentiellement après lock).
 */
describe('StockService concurrency / bundles / idempotency', () => {
  function makeLevel(onHand: number, reserved = 0) {
    return {
      id: 'lvl1',
      variantId: 'v1',
      warehouseId: 'w1',
      onHand,
      reserved,
      reorderPoint: 0,
      updatedAt: new Date(),
    }
  }

  it('2e réserve échoue quand available=0 (pas de négatif)', async () => {
    let level = makeLevel(1, 0)
    const movements: unknown[] = []
    const tx = {
      $queryRaw: jest.fn(async () => [level]),
      inventoryLevel: {
        create: jest.fn(),
        update: jest.fn(async ({ data }: { data: { reserved?: number; onHand?: number } }) => {
          level = {
            ...level,
            reserved: data.reserved ?? level.reserved,
            onHand: data.onHand ?? level.onHand,
          }
          return level
        }),
      },
      inventoryMovement: {
        create: jest.fn(async ({ data }: { data: unknown }) => {
          // simulate unique (orderId,type,variantId)
          const d = data as { orderId?: string; type: string; variantId: string }
          const dup = movements.find(
            (m) =>
              (m as { orderId?: string }).orderId === d.orderId &&
              (m as { type: string }).type === d.type &&
              (m as { variantId: string }).variantId === d.variantId,
          )
          if (dup) {
            const err = new Error('Unique') as Error & { code: string }
            err.code = 'P2002'
            Object.setPrototypeOf(err, require('@prisma/client').Prisma.PrismaClientKnownRequestError?.prototype ?? Error.prototype)
            // Fallback: StockService checks PrismaClientKnownRequestError
            const { Prisma } = require('@prisma/client')
            throw new Prisma.PrismaClientKnownRequestError('Unique', {
              code: 'P2002',
              clientVersion: 'test',
            })
          }
          movements.push(data)
          return data
        }),
      },
      variant: {
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          title: 'V',
          sku: 'S',
          isBundle: false,
          bundleComponents: [],
        })),
        findUnique: jest.fn(),
      },
      tenantInventorySettings: {
        upsert: jest.fn(async () => ({
          sellWithoutStock: false,
          allowConfirmUnmapped: true,
        })),
      },
    }

    const prisma = {
      tenantInventorySettings: tx.tenantInventorySettings,
      $transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
      order: { findMany: jest.fn().mockResolvedValue([]) },
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn(async () => ({ id: 'w1', tenantId: 't1', name: 'Main' })),
    }
    const stock = new StockService(prisma as never, warehouses as never, {
      notifyTenantManagers: jest.fn(),
    } as never)

    const lines = [
      {
        title: 'V',
        quantity: 1,
        unitPrice: 1,
        variantId: 'v1',
        mappingStatus: 'MAPPED' as const,
      },
    ]
    const a = await stock.tryReserveOrder({
      tenantId: 't1',
      orderId: 'o1',
      lines,
    })
    expect(a.ok).toBe(true)
    expect(level.reserved).toBe(1)

    const b = await stock.tryReserveOrder({
      tenantId: 't1',
      orderId: 'o2',
      lines,
    })
    expect(b.ok).toBe(false)
    if (!b.ok) expect(b.shortages[0]?.available).toBe(0)
    expect(level.reserved).toBe(1)
  })

  it('RELEASE idempotent (retry webhook / undo)', async () => {
    let level = makeLevel(5, 2)
    const created = new Set<string>()
    const tx = {
      $queryRaw: jest.fn(async () => [level]),
      inventoryLevel: {
        create: jest.fn(),
        update: jest.fn(async ({ data }: { data: { reserved: number } }) => {
          level = { ...level, reserved: data.reserved }
          return level
        }),
      },
      inventoryMovement: {
        create: jest.fn(async ({ data }: { data: { orderId: string; type: string; variantId: string } }) => {
          const key = `${data.orderId}:${data.type}:${data.variantId}`
          if (created.has(key)) {
            const { Prisma } = require('@prisma/client')
            throw new Prisma.PrismaClientKnownRequestError('Unique', {
              code: 'P2002',
              clientVersion: 'test',
            })
          }
          created.add(key)
          return data
        }),
      },
      variant: {
        findFirst: jest.fn(async () => ({
          id: 'v1',
          title: 'V',
          sku: 'S',
          isBundle: false,
          bundleComponents: [],
        })),
      },
    }
    const prisma = {
      $transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
    }
    const stock = new StockService(
      prisma as never,
      { ensureDefaultWarehouse: jest.fn(async () => ({ id: 'w1' })) } as never,
      { notifyTenantManagers: jest.fn() } as never,
    )
    const lines = [
      { title: 'V', quantity: 2, unitPrice: 1, variantId: 'v1', mappingStatus: 'MAPPED' as const },
    ]
    await stock.releaseOrder({ tenantId: 't1', orderId: 'o1', lines })
    expect(level.reserved).toBe(0)
    await stock.releaseOrder({ tenantId: 't1', orderId: 'o1', lines })
    expect(level.reserved).toBe(0)
    expect(InventoryMovementType.RELEASE).toBe('RELEASE')
    expect(OrderStatus.AWAITING_STOCK).toBe('AWAITING_STOCK')
  })
})
