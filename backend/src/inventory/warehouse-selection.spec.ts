import { WarehouseSelectionMode } from '@prisma/client'

import { WarehouseSelectionService } from './warehouse-selection.service'

describe('WarehouseSelectionService', () => {
  function makeService(opts: {
    mode: WarehouseSelectionMode
    levels: Record<string, Record<string, { onHand: number; reserved?: number }>>
    warehouses: Array<{
      id: string
      name: string
      isDefault: boolean
      priority: number
      governorate: string | null
      active?: boolean
    }>
  }) {
    const prisma = {
      inventoryLevel: {
        findMany: jest.fn(
          async ({
            where,
          }: {
            where: {
              variantId?: string | { in: string[] }
              warehouseId: string
            }
          }) => {
            const { warehouseId } = where
            const ids = Array.isArray((where.variantId as { in?: string[] } | undefined)?.in)
              ? (where.variantId as { in: string[] }).in
              : where.variantId
                ? [where.variantId as string]
                : Object.keys(opts.levels[warehouseId] ?? {})
            const out: Array<{
              variantId: string
              warehouseId: string
              onHand: number
              reserved: number
            }> = []
            for (const variantId of ids) {
              const row = opts.levels[warehouseId]?.[variantId]
              if (!row) continue
              out.push({
                variantId,
                warehouseId,
                onHand: row.onHand,
                reserved: row.reserved ?? 0,
              })
            }
            return out
          },
        ),
      },
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn(async () => opts.warehouses.find((w) => w.isDefault)!),
      listActiveOrdered: jest.fn(async () =>
        [...opts.warehouses]
          .filter((w) => w.active !== false)
          .sort((a, b) => a.priority - b.priority),
      ),
    }
    const inventorySettings = {
      getSettings: jest.fn(async () => ({
        stockSourceMode: 'AFTER_LEAD',
        warehouseSelectionMode: opts.mode,
      })),
    }
    return new WarehouseSelectionService(
      prisma as never,
      warehouses as never,
      inventorySettings as never,
    )
  }

  const demand = new Map([
    ['v1', { qty: 5, title: 'Prod', sku: 'P1', sellWithoutStock: false }],
  ])

  it('DEFAULT → entrepôt par défaut seulement', async () => {
    const svc = makeService({
      mode: WarehouseSelectionMode.DEFAULT,
      warehouses: [
        { id: 'a', name: 'A', isDefault: false, priority: 0, governorate: 'Tunis' },
        { id: 'b', name: 'B', isDefault: true, priority: 10, governorate: 'Sfax' },
      ],
      levels: {
        a: { v1: { onHand: 100 } },
        b: { v1: { onHand: 5 } },
      },
    })
    const pick = await svc.pickForDemand({ tenantId: 't1', demand })
    expect(pick.ok).toBe(true)
    if (pick.ok) expect(pick.warehouseId).toBe('b')
  })

  it('PRIORITY → premier qui peut tout servir (A insuffisant → B)', async () => {
    const svc = makeService({
      mode: WarehouseSelectionMode.PRIORITY,
      warehouses: [
        { id: 'a', name: 'A', isDefault: true, priority: 0, governorate: null },
        { id: 'b', name: 'B', isDefault: false, priority: 1, governorate: null },
      ],
      levels: {
        a: { v1: { onHand: 2 } },
        b: { v1: { onHand: 10 } },
      },
    })
    const pick = await svc.pickForDemand({ tenantId: 't1', demand })
    expect(pick.ok).toBe(true)
    if (pick.ok) expect(pick.warehouseId).toBe('b')
  })

  it('PROXIMITY → gouvernerat commande d’abord', async () => {
    const svc = makeService({
      mode: WarehouseSelectionMode.PROXIMITY,
      warehouses: [
        { id: 'tunis', name: 'Tunis', isDefault: true, priority: 10, governorate: 'Tunis' },
        { id: 'sfax', name: 'Sfax', isDefault: false, priority: 0, governorate: 'Sfax' },
      ],
      levels: {
        tunis: { v1: { onHand: 10 } },
        sfax: { v1: { onHand: 10 } },
      },
    })
    const pick = await svc.pickForDemand({
      tenantId: 't1',
      demand,
      shippingGov: 'Sfax',
    })
    expect(pick.ok).toBe(true)
    if (pick.ok) expect(pick.warehouseId).toBe('sfax')
  })

  it('aucun WH ne peut tout servir → fail + perWarehouse', async () => {
    const svc = makeService({
      mode: WarehouseSelectionMode.PRIORITY,
      warehouses: [
        { id: 'a', name: 'A', isDefault: true, priority: 0, governorate: null },
        { id: 'b', name: 'B', isDefault: false, priority: 1, governorate: null },
      ],
      levels: {
        a: { v1: { onHand: 2 } },
        b: { v1: { onHand: 3 } },
      },
    })
    const pick = await svc.pickForDemand({ tenantId: 't1', demand })
    expect(pick.ok).toBe(false)
    if (!pick.ok) {
      expect(pick.perWarehouse).toHaveLength(2)
      expect(svc.formatAwaitingMessage(pick)).toContain('A:')
      expect(svc.formatAwaitingMessage(pick)).toContain('B:')
    }
  })

  it('forceWarehouseId refuse si insuffisant même si B a du stock', async () => {
    const svc = makeService({
      mode: WarehouseSelectionMode.PRIORITY,
      warehouses: [
        { id: 'a', name: 'A', isDefault: true, priority: 0, governorate: null },
        { id: 'b', name: 'B', isDefault: false, priority: 1, governorate: null },
      ],
      levels: {
        a: { v1: { onHand: 2 } },
        b: { v1: { onHand: 100 } },
      },
    })
    const pick = await svc.pickForDemand({
      tenantId: 't1',
      demand,
      forceWarehouseId: 'a',
    })
    expect(pick.ok).toBe(false)
  })

  it('niveaux préchargés : aucune requête, même décision', async () => {
    const svc = makeService({
      mode: WarehouseSelectionMode.PRIORITY,
      warehouses: [
        { id: 'a', name: 'A', isDefault: true, priority: 0, governorate: null },
        { id: 'b', name: 'B', isDefault: false, priority: 1, governorate: null },
      ],
      levels: {},
    })
    const levels = new Map([
      ['a', new Map([['v1', { onHand: 6, reserved: 3 }]])],
      ['b', new Map([['v1', { onHand: 9, reserved: 0 }]])],
    ])
    const pick = await svc.pickForDemand({
      tenantId: 't1',
      demand,
      preloaded: {
        settings: { stockSourceMode: 'AFTER_LEAD', warehouseSelectionMode: 'PRIORITY' } as never,
        candidates: [
          { id: 'a', name: 'A' },
          { id: 'b', name: 'B' },
        ] as never,
        levels,
      },
    })
    expect(pick.ok).toBe(true)
    if (pick.ok) expect(pick.warehouseId).toBe('b')
    const prisma = (svc as unknown as { prisma: { inventoryLevel: { findMany: jest.Mock } } }).prisma
    expect(prisma.inventoryLevel.findMany).not.toHaveBeenCalled()
  })
})
