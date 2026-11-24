import { BadRequestException } from '@nestjs/common'
import { InventoryMovementType } from '@prisma/client'

import { StockService } from './stock.service'
import { WarehouseSelectionService } from './warehouse-selection.service'

describe('StockService.transfer', () => {
  it('TRANSFER_OUT/IN atomique et refuse si disponible insuffisant', async () => {
    const levels: Record<string, { id: string; onHand: number; reserved: number }> = {
      'v1:a': { id: 'la', onHand: 3, reserved: 1 },
      'v1:b': { id: 'lb', onHand: 0, reserved: 0 },
    }
    const movements: Array<{ type: string; qty: number; warehouseId: string }> = []

    const tx = {
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...vals: unknown[]) => {
        // planDebit : tous les niveaux (variante, entrepôt) joints à leur emplacement
        if (strings.join('?').includes('JOIN "WarehouseLocation"')) {
          const [variantId, warehouseId] = vals.map(String)
          return Object.entries(levels)
            .filter(([key]) => key === `${variantId}:${warehouseId}`)
            .map(([, row]) => ({
              id: row.id,
              locationId: warehouseId,
              onHand: row.onHand,
              code: 'STOCK-GENERAL',
              pickable: true,
              active: true,
              sortOrder: 0,
            }))
        }
        // lockLevel : variantId puis locationId (= warehouseId via mock WMS)
        const variantId = String(vals[0])
        const locationId = String(vals[1])
        const key = `${variantId}:${locationId}`
        const row = levels[key] ?? { id: key, onHand: 0, reserved: 0 }
        levels[key] = row
        return [{ ...row, variantId, warehouseId: locationId, locationId }]
      }),
      inventoryLevel: {
        create: jest.fn(
          async ({
            data,
          }: {
            data: { variantId: string; warehouseId: string; locationId?: string }
          }) => {
            const key = `${data.variantId}:${data.locationId ?? data.warehouseId}`
            levels[key] = { id: key, onHand: 0, reserved: 0 }
            return levels[key]
          },
        ),
        update: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: { onHand?: number | { decrement: number }; reserved?: number }
          }) => {
            const entry = Object.entries(levels).find(([, v]) => v.id === where.id)
            if (!entry) return
            const [key, row] = entry
            const onHand =
              typeof data.onHand === 'object' ? row.onHand - data.onHand.decrement : (data.onHand ?? row.onHand)
            levels[key] = { ...row, onHand, reserved: data.reserved ?? row.reserved }
          },
        ),
        // Somme des niveaux de l’entrepôt (ici : un seul niveau par entrepôt)
        aggregate: jest.fn(async ({ where }: { where: { variantId: string; warehouseId: string } }) => {
          const row = levels[`${where.variantId}:${where.warehouseId}`]
          return { _sum: { onHand: row?.onHand ?? 0, reserved: row?.reserved ?? 0, qualityControl: 0, damaged: 0, safetyStock: 0 } }
        }),
        findUnique: jest.fn(),
      },
      inventoryMovement: {
        create: jest.fn(async ({ data }: { data: { type: string; qty: number; warehouseId: string } }) => {
          movements.push(data)
          return data
        }),
      },
      warehouse: {
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          tenantId: 't1',
          name: where.id === 'a' ? 'A' : 'B',
          code: where.id,
          archivedAt: null,
        })),
      },
      stockLayer: { findMany: jest.fn(async () => []) },
      order: { findMany: jest.fn(async () => []) },
    }

    const prisma = {
      $transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
      order: { findMany: jest.fn(async () => []) },
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn(async () => ({ id: 'a', name: 'A' })),
      listActiveOrdered: jest.fn(async () => []),
      list: jest.fn(async () => []),
    }
    const inventorySettings = {
      getSettings: jest.fn(async () => ({
        stockSourceMode: 'AFTER_LEAD',
        warehouseSelectionMode: 'DEFAULT',
      })),
      assertStockMutationsAllowed: jest.fn(async () => undefined),
      shouldSkipLocalReserveShip: jest.fn(async () => false),
    }
    const stock = new StockService(
      prisma as never,
      warehouses as never,
      new WarehouseSelectionService(prisma as never, warehouses as never, inventorySettings as never),
      {
        // En unit test : locationId = warehouseId pour réutiliser les clés v1:a / v1:b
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

    await expect(
      stock.transfer({
        tenantId: 't1',
        fromWarehouseId: 'a',
        toWarehouseId: 'b',
        lines: [{ variantId: 'v1', qty: 5 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException)

    await stock.transfer({
      tenantId: 't1',
      fromWarehouseId: 'a',
      toWarehouseId: 'b',
      lines: [{ variantId: 'v1', qty: 2 }],
    })

    expect(levels['v1:a']!.onHand).toBe(1)
    expect(levels['v1:b']!.onHand).toBe(2)
    expect(movements.map((m) => m.type)).toEqual([
      InventoryMovementType.TRANSFER_OUT,
      InventoryMovementType.TRANSFER_IN,
    ])
    expect(movements[0]?.qty).toBe(-2)
    expect(movements[1]?.qty).toBe(2)
  })
})
