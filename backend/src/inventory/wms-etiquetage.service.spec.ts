import { BadRequestException } from '@nestjs/common'
import { OrderStatus, WmsPrepackAllocationStatus } from '@prisma/client'

import { WmsEtiquetageService } from './wms-etiquetage.service'

describe('WmsEtiquetageService', () => {
  const inventorySettings = {
    getSettings: jest.fn(),
  }
  const prepack = {
    consumeAllReservedForOrder: jest.fn(),
    moveUnitsForClaimedAllocations: jest.fn().mockResolvedValue(undefined),
    notify: jest.fn(),
  }
  const prisma: {
    wmsPrepackAllocation: { findMany: jest.Mock; groupBy: jest.Mock; count: jest.Mock }
    order: { findFirst: jest.Mock; update: jest.Mock }
    orderStatusHistory: { updateMany: jest.Mock; create: jest.Mock }
    orderEvent: { create: jest.Mock }
    orderStage: { findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock; createMany: jest.Mock }
    $queryRaw: jest.Mock
    $transaction: jest.Mock
  } = {
    wmsPrepackAllocation: {
      findMany: jest.fn(),
      groupBy: jest.fn(),
      count: jest.fn(),
    },
    order: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    orderStatusHistory: {
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    orderEvent: {
      create: jest.fn(),
    },
    orderStage: {
      findFirst: jest.fn().mockResolvedValue({ id: 'stage-ready' }),
      findMany: jest.fn().mockResolvedValue([{ globalStatus: OrderStatus.READY_TO_SHIP }]),
      count: jest.fn().mockResolvedValue(1),
      createMany: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  }
  prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => Promise<unknown>) =>
    fn(prisma),
  )

  const transitions = { transition: jest.fn().mockResolvedValue({ appliedStatus: OrderStatus.READY_TO_SHIP }) }
  const service = new WmsEtiquetageService(
    prisma as never,
    inventorySettings as never,
    prepack as never,
    { shipOrder: jest.fn() } as never,
    undefined,
    undefined,
    undefined,
    transitions as never,
  )

  beforeEach(() => {
    jest.clearAllMocks()
    inventorySettings.getSettings.mockResolvedValue({ reservationMode: 'PARCEL_ONLY' })
    prepack.moveUnitsForClaimedAllocations.mockResolvedValue(undefined)
    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(prisma),
    )
    prisma.orderStage.findFirst.mockResolvedValue({ id: 'stage-ready' })
  })

  it('rejects queue when not PARCEL_ONLY', async () => {
    inventorySettings.getSettings.mockResolvedValue({ reservationMode: 'SHELF' })
    await expect(service.queue('t1', null)).rejects.toBeInstanceOf(BadRequestException)
  })

  it('scan claims bags + flips status in one commit query (≤2 critical queries)', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          id: 'o1',
          status: OrderStatus.CONFIRMED,
          warehouseId: 'w1',
          externalNumber: '#M1',
          trackingNumber: 'AL1',
          stageId: 'stage-confirmed',
          hasReserved: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          bagsUsed: 2,
          claimed: [
            { id: 'a1', warehouseId: 'w1', templateId: 'tpl1' },
            { id: 'a2', warehouseId: 'w1', templateId: 'tpl1' },
          ],
          statusFlipped: true,
        },
      ])

    const out = await service.scan('t1', {
      labelBarcode: 'AL1',
      warehouseId: 'w1',
      actorUserId: 'u1',
    })

    expect(out).toMatchObject({
      ok: true,
      orderId: 'o1',
      bagsUsed: 2,
      remainingReserved: 0,
      criticalQueries: 2,
    })
    expect(typeof out.serverMs).toBe('number')
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2)
    expect(prepack.consumeAllReservedForOrder).not.toHaveBeenCalled()
    expect(transitions.transition).toHaveBeenCalledWith(
      'o1',
      OrderStatus.READY_TO_SHIP,
      expect.objectContaining({ tenantId: 't1', source: 'scan', skipStockEffects: true }),
    )

    await new Promise<void>((resolve) => setImmediate(resolve))
    expect(prepack.moveUnitsForClaimedAllocations).toHaveBeenCalledWith(
      't1',
      'o1',
      ['a1', 'a2'],
      'u1',
    )
  })

  it('scan rejects already-ready without a commit query', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([
      {
        id: 'o1',
        status: OrderStatus.READY_TO_SHIP,
        warehouseId: 'w1',
        externalNumber: '#M1',
        trackingNumber: 'AL1',
        stageId: null,
        hasReserved: false,
      },
    ])

    await expect(
      service.scan('t1', { labelBarcode: 'AL1', warehouseId: 'w1', actorUserId: 'u1' }),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1)
  })

  it('batchPrintOrderIds requires reserved allocations', async () => {
    prisma.wmsPrepackAllocation.groupBy.mockResolvedValue([
      { orderId: 'o1', _count: { _all: 1 } },
    ])
    await expect(service.batchPrintOrderIds('t1', ['o1', 'o2'])).rejects.toBeInstanceOf(
      BadRequestException,
    )
  })

  it('queue groups reserved allocations by order', async () => {
    prisma.wmsPrepackAllocation.findMany.mockResolvedValue([
      {
        templateId: 'tpl1',
        template: { id: 'tpl1', code: 'PK-1', name: 'Bag', lines: [{ qty: 1 }] },
        order: {
          id: 'o1',
          externalNumber: 'E1',
          trackingNumber: null,
          status: OrderStatus.CONFIRMED,
          warehouseId: 'w1',
          carrierAccountId: 'c1',
          customerName: 'Ali',
          carrierAccount: { id: 'c1', name: 'Intigo', carrierKey: 'intigo' },
        },
      },
      {
        templateId: 'tpl1',
        template: { id: 'tpl1', code: 'PK-1', name: 'Bag', lines: [{ qty: 1 }] },
        order: {
          id: 'o1',
          externalNumber: 'E1',
          trackingNumber: null,
          status: OrderStatus.CONFIRMED,
          warehouseId: 'w1',
          carrierAccountId: 'c1',
          customerName: 'Ali',
          carrierAccount: { id: 'c1', name: 'Intigo', carrierKey: 'intigo' },
        },
      },
    ])
    const out = await service.queue('t1', ['w1'])
    expect(out.total).toBe(1)
    expect(out.items[0]!.bags).toEqual([
      { templateId: 'tpl1', code: 'PK-1', name: 'Bag', qty: 2, packQty: 1 },
    ])
    expect(out.items[0]!.bagsTotal).toBe(2)
    expect(out.items[0]!.labels).toBe(1)
    expect(out.carriers[0]).toMatchObject({ id: 'c1', count: 1 })
    void WmsPrepackAllocationStatus.RESERVED
  })

  it('queue lists each packed bag type for multi-product orders (one label)', async () => {
    const order = {
      id: 'o2',
      externalNumber: 'E2',
      trackingNumber: null,
      status: OrderStatus.CONFIRMED,
      warehouseId: 'w1',
      carrierAccountId: 'c1',
      customerName: 'Sara',
      carrierAccount: { id: 'c1', name: 'Intigo', carrierKey: 'intigo' },
    }
    prisma.wmsPrepackAllocation.findMany.mockResolvedValue([
      { templateId: 'tplA', template: { id: 'tplA', code: 'PK-A', name: 'Crème', lines: [{ qty: 1 }] }, order },
      { templateId: 'tplB', template: { id: 'tplB', code: 'PK-B', name: 'Sérum', lines: [{ qty: 1 }] }, order },
      { templateId: 'tplA', template: { id: 'tplA', code: 'PK-A', name: 'Crème', lines: [{ qty: 1 }] }, order },
    ])
    const out = await service.queue('t1', ['w1'])
    expect(out.items[0]!.bags).toEqual([
      { templateId: 'tplA', code: 'PK-A', name: 'Crème', qty: 2, packQty: 1 },
      { templateId: 'tplB', code: 'PK-B', name: 'Sérum', qty: 1, packQty: 1 },
    ])
    expect(out.items[0]!.bagsTotal).toBe(3)
    expect(out.items[0]!.labels).toBe(1)
  })
})
