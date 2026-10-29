import { BadRequestException } from '@nestjs/common'
import { MembershipRole, OrderStatus, ShipmentLotStatus } from '@prisma/client'

import { ShipmentLotsService } from './shipment-lots.service'

describe('ShipmentLotsService', () => {
  function makeSvc(opts?: {
    lotsEnabled?: boolean
    capacityLimited?: boolean
    capacity?: number | null
    groupByGov?: boolean
    openLot?: {
      id: string
      ref: string
      carrierAccountId: string | null
      warehouseId: string | null
      capacity: number | null
      orderCount: number
      governorate?: string | null
    } | null
    order?: {
      id: string
      status: OrderStatus
      cancelled?: boolean
      carrierAccountId: string | null
      warehouseId: string | null
      shippingGov?: string | null
      lotId?: string | null
      carrier?: string | null
      carrierName?: string | null
    } | null
  }) {
    const settings = {
      getSettings: jest.fn(async () => ({
        lotsEnabled: opts?.lotsEnabled ?? true,
        lotsCapacityLimited: opts?.capacityLimited !== false,
        lotsDefaultCapacity:
          opts?.capacity == null ? 30 : opts.capacity,
        lotsGroupByGovernorate: opts?.groupByGov ?? false,
        lotsAutoPrintOnClose: true,
        lotsVerifyRequiredOnPickup: false,
        lotsAllowManualAttachForAgents: false,
      })),
    }
    const transition = jest.fn(async () => ({ appliedStatus: OrderStatus.READY_TO_SHIP }))
    const scanTokens = {
      issueForLot: jest.fn(async () => ({
        token: 'l_x',
        url: 'https://app.afterlead.io/s/l_x',
        lotId: 'lot1',
        tokenPrefix: 'l_x',
      })),
      ensureLotForPrint: jest.fn(async () => ({
        token: 'l_x',
        url: 'https://app.afterlead.io/s/l_x',
        lotId: 'lot1',
        tokenPrefix: 'l_x',
      })),
      revokeAllForLot: jest.fn(async () => 1),
    }

    const openLot = opts?.openLot
    const order = opts?.order

    const prisma = {
      auditLog: {
        create: jest.fn(async () => ({})),
        findMany: jest.fn(async () => [] as never[]),
      },
      shipmentLot: {
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          if (where.status === ShipmentLotStatus.OPEN && openLot) {
            return {
              ...openLot,
              status: ShipmentLotStatus.OPEN,
              boxCount: 1,
              governorate: openLot.governorate ?? null,
              createdById: 'u1',
              closedAt: null,
              handedOverAt: null,
              cancelledAt: null,
              doneAt: null,
              manifestId: null,
              note: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              carrierAccount: openLot.carrierAccountId
                ? { id: openLot.carrierAccountId, name: 'Intigo', carrierKey: 'intigo' }
                : null,
              warehouse: openLot.warehouseId
                ? { id: openLot.warehouseId, name: 'Entrepôt principal' }
                : null,
              _count: { orders: openLot.orderCount },
            }
          }
          if (where.OR || where.id) {
            return openLot
              ? {
                  id: openLot.id,
                  ref: openLot.ref,
                  status: ShipmentLotStatus.OPEN,
                  carrierAccountId: openLot.carrierAccountId,
                  warehouseId: openLot.warehouseId,
                  capacity: openLot.capacity,
                  boxCount: 1,
                  governorate: openLot.governorate ?? null,
                  createdById: 'u1',
                  closedAt: null,
                  handedOverAt: null,
                  cancelledAt: null,
                  doneAt: null,
                  manifestId: null,
                  note: null,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                  carrierAccount: null,
                  warehouse: null,
                  _count: { orders: openLot.orderCount },
                  orders: [],
                }
              : null
          }
          return null
        }),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'lot-new',
          ...data,
          status: ShipmentLotStatus.OPEN,
          boxCount: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
          carrierAccount: null,
          warehouse: null,
          _count: { orders: 0 },
        })),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: openLot?.id ?? 'lot1',
          ref: openLot?.ref ?? 'LOT-261028-01',
          status: data.status ?? ShipmentLotStatus.CLOSED,
          carrierAccountId: openLot?.carrierAccountId ?? null,
          warehouseId: openLot?.warehouseId ?? null,
          capacity: openLot?.capacity ?? 30,
          boxCount: 1,
          governorate: null,
          createdById: 'u1',
          closedAt: new Date(),
          handedOverAt: null,
          cancelledAt: data.status === ShipmentLotStatus.CANCELLED ? new Date() : null,
          doneAt: null,
          manifestId: null,
          note: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          carrierAccount: null,
          warehouse: null,
          _count: { orders: openLot?.orderCount ?? 1 },
        })),
        updateMany: jest.fn(),
        findMany: jest.fn(async () => []),
      },
      order: {
        count: jest.fn(async () => 0),
        findFirst: jest.fn(async () =>
          order
            ? {
                ...order,
                cancelled: order.cancelled ?? false,
                shippingGov: order.shippingGov ?? null,
                lotId: order.lotId ?? null,
                carrier: order.carrier ?? null,
                carrierAccount: order.carrierName
                  ? { name: order.carrierName }
                  : null,
              }
            : null,
        ),
        findMany: jest.fn(async () =>
          order
            ? [
                {
                  ...order,
                  cancelled: order.cancelled ?? false,
                  shippingGov: order.shippingGov ?? null,
                  lotId: order.lotId ?? null,
                  carrier: order.carrier ?? null,
                  carrierAccount: order.carrierName
                    ? { name: order.carrierName }
                    : null,
                  externalNumber: '#1001',
                  customerName: 'Client',
                  total: 10,
                  currency: 'TND',
                  lotBoxIndex: null,
                },
              ]
            : [],
        ),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 1 })),
        aggregate: jest.fn(async () => ({ _sum: { total: 0 } })),
      },
      shippingManifestItem: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      user: { findUnique: jest.fn() },
      carrierAccount: { findFirst: jest.fn(async () => ({ id: 'c1' })) },
      warehouse: { findFirst: jest.fn(async () => ({ id: 'w1' })) },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: { updateMany: jest.fn(async () => ({ count: 1 })) },
          shipmentLot: {
            update: jest.fn(async () => ({})),
          },
        }),
      ),
    }

    const labels = {
      toSvg: jest.fn(async () => '<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    }
    const svc = new ShipmentLotsService(
      prisma as never,
      settings as never,
      scanTokens as never,
      { transition } as never,
      labels as never,
    )
    return { svc, prisma, transition, scanTokens, settings, labels }
  }

  it('bloque un colis d’un autre transporteur', async () => {
    const { svc } = makeSvc({
      openLot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        carrierAccountId: 'carrier-intigo',
        warehouseId: 'wh1',
        capacity: 30,
        orderCount: 2,
      },
      order: {
        id: 'o1',
        status: OrderStatus.PACKING,
        carrierAccountId: 'carrier-shipper',
        warehouseId: 'wh1',
        carrierName: 'Shipper',
      },
    })
    await expect(
      svc.ensureOpenForOrder('t1', 'u1', 'o1', 'lot1'),
    ).rejects.toThrow(/Shipper/)
  })

  it('signale la capacité atteinte (limite ON)', async () => {
    const { svc } = makeSvc({
      capacityLimited: true,
      capacity: 30,
      openLot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        carrierAccountId: 'c1',
        warehouseId: 'w1',
        capacity: 30,
        orderCount: 30,
      },
      order: {
        id: 'o1',
        status: OrderStatus.PACKING,
        carrierAccountId: 'c1',
        warehouseId: 'w1',
      },
    })
    try {
      await svc.ensureOpenForOrder('t1', 'u1', 'o1', 'lot1')
      fail('expected capacity error')
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException)
      const res = (err as BadRequestException).getResponse() as { code?: string }
      expect(res.code).toBe('LOT_CAPACITY')
    }
  })

  it('n’bloque pas quand capacité null (limite OFF / lot illimité)', async () => {
    const { svc } = makeSvc({
      capacityLimited: false,
      openLot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        carrierAccountId: 'c1',
        warehouseId: 'w1',
        capacity: null,
        orderCount: 200,
      },
      order: {
        id: 'o1',
        status: OrderStatus.PACKING,
        carrierAccountId: 'c1',
        warehouseId: 'w1',
      },
    })
    const lot = await svc.ensureOpenForOrder('t1', 'u1', 'o1', 'lot1')
    expect(lot.id).toBe('lot1')
    expect(lot.capacity).toBeNull()
    expect(lot.orderCount).toBe(200)
  })

  it('crée un lot illimité quand le réglage limite est OFF', async () => {
    const { svc, prisma } = makeSvc({
      capacityLimited: false,
      order: {
        id: 'o1',
        status: OrderStatus.PACKING,
        carrierAccountId: 'c1',
        warehouseId: 'w1',
      },
    })
    prisma.shipmentLot.findFirst
      .mockResolvedValueOnce(null as never) // nextRef last
      .mockResolvedValueOnce(null as never) // ensureOpenForOrder open lookup
    const lot = await svc.ensureOpenForOrder('t1', 'u1', 'o1')
    expect(prisma.shipmentLot.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ capacity: null }),
      }),
    )
    expect(lot.capacity).toBeNull()
  })

  it('accepte un override de capacité à la création', async () => {
    const { svc, prisma } = makeSvc({ capacityLimited: true, capacity: 30 })
    prisma.shipmentLot.findFirst.mockResolvedValueOnce(null as never)
    await svc.create('t1', 'u1', { capacity: 12, carrierAccountId: 'c1', warehouseId: 'w1' })
    expect(prisma.shipmentLot.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ capacity: 12 }),
      }),
    )
  })

  it('ferme un lot et prépare l’impression', async () => {
    const { svc, scanTokens } = makeSvc({
      openLot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        carrierAccountId: 'c1',
        warehouseId: 'w1',
        capacity: 30,
        orderCount: 3,
      },
    })
    const result = await svc.close('t1', 'u1', 'lot1')
    expect(result.lot.status).toBe(ShipmentLotStatus.CLOSED)
    expect(result.autoPrint).toBe(true)
    expect(scanTokens.ensureLotForPrint).toHaveBeenCalled()
  })

  it('annuler un lot libère les commandes', async () => {
    const { svc, prisma, scanTokens } = makeSvc({
      openLot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        carrierAccountId: 'c1',
        warehouseId: 'w1',
        capacity: 30,
        orderCount: 2,
      },
    })
    // get() after cancel
    prisma.shipmentLot.findFirst.mockResolvedValueOnce({
      id: 'lot1',
      ref: 'LOT-261028-01',
      status: ShipmentLotStatus.OPEN,
      carrierAccountId: 'c1',
      warehouseId: 'w1',
      capacity: 30,
      boxCount: 1,
      governorate: null,
      createdById: 'u1',
      closedAt: null,
      handedOverAt: null,
      cancelledAt: null,
      doneAt: null,
      manifestId: null,
      note: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      carrierAccount: null,
      warehouse: null,
      orders: [],
      _count: { orders: 2 },
    } as never)
    prisma.shipmentLot.findFirst.mockResolvedValueOnce({
      id: 'lot1',
      ref: 'LOT-261028-01',
      status: ShipmentLotStatus.CANCELLED,
      carrierAccountId: 'c1',
      warehouseId: 'w1',
      capacity: 30,
      boxCount: 1,
      governorate: null,
      createdById: 'u1',
      closedAt: null,
      handedOverAt: null,
      cancelledAt: new Date(),
      doneAt: null,
      manifestId: null,
      note: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      carrierAccount: null,
      warehouse: null,
      orders: [],
      _count: { orders: 0 },
    } as never)
    await svc.cancel('t1', 'u1', 'lot1')
    expect(prisma.$transaction).toHaveBeenCalled()
    expect(scanTokens.revokeAllForLot).toHaveBeenCalledWith('t1', 'lot1')
  })

  it('verifyContents détecte les manquants et les extras', async () => {
    const { svc, prisma } = makeSvc()
    prisma.shipmentLot.findFirst.mockResolvedValueOnce({
      id: 'lot1',
      ref: 'LOT-261028-01',
      orders: [
        { id: 'o1', externalNumber: '#1', customerName: 'A' },
        { id: 'o2', externalNumber: '#2', customerName: 'B' },
      ],
    } as never)
    prisma.order.findMany.mockResolvedValueOnce([
      { id: 'o3', externalNumber: '#3', customerName: 'C' },
    ] as never)
    const result = await svc.verifyContents('t1', 'lot1', ['o1', 'o3'])
    expect(result.complete).toBe(false)
    expect(result.missing.map((m) => m.id)).toEqual(['o2'])
    expect(result.extra.map((e) => e.id)).toEqual(['o3'])
  })

  it('flagOrderForRemoval marque la commande et notifie le packer', async () => {
    const { svc, prisma } = makeSvc()
    const notifications = {
      notifyUser: jest.fn(async () => ({ created: 1 })),
    }
    ;(svc as unknown as { notifications: typeof notifications }).notifications =
      notifications
    prisma.order.findFirst.mockResolvedValueOnce({
      id: 'o1',
      lotId: 'lot1',
      externalNumber: '#1048',
      lotRemovalRequiredAt: null,
      lot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        status: ShipmentLotStatus.CLOSED,
        createdById: 'packer1',
      },
    } as never)
    prisma.order.update = jest.fn(async () => ({}))
    const lotId = await svc.flagOrderForRemoval('t1', 'o1', 'CANCELLED')
    expect(lotId).toBe('lot1')
    expect(prisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ lotRemovalReason: 'CANCELLED' }),
      }),
    )
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      'packer1',
      'app',
      expect.objectContaining({
        title: expect.stringContaining('#1048'),
      }),
    )
  })

  it('resolveCartonRemoval sur lot CLOSED exige scan ou motif', async () => {
    const { svc, prisma } = makeSvc()
    const closedLot = {
      id: 'lot1',
      ref: 'LOT-261028-01',
      status: ShipmentLotStatus.CLOSED,
      manifestId: null,
    }
    const closedLotView = {
      id: 'lot1',
      ref: 'LOT-261028-01',
      status: ShipmentLotStatus.CLOSED,
      carrierAccountId: null,
      warehouseId: null,
      capacity: 30,
      boxCount: 1,
      governorate: null,
      createdById: null,
      closedAt: new Date(),
      handedOverAt: null,
      cancelledAt: null,
      doneAt: null,
      contentsVerifiedAt: null,
      labelNeedsReprintAt: new Date(),
      manifestId: null,
      note: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      carrierAccount: null,
      warehouse: null,
      orders: [],
      _count: { orders: 0 },
    }
    prisma.shipmentLot.findFirst
      .mockResolvedValueOnce(closedLot as never)
      .mockResolvedValueOnce(closedLot as never)
      .mockResolvedValueOnce(closedLotView as never)
    const flaggedOrder = {
      id: 'o1',
      externalNumber: '#1048',
      lotRemovalRequiredAt: new Date(),
      status: OrderStatus.CANCELLED,
    }
    prisma.order.findFirst
      .mockResolvedValueOnce(flaggedOrder as never)
      .mockResolvedValueOnce(flaggedOrder as never)
    prisma.order.update = jest.fn(async () => ({}))
    prisma.auditLog.findMany = jest.fn(async () => [])

    await expect(
      svc.resolveCartonRemoval('t1', 'u1', 'lot1', 'o1', {}),
    ).rejects.toThrow(/Scannez le colis/)

    await svc.resolveCartonRemoval('t1', 'u1', 'lot1', 'o1', {
      scannedOrderId: 'o1',
    })
    expect(prisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ lotId: null, lotRemovalRequiredAt: null }),
      }),
    )
    expect(prisma.shipmentLot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ labelNeedsReprintAt: expect.any(Date) }),
      }),
    )
  })

  it('assertNoFlaggedOrders bloque si colis à retirer', async () => {
    const { svc, prisma } = makeSvc()
    prisma.order.findMany.mockResolvedValueOnce([
      { id: 'o1', externalNumber: '#1048' },
    ] as never)
    await expect(svc.assertNoFlaggedOrders('t1', 'lot1')).rejects.toThrow(
      /Retirez d’abord du carton/,
    )
  })

  it('attachOrders manuel journalise sans scan et transitionne via shipping', async () => {
    const { svc, prisma, transition } = makeSvc({
      openLot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        carrierAccountId: 'c1',
        warehouseId: 'w1',
        capacity: 30,
        orderCount: 0,
      },
      order: {
        id: 'o1',
        status: OrderStatus.PACKING,
        carrierAccountId: 'c1',
        warehouseId: 'w1',
      },
    })
    prisma.shipmentLot.findFirst
      .mockResolvedValueOnce({
        id: 'lot1',
        ref: 'LOT-261028-01',
        status: ShipmentLotStatus.OPEN,
        carrierAccountId: 'c1',
        warehouseId: 'w1',
        capacity: 30,
        governorate: null,
        _count: { orders: 0 },
        carrierAccount: { name: 'Intigo' },
      } as never)
      .mockResolvedValueOnce({
        id: 'lot1',
        ref: 'LOT-261028-01',
        status: ShipmentLotStatus.OPEN,
        carrierAccountId: 'c1',
        warehouseId: 'w1',
        capacity: 30,
        boxCount: 1,
        governorate: null,
        createdById: 'u1',
        closedAt: null,
        handedOverAt: null,
        cancelledAt: null,
        doneAt: null,
        contentsVerifiedAt: null,
        labelNeedsReprintAt: null,
        manifestId: null,
        note: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        carrierAccount: { id: 'c1', name: 'Intigo', carrierKey: 'intigo' },
        warehouse: { id: 'w1', name: 'WH' },
        orders: [],
        _count: { orders: 1 },
      } as never)

    await svc.attachOrders('t1', 'u1', 'lot1', ['o1'], {
      markReady: true,
      manual: true,
      actorRole: MembershipRole.OWNER,
    })

    expect(transition).toHaveBeenCalledWith(
      'o1',
      OrderStatus.READY_TO_SHIP,
      expect.objectContaining({
        source: 'shipping',
        reason: expect.stringContaining('sans scan'),
      }),
    )
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'lot.attach',
          metadata: expect.objectContaining({ sansScan: true, manual: true }),
        }),
      }),
    )
  })

  it('attachOrders manuel refuse un agent si réglage OFF', async () => {
    const { svc } = makeSvc({
      openLot: {
        id: 'lot1',
        ref: 'LOT-261028-01',
        carrierAccountId: 'c1',
        warehouseId: 'w1',
        capacity: 30,
        orderCount: 0,
      },
      order: {
        id: 'o1',
        status: OrderStatus.PACKING,
        carrierAccountId: 'c1',
        warehouseId: 'w1',
      },
    })
    await expect(
      svc.attachOrders('t1', 'u1', 'lot1', ['o1'], {
        markReady: true,
        manual: true,
        actorRole: MembershipRole.AGENT,
      }),
    ).rejects.toThrow(/administrateurs/)
  })
})
