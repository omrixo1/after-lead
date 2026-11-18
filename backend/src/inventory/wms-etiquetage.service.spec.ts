import { BadRequestException } from '@nestjs/common'
import { OrderStatus, WmsPrepackAllocationStatus } from '@prisma/client'

import { WmsEtiquetageService } from './wms-etiquetage.service'

describe('WmsEtiquetageService', () => {
  const inventorySettings = {
    getSettings: jest.fn(),
  }
  const prepack = {
    consumeAllReservedForOrder: jest.fn(),
  }
  const transitions = {
    transition: jest.fn(),
  }
  const prisma = {
    wmsPrepackAllocation: {
      findMany: jest.fn(),
      groupBy: jest.fn(),
      count: jest.fn(),
    },
    order: {
      findFirst: jest.fn(),
    },
  }

  const service = new WmsEtiquetageService(
    prisma as never,
    inventorySettings as never,
    prepack as never,
    transitions as never,
  )

  beforeEach(() => {
    jest.clearAllMocks()
    inventorySettings.getSettings.mockResolvedValue({ reservationMode: 'PARCEL_ONLY' })
  })

  it('rejects queue when not PARCEL_ONLY', async () => {
    inventorySettings.getSettings.mockResolvedValue({ reservationMode: 'SHELF' })
    await expect(service.queue('t1', null)).rejects.toBeInstanceOf(BadRequestException)
  })

  it('scan consumes reserved bags and marks READY_TO_SHIP', async () => {
    prisma.order.findFirst.mockResolvedValue({
      id: 'o1',
      status: OrderStatus.CONFIRMED,
      warehouseId: 'w1',
      externalNumber: '#M1',
      trackingNumber: 'AL1',
      prepackAllocations: [{ id: 'a1' }],
    })
    prepack.consumeAllReservedForOrder.mockResolvedValue({ used: 2, remainingReserved: 0 })
    transitions.transition.mockResolvedValue({})

    const out = await service.scan('t1', {
      labelBarcode: 'EXT-1',
      warehouseId: 'w1',
      actorUserId: 'u1',
    })

    expect(out).toMatchObject({ ok: true, orderId: 'o1', bagsUsed: 2, remainingReserved: 0 })
    expect(prepack.consumeAllReservedForOrder).toHaveBeenCalledWith('t1', 'o1', 'u1')
    expect(transitions.transition).toHaveBeenCalledWith(
      'o1',
      OrderStatus.READY_TO_SHIP,
      expect.objectContaining({
        tenantId: 't1',
        actorUserId: 'u1',
        skipStockEffects: true,
        stockSettings: expect.objectContaining({ reservationMode: 'PARCEL_ONLY' }),
      }),
    )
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
        template: { id: 'tpl1', code: 'PK-1', name: 'Bag' },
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
        template: { id: 'tpl1', code: 'PK-1', name: 'Bag' },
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
      { templateId: 'tpl1', code: 'PK-1', name: 'Bag', qty: 2 },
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
      { templateId: 'tplA', template: { id: 'tplA', code: 'PK-A', name: 'Crème' }, order },
      { templateId: 'tplB', template: { id: 'tplB', code: 'PK-B', name: 'Sérum' }, order },
      { templateId: 'tplA', template: { id: 'tplA', code: 'PK-A', name: 'Crème' }, order },
    ])
    const out = await service.queue('t1', ['w1'])
    expect(out.items[0]!.bags).toEqual([
      { templateId: 'tplA', code: 'PK-A', name: 'Crème', qty: 2 },
      { templateId: 'tplB', code: 'PK-B', name: 'Sérum', qty: 1 },
    ])
    expect(out.items[0]!.bagsTotal).toBe(3)
    expect(out.items[0]!.labels).toBe(1)
  })
})
