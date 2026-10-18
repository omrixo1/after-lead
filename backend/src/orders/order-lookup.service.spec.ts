import { OrderStatus } from '@prisma/client'

import { OrderLookupService } from './order-lookup.service'

describe('OrderLookupService', () => {
  function setup() {
    const prisma = {
      order: { findFirst: jest.fn() },
      shippingManifestItem: { findFirst: jest.fn().mockResolvedValue(null) },
      inventoryMovement: { findMany: jest.fn().mockResolvedValue([]) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    }
    const tokens = {
      lookupToken: jest.fn(),
    }
    const orders = {
      getById: jest.fn(),
    }
    const svc = new OrderLookupService(prisma as any, tokens as any, orders as any)
    return { prisma, tokens, orders, svc }
  }

  it('unknown code → Colis non reconnu + audit', async () => {
    const { prisma, tokens, orders, svc } = setup()
    tokens.lookupToken.mockResolvedValue({ state: 'unknown' })
    prisma.order.findFirst.mockResolvedValue(null)

    const res = await svc.lookup({
      tenantId: 't1',
      actorUserId: 'u1',
      code: 'ZZZ-UNKNOWN',
    })

    expect(res.kind).toBe('not_found')
    expect(res.message).toBe('Colis non reconnu')
    expect(orders.getById).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'order.lookup',
          metadata: expect.objectContaining({ found: false }),
        }),
      }),
    )
  })

  it('other tenant token → not_found (no leak)', async () => {
    const { prisma, tokens, orders, svc } = setup()
    tokens.lookupToken.mockResolvedValue({
      state: 'active',
      tenantId: 'other',
      orderId: 'ord-x',
      status: OrderStatus.PACKING,
      cancelled: false,
    })

    const res = await svc.lookup({
      tenantId: 't1',
      actorUserId: 'u1',
      code: 'https://x/s/abcdefghijklmnopqrstuvwxyz012345',
    })

    expect(res.kind).toBe('not_found')
    expect(res.message).toBe('Colis non reconnu')
    expect(orders.getById).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).toHaveBeenCalled()
  })

  it('found by ref → sheet + guidance + audit found', async () => {
    const { prisma, tokens, orders, svc } = setup()
    tokens.lookupToken.mockResolvedValue({ state: 'unknown' })
    prisma.order.findFirst.mockResolvedValueOnce({ id: 'ord-1' })
    orders.getById.mockResolvedValue({
      id: 'ord-1',
      status: OrderStatus.PACKING,
      cancelled: false,
      externalNumber: '#1042',
      isCod: true,
      paymentMethod: null,
      statusHistory: [],
      confirmationAttempts: [],
      shipmentSyncedAt: null,
      labelPrintedAt: null,
      printCount: 0,
    })

    const res = await svc.lookup({
      tenantId: 't1',
      actorUserId: 'u1',
      code: '1042',
    })

    expect(res.kind).toBe('found')
    if (res.kind !== 'found') return
    expect(res.guidance.title).toMatch(/emballé/i)
    expect(res.order.allowedNextStatuses).toEqual([])
    expect(res.revokedToken).toBe(false)
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'order.lookup',
          entityId: 'ord-1',
          metadata: expect.objectContaining({ found: true }),
        }),
      }),
    )
  })

  it('revoked token same tenant → found with ancien bordereau', async () => {
    const { tokens, orders, svc } = setup()
    tokens.lookupToken.mockResolvedValue({
      state: 'revoked',
      tenantId: 't1',
      orderId: 'ord-1',
    })
    orders.getById.mockResolvedValue({
      id: 'ord-1',
      status: OrderStatus.CANCELLED,
      cancelled: true,
      statusHistory: [],
      confirmationAttempts: [],
      isCod: false,
    })

    const res = await svc.lookup({
      tenantId: 't1',
      actorUserId: 'u1',
      code: 'abcdefghijklmnopqrstuvwxyz012345',
    })

    expect(res.kind).toBe('found')
    if (res.kind !== 'found') return
    expect(res.revokedToken).toBe(true)
    expect(res.guidance.tone).toBe('danger')
    expect(res.guidance.title).toMatch(/ancien bordereau/i)
  })
})
