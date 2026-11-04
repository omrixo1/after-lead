import { BadRequestException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { InventorySettingsService } from './inventory-settings.service'
import { QcStockService, computeQcLots, type QcMovementLike } from './qc-stock.service'

const H = 3_600_000
const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * H)

describe('computeQcLots (FIFO)', () => {
  it('garde le plus ancien lot non soldé et ses commandes', () => {
    const d100 = at(100)
    const d50 = at(50)
    const movements: QcMovementLike[] = [
      { qty: 3, fromBucket: 'DISPONIBLE', toBucket: 'QC', orderId: 'o1', createdAt: d100 },
      { qty: 2, fromBucket: 'DISPONIBLE', toBucket: 'QC', orderId: 'o2', createdAt: d50 },
      { qty: 3, fromBucket: 'QC', toBucket: 'DISPONIBLE', orderId: null, createdAt: at(10) },
    ]
    const lots = computeQcLots(movements, 2)
    expect(lots).toHaveLength(1)
    expect(lots[0].qty).toBe(2)
    expect(lots[0].orderId).toBe('o2')
    expect(lots[0].enteredAt.getTime()).toBe(d50.getTime())
  })

  it('aligne sur le solde réel quand les mouvements sont incomplets', () => {
    const d80 = at(80)
    const movements: QcMovementLike[] = [
      { qty: 5, fromBucket: null, toBucket: 'QC', orderId: 'o1', createdAt: d80 },
    ]
    const lots = computeQcLots(movements, 3)
    expect(lots.reduce((s, l) => s + l.qty, 0)).toBe(3)
    expect(lots[0].enteredAt.getTime()).toBe(d80.getTime())
  })

  it('ignore les mouvements hors QC', () => {
    const movements: QcMovementLike[] = [
      { qty: 4, fromBucket: 'DISPONIBLE', toBucket: 'ENGAGE', orderId: 'o1', createdAt: at(90) },
      { qty: 4, fromBucket: 'ENGAGE', toBucket: 'DISPONIBLE', orderId: 'o1', createdAt: at(80) },
    ]
    expect(computeQcLots(movements, 0)).toEqual([])
  })
})

describe('QcStockService.listQcItems', () => {
  it('expose âge, seuil et commandes liées des lots restants', async () => {
    const level = {
      variantId: 'v1',
      warehouseId: 'w1',
      qualityControl: 2,
      updatedAt: at(10),
      variant: { id: 'v1', title: 'Rouge', sku: 'SKU-1', product: { title: 'T-shirt' } },
      warehouse: { id: 'w1', name: 'Entrepôt principal' },
    }
    const prisma = {
      tenantInventorySettings: {
        findUnique: jest.fn(async () => ({ qcAlertHours: 48 })),
      },
      inventoryLevel: { findMany: jest.fn(async () => [level]) },
      inventoryMovement: {
        findMany: jest.fn(async () => [
          { variantId: 'v1', warehouseId: 'w1', qty: 3, fromBucket: 'D', toBucket: 'QC', orderId: 'o1', createdAt: at(100) },
          { variantId: 'v1', warehouseId: 'w1', qty: 2, fromBucket: 'D', toBucket: 'QC', orderId: 'o2', createdAt: at(72) },
          { variantId: 'v1', warehouseId: 'w1', qty: 3, fromBucket: 'QC', toBucket: 'DISPONIBLE', orderId: null, createdAt: at(5) },
        ]),
      },
      order: {
        findMany: jest.fn(async () => [{ id: 'o2', externalNumber: '#1002' }]),
      },
    }
    const svc = new QcStockService(prisma as never)
    const res = await svc.listQcItems('t1')
    expect(res.thresholdHours).toBe(48)
    expect(res.totalQty).toBe(2)
    expect(res.overdueCount).toBe(1)
    expect(res.items).toHaveLength(1)
    const item = res.items[0]
    expect(item.qty).toBe(2)
    expect(item.ageHours).toBeGreaterThan(71)
    expect(item.overdue).toBe(true)
    expect(item.orders).toEqual([{ id: 'o2', externalNumber: '#1002' }])
    expect(item.productTitle).toBe('T-shirt')
    expect(item.warehouseName).toBe('Entrepôt principal')
  })

  it('sans niveau QC : liste vide, seuil par défaut 48', async () => {
    const prisma = {
      tenantInventorySettings: { findUnique: jest.fn(async () => null) },
      inventoryLevel: { findMany: jest.fn(async () => []) },
    }
    const svc = new QcStockService(prisma as never)
    const res = await svc.listQcItems('t1')
    expect(res).toEqual({ items: [], thresholdHours: 48, totalQty: 0, overdueCount: 0 })
  })
})

describe('InventorySettingsService qcAlertHours', () => {
  function makeService() {
    const upsert = jest.fn(async () => ({}))
    const prisma = {
      tenantInventorySettings: {
        upsert,
        findUnique: jest.fn(async () => ({ stockRules: {}, stockRuleVersion: 1, stockRuleHistory: [] })),
      },
      tenant: { findUnique: jest.fn() },
    }
    const cache = new Map<string, unknown>()
    const svc = new InventorySettingsService(
      prisma as never,
      {
        ensureDefaultWarehouse: jest.fn(async () => ({ id: 'w1', name: 'Main' })),
        getDefaultWarehouse: jest.fn(async () => ({ id: 'w1', name: 'Main' })),
      } as never,
      {} as never,
      {
        get: (k: string) => cache.get(k) ?? null,
        set: (k: string, v: unknown) => cache.set(k, v),
        getOrSet: async (k: string, fn: () => Promise<unknown>) => {
          if (cache.has(k)) return cache.get(k)
          const v = await fn()
          cache.set(k, v)
          return v
        },
        invalidatePrefix: (p: string) => {
          for (const key of [...cache.keys()]) if (key.startsWith(p)) cache.delete(key)
        },
      } as never,
    )
    return { svc, upsert }
  }

  it('rejette un seuil hors bornes', async () => {
    const { svc } = makeService()
    await expect(
      svc.patchSettings('t1', { qcAlertHours: 0 }, MembershipRole.OWNER),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      svc.patchSettings('t1', { qcAlertHours: 721 }, MembershipRole.OWNER),
    ).rejects.toBeInstanceOf(BadRequestException)
  })
})
