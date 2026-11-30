import { OrderStatus } from '@prisma/client'

import { ShipmentService } from './shipment.service'

describe('ShipmentService.scanVerify / scanBatch', () => {
  function makeSvc(opts: {
    order?: {
      id: string
      status: OrderStatus
      cancelled?: boolean
      externalNumber?: string
      customerName?: string
      tenantId?: string
      lines?: unknown[]
    } | null
    tokenLookup?:
      | { state: 'active'; tenantId: string; orderId: string; status: OrderStatus; cancelled: boolean }
      | { state: 'revoked'; tenantId: string; orderId: string }
      | { state: 'unknown' }
  }) {
    const order = opts.order
    const transition = jest.fn(async (_id: string, to: OrderStatus) => ({
      appliedStatus: to,
    }))
    const row = () =>
      order
        ? {
            id: order.id,
            status: order.status,
            cancelled: order.cancelled ?? false,
            externalNumber: order.externalNumber ?? '#1001',
            customerName: order.customerName ?? 'Client',
            customerPhone: '+21697786788',
            shippingGov: 'Tunis',
            total: 50,
            currency: 'TND',
            lines: order.lines ?? [{ title: 'Produit', quantity: 1 }],
            trackingNumber: 'TRK1',
            carrier: 'Interne',
            pickupDate: new Date(),
          }
        : null
    const prisma = {
      order: {
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: { id?: string; tenantId: string; OR?: unknown[] }
          }) => {
            if (!order) return null
            if (where.id && where.id !== order.id) return null
            if (where.tenantId && where.tenantId !== (order.tenantId ?? 't1') && !where.OR) {
              /* loadScanRow filtre tenant */
            }
            return row()
          },
        ),
        // The shared code reader looks a typed code up with findMany: same rows as findFirst.
        findMany: jest.fn(async () => (row() ? [row()] : [])),
      },
      orderStatusHistory: { findFirst: jest.fn() },
      user: { findUnique: jest.fn() },
    }
    const scanTokens = {
      lookupToken: jest.fn(async () => opts.tokenLookup ?? { state: 'unknown' as const }),
    }
    const svc = (new ShipmentService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      scanTokens as never,
      { transition } as never,
      { resolveSender: jest.fn(), assertSenderReady: jest.fn(), get: jest.fn(async () => ({ tradeName: "Shop", vatRate: 19 })) } as never,
      {} as never,
      { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
    ))
    return { svc, transition, prisma }
  }

  const packingOrder = {
    id: 'o1',
    status: OrderStatus.PACKING,
    externalNumber: '#1001',
    customerName: 'Ali',
  }

  it('verify PACKING → ok, no status change', async () => {
    const { svc, transition } = makeSvc({
      order: packingOrder,
      tokenLookup: {
        state: 'active',
        tenantId: 't1',
        orderId: 'o1',
        status: OrderStatus.PACKING,
        cancelled: false,
      },
    })
    const res = await svc.scanVerify('t1', 'abcdefghijklmnopqrstuvwxyz12', 'pack')
    expect(res.verification).toBe('ok')
    expect(res.orderId).toBe('o1')
    expect(res.customerName).toBe('Ali')
    expect(res.phone).toBe('97 786 788')
    expect(transition).not.toHaveBeenCalled()
  })

  it('verify READY_TO_SHIP → already_ready, no transition', async () => {
    const { svc, transition } = makeSvc({
      order: { ...packingOrder, status: OrderStatus.READY_TO_SHIP },
      tokenLookup: {
        state: 'active',
        tenantId: 't1',
        orderId: 'o1',
        status: OrderStatus.READY_TO_SHIP,
        cancelled: false,
      },
    })
    const res = await svc.scanVerify('t1', 'abcdefghijklmnopqrstuvwxyz12', 'pack')
    expect(res.verification).toBe('already_ready')
    expect(transition).not.toHaveBeenCalled()
  })

  it('verify revoked → Envoi annulé', async () => {
    const { svc, transition } = makeSvc({
      order: packingOrder,
      tokenLookup: { state: 'revoked', tenantId: 't1', orderId: 'o1' },
    })
    const res = await svc.scanVerify('t1', 'abcdefghijklmnopqrstuvwxyz12', 'pack')
    expect(res.verification).toBe('revoked')
    expect(res.message).toBe('Envoi annulé')
    expect(transition).not.toHaveBeenCalled()
  })

  it('verify productsSummary sans Default Title + téléphone local', async () => {
    const { svc } = makeSvc({
      order: {
        ...packingOrder,
        lines: [
          {
            title: 'Spray capillaire — Default Title',
            catalogTitle: 'Spray capillaire — Default Title',
            variantTitle: 'Default Title',
            quantity: 2,
          },
        ],
      },
      tokenLookup: {
        state: 'active',
        tenantId: 't1',
        orderId: 'o1',
        status: OrderStatus.PACKING,
        cancelled: false,
      },
    })
    // override phone in mock row via findFirst — makeSvc hardcodes 98 000 000
    const res = await svc.scanVerify('t1', 'abcdefghijklmnopqrstuvwxyz12', 'pack')
    expect(res.verification).toBe('ok')
    expect(res.productsSummary).not.toMatch(/Default Title/i)
    expect(res.productsSummary).toMatch(/Spray capillaire/)
    expect(res.phone).toBe('97 786 788')
  })

  it('verify cancelled → cancelled', async () => {
    const { svc, transition } = makeSvc({
      order: { ...packingOrder, status: OrderStatus.CANCELLED, cancelled: true },
      tokenLookup: {
        state: 'active',
        tenantId: 't1',
        orderId: 'o1',
        status: OrderStatus.CANCELLED,
        cancelled: true,
      },
    })
    const res = await svc.scanVerify('t1', 'abcdefghijklmnopqrstuvwxyz12', 'pack')
    expect(res.verification).toBe('cancelled')
    expect(res.message).toMatch(/Annulée/)
    expect(transition).not.toHaveBeenCalled()
  })

  it('verify unknown → not_found', async () => {
    const { svc } = makeSvc({ order: null, tokenLookup: { state: 'unknown' } })
    const res = await svc.scanVerify('t1', 'zzzzzzzzzzzzzzzzzzzzzz', 'pack')
    expect(res.verification).toBe('not_found')
  })

  it('verify other workspace QR → « Étiquette d’un autre espace » (nothing of the order is returned)', async () => {
    const { svc, transition } = makeSvc({
      order: packingOrder,
      tokenLookup: {
        state: 'active',
        tenantId: 'other',
        orderId: 'o99',
        status: OrderStatus.PACKING,
        cancelled: false,
      },
    })
    const res = await svc.scanVerify('t1', 'abcdefghijklmnopqrstuvwxyz12', 'pack')
    expect(res.verification).toBe('other_workspace')
    expect(res.orderId).toBeUndefined()
    expect(transition).not.toHaveBeenCalled()
  })

  it('verify accepte URL host quelconque, tracking et #ref en < 300 ms', async () => {
    const token = 'abcdefghijklmnopqrstuvwxyz12'
    const { svc, prisma } = makeSvc({
      order: packingOrder,
      tokenLookup: {
        state: 'active',
        tenantId: 't1',
        orderId: 'o1',
        status: OrderStatus.PACKING,
        cancelled: false,
      },
    })
    const payloads = [
      `http://localhost:3003/s/${token}`,
      `https://app.afterlead.io/s/${token}`,
      `/s/${token}`,
      token,
    ]
    for (const raw of payloads) {
      const t0 = Date.now()
      const res = await svc.scanVerify('t1', raw, 'pack')
      expect(Date.now() - t0).toBeLessThan(300)
      expect(res.verification).toBe('ok')
      expect(res.externalNumber).toBe('#1001')
    }

    const byRef = makeSvc({
      order: packingOrder,
      tokenLookup: { state: 'unknown' },
    })
    for (const raw of ['#1001', '1001', 'TRK1', 'AL2026101610371A287F']) {
      const t0 = Date.now()
      const res = await byRef.svc.scanVerify('t1', raw, 'pack')
      expect(Date.now() - t0).toBeLessThan(300)
      expect(res.verification).toBe('ok')
      expect(res.externalNumber).toBe('#1001')
    }
    expect(byRef.prisma.order.findMany).toHaveBeenCalled()
    expect(prisma.order.findFirst).toHaveBeenCalled()
  })

  it('batch mark_ready only transitions PACKING (idempotent READY)', async () => {
    let status: OrderStatus = OrderStatus.PACKING
    const transition = jest.fn(async () => {
      status = OrderStatus.READY_TO_SHIP
      return { appliedStatus: OrderStatus.READY_TO_SHIP }
    })
    const prisma = {
      order: {
        findFirst: jest.fn(async () => ({
          id: 'o1',
          status,
          cancelled: false,
          externalNumber: '#1',
          trackingNumber: 'T',
          carrier: 'C',
          pickupDate: new Date(),
        })),
      },
    }
    const svc = (new ShipmentService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { lookupToken: jest.fn() } as never,
      { transition } as never,
      { resolveSender: jest.fn(), assertSenderReady: jest.fn(), get: jest.fn(async () => ({ tradeName: "Shop", vatRate: 19 })) } as never,
      {} as never,
      { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
    ))
    const first = await svc.scanBatch('t1', {
      action: 'mark_ready',
      orderIds: ['o1'],
      actorUserId: 'u1',
    })
    expect(first.ok).toHaveLength(1)
    expect(transition).toHaveBeenCalledTimes(1)

    const second = await svc.scanBatch('t1', {
      action: 'mark_ready',
      orderIds: ['o1'],
      actorUserId: 'u1',
    })
    expect(second.ok).toHaveLength(1)
    expect(transition).toHaveBeenCalledTimes(1)
  })

  it('batch mark_ready skips cancelled (failed)', async () => {
    const transition = jest.fn()
    const prisma = {
      order: {
        findFirst: jest.fn(async () => ({
          id: 'o1',
          status: OrderStatus.CANCELLED,
          cancelled: true,
          externalNumber: '#1',
          trackingNumber: null,
          carrier: null,
          pickupDate: null,
        })),
      },
    }
    const svc = (new ShipmentService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { transition } as never,
      { resolveSender: jest.fn(), assertSenderReady: jest.fn(), get: jest.fn(async () => ({ tradeName: "Shop", vatRate: 19 })) } as never,
      {} as never,
      { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
    ))
    const res = await svc.scanBatch('t1', {
      action: 'mark_ready',
      orderIds: ['o1'],
      actorUserId: 'u1',
    })
    expect(res.ok).toHaveLength(0)
    expect(res.failed).toHaveLength(1)
    expect(transition).not.toHaveBeenCalled()
  })
})
