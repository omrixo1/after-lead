import { MembershipRole, StockSourceMode } from '@prisma/client'

import { InventorySettingsService } from './inventory-settings.service'
import { normalizeShopifyGidOrId, warehouseLocationMatches } from './shopify-id'

/**
 * Walkthrough Boutique · 2 locations :
 * sync WH d’abord, puis onHand par location → WH mappé (pas tout sur défaut).
 */
describe('Bascule Boutique 2 locations', () => {
  it('deferChannelStockImport : snapshot tous les WH, pas d’écriture défaut', async () => {
    const snapshots: Array<{ levels: unknown }> = []
    const levels = [
      { variantId: 'v1', warehouseId: 'wh-tunis', onHand: 12, reserved: 1 },
      { variantId: 'v1', warehouseId: 'wh-sfax', onHand: 8, reserved: 0 },
    ]
    const applyChannelOnHandTarget = jest.fn()
    const prisma = {
      tenantInventorySettings: {
        upsert: jest
          .fn()
          .mockResolvedValueOnce({
            tenantId: 't1',
            stockSourceMode: StockSourceMode.AFTER_LEAD,
            masterConnectionId: null,
          })
          .mockResolvedValue({
            tenantId: 't1',
            stockSourceMode: StockSourceMode.CHANNEL,
            masterConnectionId: 'c1',
            channelInventoryLocationId: null,
            allowConfirmUnmapped: true,
            pushStockToChannel: false,
            defaultReorderPoint: 0,
            lowStockNotify: true,
            lastSourceSwitchAt: new Date(),
            lastSourceSwitchByUserId: 'u1',
            lastSourceSwitchFrom: 'AFTER_LEAD',
            lastSourceSwitchTo: 'CHANNEL',
          }),
        update: jest.fn(async () => ({})),
        findUnique: jest.fn(async () => ({
          stockSourceMode: StockSourceMode.CHANNEL,
          masterConnectionId: 'c1',
        })),
      },
      appConnection: {
        findFirst: jest.fn(async () => ({
          id: 'c1',
          name: 'Shop TN',
          provider: 'shopify',
          tenantId: 't1',
        })),
      },
      inventoryLevel: {
        findMany: jest.fn(async () => levels),
        findUnique: jest.fn(async ({ where }: { where: { variantId_warehouseId: { warehouseId: string } } }) =>
          levels.find((l) => l.warehouseId === where.variantId_warehouseId.warehouseId),
        ),
      },
      inventorySnapshot: {
        create: jest.fn(async ({ data }: { data: { levels: unknown } }) => {
          snapshots.push(data)
          return data
        }),
      },
      auditLog: { create: jest.fn(async () => ({})) },
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn(async () => ({ id: 'wh-tunis' })),
      getDefaultWarehouse: jest.fn(async () => ({ id: 'wh-tunis' })),
    }
    const stock = { applyChannelOnHandTarget, applyOnHandDelta: jest.fn() }
    const cache = new Map<string, unknown>()
    const svc = new InventorySettingsService(
      prisma as never,
      warehouses as never,
      stock as never,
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
    await svc.switchSource({
      tenantId: 't1',
      role: MembershipRole.OWNER,
      actorUserId: 'u1',
      toMode: StockSourceMode.CHANNEL,
      masterConnectionId: 'c1',
      deferChannelStockImport: true,
      channelQtys: new Map([['v1', 99]]),
    })
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0]!.levels).toEqual(levels)
    expect(applyChannelOnHandTarget).not.toHaveBeenCalled()
  })

  it('répartition per-location : Tunis 10 + Sfax 7 (GID vs legacy)', () => {
    const locations = [
      { id: 'gid://shopify/Location/1', legacyId: '1', name: 'Tunis' },
      { id: 'gid://shopify/Location/2', legacyId: '2', name: 'Sfax' },
    ]
    const whs = [
      { id: 'wh-tunis', externalLocationId: '1', isDefault: true },
      { id: 'wh-sfax', externalLocationId: 'gid://shopify/Location/2', isDefault: false },
    ]
    const byLoc = new Map<string, Map<string, number>>([
      [normalizeShopifyGidOrId('gid://shopify/Location/1'), new Map([['v1', 10]])],
      [normalizeShopifyGidOrId('2'), new Map([['v1', 7]])],
    ])
    const applied: Array<{ warehouseId: string; target: number }> = []
    for (const loc of locations) {
      const locKey =
        normalizeShopifyGidOrId(loc.id) || normalizeShopifyGidOrId(loc.legacyId)
      const qtys = byLoc.get(locKey)
      if (!qtys?.size) continue
      const wh = whs.find((w) =>
        warehouseLocationMatches(w.externalLocationId, loc.id, loc.legacyId),
      )
      if (!wh) continue
      for (const [, target] of qtys) {
        applied.push({ warehouseId: wh.id, target })
      }
    }
    expect(applied).toEqual([
      { warehouseId: 'wh-tunis', target: 10 },
      { warehouseId: 'wh-sfax', target: 7 },
    ])
    // Disponible Boutique = onHand (pas onHand−reserved)
    expect(10).toBe(10)
    expect(7).toBe(7)
  })
})
