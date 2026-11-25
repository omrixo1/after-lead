import { Prisma, StockSourceMode } from '@prisma/client'

import type { StoredOrderLine } from './inventory.types'
import { StockService } from './stock.service'
import { WarehouseSelectionService } from './warehouse-selection.service'

/**
 * Mode Boutique (boutique maître) : le disponible After Lead vaut
 * stock boutique (miroir, onHand) − nos réservations pour les commandes
 * confirmées non expédiées. La boutique affiche encore l’ancienne
 * quantité (webhook en retard) : aucune survente possible.
 */
describe('StockService — mode Boutique : disponible net des réservations', () => {
  const levelRow = { id: 'lvl1', variantId: 'v1', warehouseId: 'wh1', onHand: 5, reserved: 0 }
  const movements: Array<{ type: string; qty: number; orderId: string; reserveCycle: number }> = []

  function makeStock() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prisma: any = {
      inventoryLevel: {
        findUnique: jest.fn(async () => levelRow),
        aggregate: jest.fn(async () => ({ _sum: { onHand: levelRow.onHand, reserved: levelRow.reserved } })),
        update: jest.fn(async ({ data }: { data: Record<string, number> }) => {
          Object.assign(levelRow, data)
          return levelRow
        }),
        create: jest.fn(async () => levelRow),
      },
      order: {
        findFirst: jest.fn(async () => ({ warehouseId: 'wh1', shippingGov: null })),
        update: jest.fn(async () => ({})),
        findMany: jest.fn(async () => []),
      },
      warehouse: { findFirst: jest.fn(async () => ({ id: 'wh1', name: 'Main', tenantId: 't1' })) },
      variant: {
        findFirst: jest.fn(async () => ({
          id: 'v1',
          title: 'Produit test',
          sku: 'SKU-1',
          requiresShipping: true,
          isBundle: false,
          bundleComponents: [],
          product: { sellWithoutStock: false },
        })),
        findMany: jest.fn(async () => [
          {
            id: 'v1',
            title: 'Produit test',
            sku: 'SKU-1',
            requiresShipping: true,
            isBundle: false,
            bundleComponents: [],
            product: { sellWithoutStock: false },
          },
        ]),
      },
      inventoryMovement: {
        create: jest.fn(
          async ({ data }: { data: { type: string; qty: number; orderId: string; reserveCycle: number } }) => {
            const dup = movements.some(
              (m) =>
                m.orderId === data.orderId &&
                m.type === data.type &&
                m.reserveCycle === data.reserveCycle,
            )
            if (dup) {
              throw new Prisma.PrismaClientKnownRequestError('duplicate', {
                code: 'P2002',
                clientVersion: 'test',
              })
            }
            movements.push(data)
            return data
          },
        ),
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: { orderId: string; type: string; variantId?: string; reserveCycle: number }
          }) => {
            const hit = movements.find(
              (m) =>
                m.orderId === where.orderId &&
                m.type === where.type &&
                m.reserveCycle === where.reserveCycle,
            )
            return hit ? { id: 'existing' } : null
          },
        ),
        count: jest.fn(async ({ where }: { where: { orderId: string; type: string } }) =>
          movements.filter((m) => m.orderId === where.orderId && m.type === where.type).length,
        ),
      },
      // shipOrder always looks for a finished pick / used parcel (no pick, no parcel here).
      pickTask: { findFirst: jest.fn(async () => null) },
      wmsPrepackAllocation: { findFirst: jest.fn(async () => null) },
      $queryRaw: jest.fn(async (qs: TemplateStringsArray | string, ...params: unknown[]) => {
        const sql = Array.isArray(qs) ? qs.join('?') : String(qs)
        if (sql.includes('INSERT INTO "InventoryMovement"')) {
          const data = {
            orderId: params[6] as string,
            type: params[4] as string,
            qty: params[5] as number,
            reserveCycle: Number(params[7] ?? 0),
          }
          const dup = movements.some(
            (m) =>
              m.orderId === data.orderId &&
              m.type === data.type &&
              m.reserveCycle === data.reserveCycle,
          )
          if (dup) return []
          movements.push(data)
          return [{ id: params[0] }]
        }
        return [levelRow]
      }),
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn(async () => ({ id: 'wh1', name: 'Main' })),
      listActiveOrdered: jest.fn(async () => [
        { id: 'wh1', name: 'Main', isDefault: true, priority: 0, governorate: null, archivedAt: null, active: true },
      ]),
    }
    const inventorySettings = {
      getSettings: jest.fn(async () => ({
        stockSourceMode: StockSourceMode.CHANNEL,
        allowConfirmUnmapped: false,
        defaultReorderPoint: 0,
        warehouseSelectionMode: 'DEFAULT',
      })),
      shouldSkipLocalReserveShip: jest.fn(async () => true),
      assertStockMutationsAllowed: jest.fn(async () => undefined),
    }
    const warehouseSelection = new WarehouseSelectionService(
      prisma as never,
      warehouses as never,
      inventorySettings as never,
    )
    const stock = new StockService(
      prisma as never,
      warehouses as never,
      warehouseSelection as never,
      {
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
      } as never,
      { createInbound: jest.fn(), consumeAtLocation: jest.fn(async () => []), splitMove: jest.fn() } as never,
      { notifyTenantManagers: jest.fn(async () => undefined) } as never,
      inventorySettings as never,
    )
    return { stock }
  }

  beforeEach(() => {
    levelRow.onHand = 5
    levelRow.reserved = 0
    movements.length = 0
  })

  const lines = (quantity: number): StoredOrderLine[] => [
    { title: 'Produit test', quantity, unitPrice: 10, mappingStatus: 'MAPPED', variantId: 'v1' },
  ]

  it('3 confirmées puis boutique toujours à 5 : la 4e commande qui dépasse est refusée', async () => {
    const { stock } = makeStock()

    for (const orderId of ['o1', 'o2', 'o3']) {
      const res = await stock.tryReserveOrder({ tenantId: 't1', orderId, lines: lines(1) })
      expect(res.ok).toBe(true)
    }
    // La boutique affiche toujours 5 (webhook en retard) ; chez nous : 5 − 3 = 2.
    expect(levelRow.onHand).toBe(5)
    expect(levelRow.reserved).toBe(3)

    const tooMuch = await stock.tryReserveOrder({ tenantId: 't1', orderId: 'o4', lines: lines(3) })
    expect(tooMuch.ok).toBe(false)
    if (!tooMuch.ok) {
      expect(tooMuch.shortages[0]).toMatchObject({ variantId: 'v1', need: 3, available: 2 })
    }
    // Aucune survente : rien de plus n’a été réservé.
    expect(levelRow.reserved).toBe(3)

    // Une commande qui tient dans le net passe.
    const fits = await stock.tryReserveOrder({ tenantId: 't1', orderId: 'o5', lines: lines(2) })
    expect(fits.ok).toBe(true)
    expect(levelRow.reserved).toBe(5)
  })

  it('annulation et expédition libèrent la réservation, sans toucher onHand', async () => {
    const { stock } = makeStock()
    await stock.tryReserveOrder({ tenantId: 't1', orderId: 'o1', lines: lines(2) })
    await stock.tryReserveOrder({ tenantId: 't1', orderId: 'o2', lines: lines(1) })
    expect(levelRow.reserved).toBe(3)

    await stock.releaseOrder({ tenantId: 't1', orderId: 'o1', lines: lines(2) })
    expect(levelRow.reserved).toBe(1)
    expect(levelRow.onHand).toBe(5)

    await stock.shipOrder({ tenantId: 't1', orderId: 'o2', lines: lines(1) })
    expect(levelRow.reserved).toBe(0)
    // onHand reste le miroir boutique : jamais décrémenté localement.
    expect(levelRow.onHand).toBe(5)
  })
})
