import { BadRequestException } from '@nestjs/common'
import { OrderStatus, ShippingManifestStatus } from '@prisma/client'

import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentLotsService } from './shipment-lots.service'

describe('Manifest pickup — lots + commandes', () => {
  function makeManifestSvc(opts: {
    manifest?: {
      id: string
      locked?: boolean
      status?: ShippingManifestStatus
      carrierAccountId?: string | null
      warehouseId?: string | null
    }
    order?: {
      id: string
      status?: OrderStatus
      cancelled?: boolean
      shipmentSyncedAt?: Date | null
      trackingNumber?: string | null
      warehouseId?: string | null
      carrierAccountId?: string | null
      lotId?: string | null
      lot?: { id: string; ref: string; manifestId: string | null } | null
    }
    existingItem?: boolean
    lot?: {
      id: string
      ref: string
      carrierAccountId?: string | null
      warehouseId?: string | null
      carrierName?: string
      orderIds: string[]
    }
  }) {
    const manifest = opts.manifest ?? {
      id: 'm1',
      locked: false,
      status: ShippingManifestStatus.OPEN,
      carrierAccountId: 'c1',
      warehouseId: 'w1',
    }
    const order = opts.order
    const lot = opts.lot

    const prisma = {
      shippingManifest: {
        findFirst: jest.fn(async () =>
          manifest
            ? {
                ...manifest,
                locked: manifest.locked ?? false,
                status: manifest.status ?? ShippingManifestStatus.OPEN,
              }
            : null,
        ),
        update: jest.fn(),
      },
      order: {
        findFirst: jest.fn(async () =>
          order
            ? {
                id: order.id,
                status: order.status ?? OrderStatus.READY_TO_SHIP,
                cancelled: order.cancelled ?? false,
                shipmentSyncedAt: order.shipmentSyncedAt ?? new Date(),
                trackingNumber: order.trackingNumber ?? 'TRK1',
                warehouseId: order.warehouseId ?? 'w1',
                carrierAccountId: order.carrierAccountId ?? 'c1',
                lotId: order.lotId ?? null,
                lot: order.lot ?? null,
              }
            : null,
        ),
        findMany: jest.fn(),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      shippingManifestItem: {
        findUnique: jest.fn(async () => (opts.existingItem ? { id: 'item1' } : null)),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'item-new',
          ...data,
        })),
        deleteMany: jest.fn(async () => ({ count: 1 })),
      },
      shipmentLot: {
        findFirst: jest.fn(async () =>
          lot
            ? {
                id: lot.id,
                ref: lot.ref,
                carrierAccountId: lot.carrierAccountId ?? 'c1',
                warehouseId: lot.warehouseId ?? 'w1',
                carrierAccount: { name: lot.carrierName ?? 'Intigo' },
                orders: lot.orderIds.map((id) => ({ id })),
                manifestId: null,
              }
            : null,
        ),
        findMany: jest.fn(async () => []),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({})),
      auditLog: { create: jest.fn(), findMany: jest.fn(async () => []) },
    }

    const transitions = { transition: jest.fn() }
    const settings = {
      getSettings: jest.fn(async () => ({
        lotsVerifyRequiredOnPickup: false,
      })),
    }
    prisma.shipmentLot.findMany = jest.fn(async () => [])
    const lotsSvc = {
      assertNoFlaggedOrders: jest.fn(async () => undefined),
    }
    const svc = new ManifestShippingService(
      prisma as never,
      { hashToken: jest.fn(() => 'h') } as never,
      transitions as never,
      {} as never,
      settings as never,
      lotsSvc as never,
    )
    return { svc, prisma, transitions, settings, lotsSvc, manifest, lot }
  }

  it('QR commande → ajoute uniquement cette commande', async () => {
    const { svc, prisma } = makeManifestSvc({
      order: { id: 'o1' },
    })
    await svc.addOrder({ tenantId: 't1', manifestId: 'm1', orderId: 'o1' })
    expect(prisma.shippingManifestItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ orderId: 'o1', manifestId: 'm1' }),
      }),
    )
  })

  it('bloque addLot si colis flaggé à retirer', async () => {
    const { svc, lotsSvc } = makeManifestSvc({
      lot: { id: 'lot1', ref: 'LOT-261028-01', orderIds: ['o1'] },
    })
    lotsSvc.assertNoFlaggedOrders.mockRejectedValueOnce(
      new BadRequestException('Retirez d’abord du carton : #1048'),
    )
    await expect(
      svc.addLot({ tenantId: 't1', manifestId: 'm1', lotId: 'lot1' }),
    ).rejects.toThrow(/Retirez d’abord/)
  })

  it('QR lot → ajoute toutes ses commandes', async () => {
    const { svc, prisma } = makeManifestSvc({
      lot: { id: 'lot1', ref: 'LOT-261028-01', orderIds: ['o1', 'o2'] },
      order: { id: 'o1' },
    })
    // addOrder is called per order — findFirst returns same shape for both
    prisma.order.findFirst
      .mockResolvedValueOnce({
        id: 'o1',
        status: OrderStatus.READY_TO_SHIP,
        cancelled: false,
        shipmentSyncedAt: new Date(),
        trackingNumber: 'T1',
        warehouseId: 'w1',
        carrierAccountId: 'c1',
        lotId: 'lot1',
        lot: { id: 'lot1', ref: 'LOT-261028-01', manifestId: 'm1' },
      })
      .mockResolvedValueOnce({
        id: 'o2',
        status: OrderStatus.READY_TO_SHIP,
        cancelled: false,
        shipmentSyncedAt: new Date(),
        trackingNumber: 'T2',
        warehouseId: 'w1',
        carrierAccountId: 'c1',
        lotId: 'lot1',
        lot: { id: 'lot1', ref: 'LOT-261028-01', manifestId: 'm1' },
      })

    const res = await svc.addLot({ tenantId: 't1', manifestId: 'm1', lotId: 'lot1' })
    expect(res.ok.map((x) => x.orderId).sort()).toEqual(['o1', 'o2'])
    expect(prisma.shipmentLot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ manifestId: 'm1' }),
      }),
    )
  })

  it('bloque un lot d’un autre transporteur', async () => {
    const { svc } = makeManifestSvc({
      manifest: {
        id: 'm1',
        carrierAccountId: 'c-intigo',
        warehouseId: 'w1',
      },
      lot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        carrierAccountId: 'c-shipper',
        carrierName: 'Shipper',
        orderIds: ['o1'],
      },
    })
    await expect(
      svc.addLot({ tenantId: 't1', manifestId: 'm1', lotId: 'lot1' }),
    ).rejects.toThrow(/Shipper|Transporteur/)
  })

  it('commande déjà via lot → « Déjà inclus via LOT-… »', async () => {
    const { svc } = makeManifestSvc({
      existingItem: true,
      order: {
        id: 'o1',
        lotId: 'lot1',
        lot: { id: 'lot1', ref: 'LOT-261028-03', manifestId: 'm1' },
      },
    })
    await expect(
      svc.addOrder({ tenantId: 't1', manifestId: 'm1', orderId: 'o1' }),
    ).rejects.toThrow('Déjà inclus via LOT-261028-03')
  })

  it('commande déjà en vrac → « Déjà sur ce manifeste »', async () => {
    const { svc } = makeManifestSvc({
      existingItem: true,
      order: { id: 'o1', lotId: null, lot: null },
    })
    await expect(
      svc.addOrder({ tenantId: 't1', manifestId: 'm1', orderId: 'o1' }),
    ).rejects.toThrow('Déjà sur ce manifeste')
  })

  it('lots + colis en vrac autorisés (transporteur identique)', async () => {
    const { svc, prisma } = makeManifestSvc({
      order: { id: 'o-loose', lotId: null },
    })
    await svc.addOrder({ tenantId: 't1', manifestId: 'm1', orderId: 'o-loose' })
    expect(prisma.shippingManifestItem.create).toHaveBeenCalled()
  })

  it('validatePickup → SHIPPED + lots HANDED_OVER', async () => {
    const { svc, prisma, transitions } = makeManifestSvc({})
    // get() is used by validatePickup
    ;(svc as unknown as { get: (t: string, id: string) => Promise<unknown> }).get = jest.fn(
      async () => ({
        id: 'm1',
        code: 'M-1',
        locked: false,
        status: ShippingManifestStatus.OPEN,
        items: [
          { orderId: 'o1', order: { status: OrderStatus.READY_TO_SHIP } },
          { orderId: 'o2', order: { status: OrderStatus.READY_TO_SHIP } },
        ],
      }),
    )

    prisma.shippingManifest.update.mockResolvedValue({
      id: 'm1',
      locked: true,
      status: ShippingManifestStatus.CLOSED,
    } as never)

    const res = await svc.validatePickup('t1', 'm1', 'u1')
    expect(res.validated).toBe(true)
    expect(transitions.transition).toHaveBeenCalledTimes(2)
    expect(transitions.transition).toHaveBeenCalledWith(
      'o1',
      OrderStatus.SHIPPED,
      expect.objectContaining({ tenantId: 't1' }),
    )
    expect(prisma.shipmentLot.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'HANDED_OVER' }),
      }),
    )
  })

  it('bloque validatePickup si lot non vérifié (réglage on)', async () => {
    const { svc, prisma, settings } = makeManifestSvc({})
    settings.getSettings.mockResolvedValue({ lotsVerifyRequiredOnPickup: true })
    ;(svc as unknown as { get: (t: string, id: string) => Promise<unknown> }).get = jest.fn(
      async () => ({
        id: 'm1',
        code: 'M-1',
        locked: false,
        status: ShippingManifestStatus.OPEN,
        items: [{ orderId: 'o1', order: { status: OrderStatus.READY_TO_SHIP } }],
      }),
    )
    prisma.shipmentLot.findMany.mockResolvedValue([
      { id: 'lot1', ref: 'LOT-261028-01', contentsVerifiedAt: null },
    ] as never)

    await expect(svc.validatePickup('t1', 'm1', 'u1')).rejects.toThrow(
      /Vérification du contenu obligatoire/,
    )
  })

  it('validatePickup passe si lots vérifiés (réglage on)', async () => {
    const { svc, prisma, settings, transitions } = makeManifestSvc({})
    settings.getSettings.mockResolvedValue({ lotsVerifyRequiredOnPickup: true })
    ;(svc as unknown as { get: (t: string, id: string) => Promise<unknown> }).get = jest.fn(
      async () => ({
        id: 'm1',
        code: 'M-1',
        locked: false,
        status: ShippingManifestStatus.OPEN,
        items: [{ orderId: 'o1', order: { status: OrderStatus.READY_TO_SHIP } }],
      }),
    )
    prisma.shipmentLot.findMany.mockResolvedValue([
      { id: 'lot1', ref: 'LOT-261028-01', contentsVerifiedAt: new Date() },
    ] as never)
    prisma.shippingManifest.update.mockResolvedValue({
      id: 'm1',
      locked: true,
      status: ShippingManifestStatus.CLOSED,
    } as never)

    const res = await svc.validatePickup('t1', 'm1', 'u1')
    expect(res.validated).toBe(true)
    expect(transitions.transition).toHaveBeenCalled()
  })
})

