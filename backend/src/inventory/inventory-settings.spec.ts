import { ForbiddenException } from '@nestjs/common'
import { MembershipRole, StockSourceMode } from '@prisma/client'

import { ChannelInventoryService } from './channel-inventory.service'
import { InventorySettingsService } from './inventory-settings.service'
import { StockService } from './stock.service'

describe('Inventory source mode (After Lead / Boutique)', () => {
  function makeSettingsService(prisma: unknown, stock?: unknown) {
    const cache = new Map<string, unknown>()
    return new InventorySettingsService(
      prisma as never,
      {
        ensureDefaultWarehouse: jest.fn(async () => ({ id: 'w1', name: 'Main' })),
        getDefaultWarehouse: jest.fn(async () => ({ id: 'w1', name: 'Main' })),
      } as never,
      (stock ?? {
        applyChannelOnHandTarget: jest.fn(async () => true),
        applyOnHandDelta: jest.fn(async () => null),
      }) as never,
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
  }

  it('AGENT ne peut pas changer les réglages', async () => {
    const svc = makeSettingsService({
      tenantInventorySettings: {
        upsert: jest.fn(async () => ({ tenantId: 't1' })),
      },
    })
    await expect(
      svc.patchSettings('t1', { allowConfirmUnmapped: true }, MembershipRole.AGENT),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('mode After Lead: webhook inventaire Shopify → stock inchangé', async () => {
    const applyChannelStockImport = jest.fn()
    const prisma = {
      tenantInventorySettings: {
        findUnique: jest.fn(async () => ({
          stockSourceMode: StockSourceMode.AFTER_LEAD,
          masterConnectionId: null,
        })),
      },
      productMapping: { findFirst: jest.fn() },
    }
    const channel = new ChannelInventoryService(
      prisma as never,
      { applyChannelStockImport } as never,
    )
    const res = await channel.applyInventoryLevelWebhook({
      tenantId: 't1',
      connectionId: 'c1',
      inventoryItemId: '123',
      available: 0,
    })
    expect(res).toEqual({ updated: false, reason: 'mode_after_lead' })
    expect(applyChannelStockImport).not.toHaveBeenCalled()
  })

  it('mode Boutique: webhook met à jour onHand', async () => {
    const applyChannelStockImport = jest.fn(async () => undefined)
    const prisma = {
      tenantInventorySettings: {
        findUnique: jest.fn(async () => ({
          stockSourceMode: StockSourceMode.CHANNEL,
          masterConnectionId: 'c1',
          channelInventoryLocationId: 'loc1',
        })),
      },
      productMapping: {
        findFirst: jest.fn(async () => ({ variantId: 'v1', inventoryItemId: '123' })),
      },
      warehouse: {
        findFirst: jest.fn(async () => null),
        findMany: jest.fn(async () => [
          { id: 'w1', externalLocationId: 'loc1' },
        ]),
      },
      inventoryMovement: {
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    }
    const channel = new ChannelInventoryService(
      prisma as never,
      { applyChannelStockImport } as never,
    )
    const res = await channel.applyInventoryLevelWebhook({
      tenantId: 't1',
      connectionId: 'c1',
      inventoryItemId: '123',
      available: 7,
      locationId: 'loc1',
    })
    expect(res.updated).toBe(true)
    expect(applyChannelStockImport).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        variantId: 'v1',
        channelOnHand: 7,
      }),
    )
  })

  it('mode Boutique: webhook = écho de notre propre envoi → ignoré', async () => {
    const applyChannelStockImport = jest.fn(async () => undefined)
    const prisma = {
      tenantInventorySettings: {
        findUnique: jest.fn(async () => ({
          stockSourceMode: StockSourceMode.CHANNEL,
          masterConnectionId: 'c1',
          channelInventoryLocationId: 'loc1',
        })),
      },
      appConnection: {
        findFirst: jest.fn(async () => ({
          settings: {
            stockPush: {
              enabled: true,
              locationMappings: { loc1: 'w1' },
              variantErrors: {},
              lastPushed: {
                '123@loc1': { quantity: 7, at: new Date().toISOString() },
              },
            },
          },
        })),
      },
      productMapping: {
        findFirst: jest.fn(async () => ({ variantId: 'v1', inventoryItemId: '123' })),
      },
      warehouse: { findMany: jest.fn(async () => []) },
      inventoryMovement: { updateMany: jest.fn(async () => ({ count: 0 })) },
    }
    const channel = new ChannelInventoryService(
      prisma as never,
      { applyChannelStockImport } as never,
    )
    const res = await channel.applyInventoryLevelWebhook({
      tenantId: 't1',
      connectionId: 'c1',
      inventoryItemId: '123',
      available: 7,
      locationId: 'loc1',
    })
    expect(res).toEqual({ updated: false, reason: 'echo_own_push' })
    expect(applyChannelStockImport).not.toHaveBeenCalled()
  })

  it('réception refusée en mode Boutique (403)', async () => {
    const inventorySettings = {
      getSettings: jest.fn(async () => ({
        stockSourceMode: StockSourceMode.CHANNEL,
        stockMutationsLocked: true,
        stockMutationsLockReason: 'Stock géré par afterlead-test — modifiez-le dans Shopify',
      })),
      assertStockMutationsAllowed: jest.fn(async () => {
        throw new ForbiddenException(
          'Stock géré par afterlead-test — modifiez-le dans Shopify',
        )
      }),
      shouldSkipLocalReserveShip: jest.fn(async () => true),
    }
    const stock = new StockService(
      {} as never,
      { ensureDefaultWarehouse: jest.fn(), getDefaultWarehouse: jest.fn(async () => null) } as never,
      {} as never,
      {} as never,
      { createInbound: jest.fn(), consumeAtLocation: jest.fn(async () => []), splitMove: jest.fn() } as never,
      { notifyTenantManagers: jest.fn() } as never,
      inventorySettings as never,
    )
    await expect(
      stock.receive({
        tenantId: 't1',
        lines: [{ variantId: 'v1', qty: 1 }],
        reason: 'test',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('bascule After Lead → Boutique: snapshot + mouvements', async () => {
    const snapshots: unknown[] = []
    const levels = [{ variantId: 'v1', warehouseId: 'w1', onHand: 10, reserved: 2 }]
    const applyChannelOnHandTarget = jest.fn(async () => {
      levels[0]!.onHand = 1
      return true
    })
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
          name: 'afterlead-test',
          provider: 'shopify',
          tenantId: 't1',
        })),
      },
      inventoryLevel: {
        findMany: jest.fn(async () => levels),
        findUnique: jest.fn(async () => levels[0]),
      },
      inventorySnapshot: {
        create: jest.fn(async ({ data }: { data: unknown }) => {
          snapshots.push(data)
          return data
        }),
      },
      auditLog: { create: jest.fn(async () => ({})) },
    }
    const svc = makeSettingsService(prisma, { applyChannelOnHandTarget, applyOnHandDelta: jest.fn() })
    const res = await svc.switchSource({
      tenantId: 't1',
      role: MembershipRole.OWNER,
      actorUserId: 'u1',
      toMode: StockSourceMode.CHANNEL,
      masterConnectionId: 'c1',
      channelQtys: new Map([['v1', 1]]),
    })
    expect(snapshots).toHaveLength(1)
    expect((snapshots[0] as { reason: string }).reason).toContain('afterlead-test')
    expect(applyChannelOnHandTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        variantId: 'v1',
        targetOnHand: 1,
        reason: expect.stringContaining('afterlead-test'),
      }),
    )
    expect(res.reservedWarnings).toEqual([
      { variantId: 'v1', reserved: 2, onHand: 1 },
    ])
    expect(res.settings.stockSourceMode).toBe(StockSourceMode.CHANNEL)
  })

  it('bascule Boutique → After Lead (reset zéro): mouvements ADJUST', async () => {
    const deltas: unknown[] = []
    const levels = [{ variantId: 'v1', warehouseId: 'w1', onHand: 8, reserved: 0 }]
    const applyOnHandDelta = jest.fn(async (args: { delta: number; reason: string }) => {
      deltas.push(args)
      levels[0]!.onHand += args.delta
      return { onHand: levels[0]!.onHand }
    })
    const prisma = {
      tenantInventorySettings: {
        upsert: jest
          .fn()
          .mockResolvedValueOnce({
            tenantId: 't1',
            stockSourceMode: StockSourceMode.CHANNEL,
            masterConnectionId: 'c1',
          })
          .mockResolvedValue({
            tenantId: 't1',
            stockSourceMode: StockSourceMode.AFTER_LEAD,
            masterConnectionId: null,
            channelInventoryLocationId: null,
            allowConfirmUnmapped: true,
            pushStockToChannel: false,
            defaultReorderPoint: 0,
            lowStockNotify: true,
            lastSourceSwitchAt: new Date(),
            lastSourceSwitchByUserId: 'u1',
            lastSourceSwitchFrom: 'CHANNEL',
            lastSourceSwitchTo: 'AFTER_LEAD',
          }),
        update: jest.fn(async () => ({})),
        findUnique: jest.fn(async () => ({
          stockSourceMode: StockSourceMode.AFTER_LEAD,
          masterConnectionId: null,
        })),
      },
      appConnection: {
        findFirst: jest.fn(async () => ({ id: 'c1', name: 'Shop', provider: 'shopify' })),
      },
      inventoryLevel: {
        findMany: jest.fn(async () => levels),
      },
      inventorySnapshot: { create: jest.fn(async ({ data }: { data: unknown }) => data) },
      auditLog: { create: jest.fn(async () => ({})) },
    }
    const svc = makeSettingsService(prisma, {
      applyChannelOnHandTarget: jest.fn(),
      applyOnHandDelta,
    })
    await svc.switchSource({
      tenantId: 't1',
      role: MembershipRole.TENANT_ADMIN,
      actorUserId: 'u1',
      toMode: StockSourceMode.AFTER_LEAD,
      afterLeadSeed: 'zero',
    })
    expect(deltas).toHaveLength(1)
    expect(deltas[0]).toMatchObject({
      delta: -8,
      reason: expect.stringContaining('After Lead'),
    })
    expect(levels[0]!.onHand).toBe(0)
  })

  it('isolation: connexion d’un autre tenant refusée à la bascule', async () => {
    const svc = makeSettingsService({
      tenantInventorySettings: {
        upsert: jest.fn(async () => ({
          tenantId: 't1',
          stockSourceMode: StockSourceMode.AFTER_LEAD,
          masterConnectionId: null,
        })),
      },
      appConnection: {
        findFirst: jest.fn(async () => null),
      },
    })
    await expect(
      svc.switchSource({
        tenantId: 't1',
        role: MembershipRole.OWNER,
        actorUserId: 'u1',
        toMode: StockSourceMode.CHANNEL,
        masterConnectionId: 'other-tenant-conn',
      }),
    ).rejects.toThrow(/Connexion introuvable/)
  })

  it('règle de sortie : FIFO forcé quand Emplacements (WMS) est OFF, même si FEFO a été enregistré', async () => {
    const row = (wmsEnabled: boolean) => ({
      tenantId: 't1',
      stockSourceMode: StockSourceMode.AFTER_LEAD,
      masterConnectionId: null,
      wmsEnabled,
      wmsIssueRule: 'FEFO',
      wmsFefo: true,
    })
    const off = makeSettingsService({
      tenantInventorySettings: { findUnique: jest.fn(async () => row(false)) },
    })
    expect((await off.getSettings('t1')).wmsIssueRule).toBe('FIFO')
    const on = makeSettingsService({
      tenantInventorySettings: { findUnique: jest.fn(async () => row(true)) },
    })
    expect((await on.getSettings('t1')).wmsIssueRule).toBe('FEFO')
  })
})
