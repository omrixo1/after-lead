import { BadRequestException } from '@nestjs/common'
import { OrderStatus, StockSourceMode } from '@prisma/client'

import { NO_SHIPMENT_LABEL_MESSAGE } from './label-errors'
import { ShipmentService } from './shipment.service'

describe('orphan fulfillment repair + print sans bordereau', () => {
  function makeSvc(opts: {
    orders?: Array<Record<string, unknown>>
    hasReservation?: boolean
    reserveOk?: boolean
  }) {
    const orders = opts.orders ?? []
    const transition = jest.fn(async (_id: string, to: OrderStatus) => ({
      appliedStatus: to,
    }))
    const tryReserveOrder = jest.fn(async () =>
      opts.reserveOk === false
        ? { ok: false as const, shortages: [], message: 'stock' }
        : { ok: true as const, warehouseId: 'w1' },
    )
    const stock = {
      getSettings: jest.fn(async () => ({
        stockSourceMode: StockSourceMode.AFTER_LEAD,
      })),
      hasActiveReservation: jest.fn(async () => opts.hasReservation === true),
      tryReserveOrder,
    }
    const prisma = {
      order: {
        findMany: jest.fn(async (args: { where?: Record<string, unknown> }) => {
          let rows = [...orders]
          const where = args.where ?? {}
          if (where.id && typeof where.id === 'object' && where.id !== null && 'in' in where.id) {
            const ids = (where.id as { in: string[] }).in
            rows = rows.filter((o) => ids.includes(o.id as string))
          }
          if (where.shipmentSyncedAt && typeof where.shipmentSyncedAt === 'object') {
            rows = rows.filter((o) => o.shipmentSyncedAt != null)
          }
          if (where.status && typeof where.status === 'object' && where.status !== null && 'in' in where.status) {
            const statuses = (where.status as { in: OrderStatus[] }).in
            rows = rows.filter((o) => statuses.includes(o.status as OrderStatus))
          }
          return rows
        }),
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
          orders.find((o) => o.id === where.id) ?? null,
        ),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      tenant: { findUnique: jest.fn(async () => ({ name: 'Shop' })) },
    }
    const settingsSvc = {
      getSettings: jest.fn(async () => ({
        dailyCutoffTime: '16:00',
        labelDecimals: 3,
        packageOpenDefault: false,
      })),
      computePickupDate: () => new Date('2026-10-17T10:00:00Z'),
    }
    const company = {
      resolveSender: jest.fn(async () => ({
        name: 'Shop',
        phone: '98',
        address: 'Adr',
        city: 'Tunis',
        gov: 'Tunis',
        mf: '123',
        vatRate: 19,
        logo: null,
      })),
      assertSenderReady: jest.fn(),
      get: jest.fn(async () => ({ tradeName: 'Shop', vatRate: 19 })),
    }
    const scanTokens = {
      ensureForPrint: jest.fn(async (_t: string, orderId: string) => ({
        token: 'tok',
        url: `https://app.test/s/tok${orderId}`,
        orderId,
        tokenPrefix: 'tok',
      })),
    }
    const accounts = {
      resolveForOrder: jest.fn(async () => null),
      decryptCredentials: () => ({}),
    }
    const labels = {
      toSvg: jest.fn(async () => '<svg/>'),
    }
    const svc = new ShipmentService(prisma as never,
      accounts as never,
      settingsSvc as never,
      { get: () => null, require: () => ({}) } as never,
      labels as never,
      scanTokens as never,
      { transition } as never,
      company as never,
      stock as never,
        { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
      )
    return { svc, prisma, transition, stock, tryReserveOrder }
  }

  it('repair : stock OK → réserve + crée bordereau', async () => {
    const order = {
      id: 'o1034',
      tenantId: 't1',
      status: OrderStatus.PACKING,
      externalNumber: '#1034',
      shipmentSyncedAt: null,
      trackingNumber: null,
      lines: [{ title: 'P', quantity: 1, variantId: 'v1' }],
      deliveryNote: null,
      cancelled: false,
      warehouseId: null,
      warehouse: null,
      customerName: 'Ali',
      customerPhone: '98',
      shippingAddress: 'x',
      shippingCity: 'Tunis',
      shippingGov: 'Tunis',
      shippingNotes: null,
      total: 10,
      currency: 'TND',
      isCod: true,
      shippingFee: 0,
    }
    const { svc, tryReserveOrder, prisma } = makeSvc({
      orders: [order],
      hasReservation: false,
      reserveOk: true,
    })
    const report = await svc.repairOrphanFulfillmentOrders('t1')
    expect(report.fixed).toBe(1)
    expect(report.rows[0]?.action).toBe('fixed')
    expect(tryReserveOrder).toHaveBeenCalled()
    expect(prisma.order.update).toHaveBeenCalled()
  })

  it('repair : stock KO → AWAITING_STOCK', async () => {
    const order = {
      id: 'o1034',
      tenantId: 't1',
      status: OrderStatus.PACKING,
      externalNumber: '#1034',
      shipmentSyncedAt: null,
      trackingNumber: null,
      lines: [{ title: 'P', quantity: 1, variantId: 'v1' }],
      deliveryNote: null,
      cancelled: false,
    }
    const { svc, transition, tryReserveOrder } = makeSvc({
      orders: [order],
      hasReservation: false,
      reserveOk: false,
    })
    const report = await svc.repairOrphanFulfillmentOrders('t1')
    expect(report.awaitingStock).toBe(1)
    expect(tryReserveOrder).toHaveBeenCalled()
    expect(transition).toHaveBeenCalledWith(
      'o1034',
      OrderStatus.AWAITING_STOCK,
      expect.objectContaining({ source: 'shipping' }),
    )
  })

  it('createLabelsPrintJob : message FR si aucune commande synchronisée', async () => {
    const { svc } = makeSvc({
      orders: [
        {
          id: 'o1',
          shipmentSyncedAt: null,
          trackingNumber: null,
        },
      ],
    })
    await expect(svc.createLabelsPrintJob('t1', ['o1'])).rejects.toThrow(
      NO_SHIPMENT_LABEL_MESSAGE,
    )
    await expect(svc.createLabelsPrintJob('t1', ['o1'])).rejects.toBeInstanceOf(
      BadRequestException,
    )
  })
})