describe('Lot verifyContents — détachement manquants', () => {
  it('détache les manquants, alerte, reste READY_TO_SHIP', async () => {
    const prisma = {
      shipmentLot: {
        findFirst: jest.fn(async () => ({
          id: 'lot1',
          ref: 'LOT-261028-01',
          manifestId: 'm1',
          orders: [
            { id: 'o1', externalNumber: '#1', customerName: 'A' },
            { id: 'o2', externalNumber: '#2', customerName: 'B' },
          ],
        })),
        update: jest.fn(async () => ({})),
      },
      order: {
        findMany: jest.fn(async () => []),
        updateMany: jest.fn(async () => ({ count: 1 })),
        aggregate: jest.fn(),
      },
      shippingManifestItem: {
        deleteMany: jest.fn(async () => ({ count: 1 })),
      },
      auditLog: { create: jest.fn(async () => ({})) },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: { updateMany: jest.fn(async () => ({ count: 1 })) },
          shippingManifestItem: { deleteMany: jest.fn(async () => ({ count: 1 })) },
        }),
      ),
      user: { findUnique: jest.fn() },
      carrierAccount: { findFirst: jest.fn() },
      warehouse: { findFirst: jest.fn() },
    }
    const lots = new ShipmentLotsService(
      prisma as never,
      {
        getSettings: jest.fn(async () => ({
          lotsEnabled: true,
          lotsDefaultCapacity: 30,
          lotsGroupByGovernorate: false,
          lotsAutoPrintOnClose: true,
          lotsVerifyRequiredOnPickup: false,
        })),
      } as never,
      {} as never,
      {} as never,
      { toSvg: jest.fn(async () => '<svg></svg>') } as never,
    )

    const res = await lots.verifyContents('t1', 'lot1', ['o1'], {
      detachMissing: true,
      actorUserId: 'u1',
      manifestId: 'm1',
    })
    expect(res.complete).toBe(false)
    expect(res.missing.map((m) => m.id)).toEqual(['o2'])
    expect(res.detached.map((d) => d.id)).toEqual(['o2'])
    expect(res.alert).toMatch(/LOT-261028-01/)
    expect(prisma.$transaction).toHaveBeenCalled()
    expect(prisma.shipmentLot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ contentsVerifiedAt: expect.any(Date) }),
      }),
    )
  })
})
