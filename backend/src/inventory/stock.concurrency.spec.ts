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
    const pushMovement = (data: {
      orderId?: string
      type: string
      variantId: string
      reserveCycle?: number
    }) => {
      const dup = movements.find(
        (m) =>
          (m as { orderId?: string }).orderId === data.orderId &&
          (m as { type: string }).type === data.type &&
          (m as { variantId: string }).variantId === data.variantId &&
          ((m as { reserveCycle?: number }).reserveCycle ?? 0) === (data.reserveCycle ?? 0),
      )
      if (dup) return null
      movements.push(data)
      return { id: `m${movements.length}` }
    }
    const tx = {
      $queryRaw: jest.fn(async (qs: TemplateStringsArray | string, ...params: unknown[]) => {
        const sql = Array.isArray(qs) ? qs.join('?') : String(qs)
        if (sql.includes('INSERT INTO "InventoryMovement"')) {
          // id, tenantId, variantId, warehouseId, type, qty, orderId, reserveCycle, ...
          const row = {
            orderId: params[6] as string,
            type: params[4] as string,
            variantId: params[2] as string,
            reserveCycle: Number(params[7] ?? 0),
          }
          const inserted = pushMovement(row)
          return inserted ? [inserted] : []
        }
        return [level]
      }),
      inventoryLevel: {
        aggregate: jest.fn(async () => ({ _sum: { onHand: level.onHand, reserved: level.reserved } })),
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
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: { orderId: string; type: string; variantId: string; reserveCycle: number }
          }) =>
            movements.find(
              (m) =>
                (m as { orderId?: string }).orderId === where.orderId &&
                (m as { type: string }).type === where.type &&
                (m as { variantId: string }).variantId === where.variantId &&
                ((m as { reserveCycle?: number }).reserveCycle ?? 0) === where.reserveCycle,
            ) ?? null,
        ),
        count: jest.fn(async ({ where }: { where: { type: string; orderId?: string } }) =>
          movements.filter(
            (m) =>
              (m as { type: string }).type === where.type &&
              (m as { orderId?: string }).orderId === where.orderId,
          ).length,
        ),
        create: jest.fn(async ({ data }: { data: unknown }) => {
          const d = data as {
            orderId?: string
            type: string
            variantId: string
            reserveCycle?: number
          }
          const inserted = pushMovement(d)
          if (!inserted) {
            const { Prisma } = require('@prisma/client')
            throw new Prisma.PrismaClientKnownRequestError('Unique', {
              code: 'P2002',
              clientVersion: 'test',
            })
          }
          return data
        }),
      },
      variant: {
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          title: 'V',
          sku: 'S',
          requiresShipping: true,
          isBundle: false,
          bundleComponents: [],
          product: { sellWithoutStock: false },
        })),
        findMany: jest.fn(async ({ where }: { where: { id?: { in: string[] } } }) =>
          (where.id?.in ?? ['v1']).map((id) => ({
            id,
            title: 'V',
            sku: 'S',
            requiresShipping: true,
            isBundle: false,
            bundleComponents: [],
            product: { sellWithoutStock: false },
          })),
        ),
        findUnique: jest.fn(),
      },
      tenantInventorySettings: {
        upsert: jest.fn(async () => ({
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
      ensureDefaultWarehouse: jest.fn(async () => ({
        id: 'w1',
        tenantId: 't1',
        name: 'Main',
        isDefault: true,
        priority: 0,
        governorate: null,
      })),
      listActiveOrdered: jest.fn(async () => [
        {
          id: 'w1',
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
        stockSourceMode: 'AFTER_LEAD',
        allowConfirmUnmapped: true,
        defaultReorderPoint: 0,
        warehouseSelectionMode: 'DEFAULT',
      })),
      shouldSkipLocalReserveShip: jest.fn(async () => false),
      assertStockMutationsAllowed: jest.fn(async () => undefined),
    }
    const { WarehouseSelectionService } = require('./warehouse-selection.service')
    Object.assign(tx, {
      order: {
        findFirst: jest.fn(async () => ({ shippingGov: null, warehouseId: null })),
        update: jest.fn(async () => ({})),
      },
      warehouse: {
        findFirst: jest.fn(async () => ({ id: 'w1', name: 'Main', tenantId: 't1' })),
      },
    })
    const warehouseSelection = new WarehouseSelectionService(
      prisma,
      warehouses,
      inventorySettings,
    )
    const stock = new StockService(
      prisma as never,
      warehouses as never,
      warehouseSelection as never,
      {
        defaultLocationId: jest.fn(async (_t: string, warehouseId: string) => warehouseId),
        sumLevelsForWarehouse: jest.fn(async () => ({
          onHand: level.onHand,
          reserved: level.reserved,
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
      $queryRaw: jest.fn(async (qs: TemplateStringsArray | string, ...params: unknown[]) => {
        const sql = Array.isArray(qs) ? qs.join('?') : String(qs)
        if (sql.includes('INSERT INTO "InventoryMovement"')) {
          const key = `${params[6]}:${params[4]}:${params[2]}:${Number(params[7] ?? 0)}`
          if (created.has(key)) return []
          created.add(key)
          return [{ id: key }]
        }
        return [level]
      }),
      inventoryLevel: {
        aggregate: jest.fn(async () => ({ _sum: { onHand: level.onHand, reserved: level.reserved } })),
        create: jest.fn(),
        update: jest.fn(async ({ data }: { data: { reserved: number } }) => {
          level = { ...level, reserved: data.reserved }
          return level
        }),
      },
      inventoryMovement: {
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: { orderId: string; type: string; variantId: string; reserveCycle: number }
          }) => {
            const key = `${where.orderId}:${where.type}:${where.variantId}:${where.reserveCycle}`
            return created.has(key) ? { id: key } : null
          },
        ),
        count: jest.fn(async ({ where }: { where: { type: string } }) => {
          const needle = `:${where.type}:`
          return [...created].filter((k) => k.includes(needle)).length
        }),
        create: jest.fn(
          async ({
            data,
          }: {
            data: {
              orderId: string
              type: string
              variantId: string
              reserveCycle?: number
            }
          }) => {
            const key = `${data.orderId}:${data.type}:${data.variantId}:${data.reserveCycle ?? 0}`
            if (created.has(key)) {
              const { Prisma } = require('@prisma/client')
              throw new Prisma.PrismaClientKnownRequestError('Unique', {
                code: 'P2002',
                clientVersion: 'test',
              })
            }
            created.add(key)
            return data
          },
        ),
      },
      variant: {
        findFirst: jest.fn(async () => ({
          id: 'v1',
          title: 'V',
          sku: 'S',
          requiresShipping: true,
          isBundle: false,
          bundleComponents: [],
          product: { sellWithoutStock: false },
        })),
        findMany: jest.fn(async () => [
          {
            id: 'v1',
            title: 'V',
            sku: 'S',
            requiresShipping: true,
            isBundle: false,
            bundleComponents: [],
            product: { sellWithoutStock: false },
          },
        ]),
      },
    }
    Object.assign(tx, {
      order: {
        findFirst: jest.fn(async () => ({
          warehouseId: 'w1',
          shippingGov: null,
        })),
      },
      warehouse: {
        findFirst: jest.fn(async () => ({ id: 'w1', name: 'Main', tenantId: 't1' })),
      },
    })
    const prisma = {
      $transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn(async () => ({ id: 'w1', name: 'Main' })),
      listActiveOrdered: jest.fn(async () => [{ id: 'w1', name: 'Main', isDefault: true }]),
    }
    const inventorySettings = {
      getSettings: jest.fn(async () => ({
        stockSourceMode: 'AFTER_LEAD',
        allowConfirmUnmapped: true,
        warehouseSelectionMode: 'DEFAULT',
      })),
      shouldSkipLocalReserveShip: jest.fn(async () => false),
      assertStockMutationsAllowed: jest.fn(async () => undefined),
    }
    const { WarehouseSelectionService } = require('./warehouse-selection.service')
    const stock = new StockService(
      prisma as never,
      warehouses as never,
      new WarehouseSelectionService(prisma, warehouses, inventorySettings) as never,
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
