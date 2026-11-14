import { OrderStatus, PackVerificationStatus, Prisma } from '@prisma/client'

import { WmsPackService } from './wms-pack.service'

function session(status: PackVerificationStatus, id = 'pv1') {
  return {
    id,
    tenantId: 't1',
    orderId: 'o1',
    status,
    actorUserId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    completedAt: null,
    lines: [{ id: 'l1', variantId: 'v1', qtyExpected: 2, qtyScanned: 0, missingReason: null }],
  }
}

function makeSvc() {
  const prisma = {
    order: {
      findFirst: jest.fn(async () => ({
        id: 'o1',
        status: OrderStatus.PACKING,
        lines: [{ variantId: 'v1', quantity: 2 }],
      })),
    },
    packVerification: {
      findUnique: jest.fn(async (): Promise<unknown> => null),
      create: jest.fn(async (): Promise<unknown> => session(PackVerificationStatus.OPEN)),
      update: jest.fn(async (): Promise<unknown> => session(PackVerificationStatus.OPEN)),
    },
    variant: { findMany: jest.fn(async () => [{ id: 'v1', title: 'T', sku: null, barcode: null }]) },
  }
  const settings = { getSettings: jest.fn(async () => ({ wmsEnabled: true })) }
  const svc = new WmsPackService(prisma as never, settings as never, {} as never)
  return { svc, prisma }
}

describe('WmsPackService.startOrGet — idempotent', () => {
  it('concurrent second start (unique violation) returns the open session, no error', async () => {
    const { svc, prisma } = makeSvc()
    prisma.packVerification.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(session(PackVerificationStatus.OPEN, 'winner'))
    prisma.packVerification.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }),
    )
    const v = await svc.startOrGet('t1', 'o1', 'u1')
    expect(v.id).toBe('winner')
    expect(v.status).toBe(PackVerificationStatus.OPEN)
  })

  it('open session → returned as is, nothing created', async () => {
    const { svc, prisma } = makeSvc()
    prisma.packVerification.findUnique.mockResolvedValueOnce(session(PackVerificationStatus.OPEN, 'open'))
    const v = await svc.startOrGet('t1', 'o1')
    expect(v.id).toBe('open')
    expect(prisma.packVerification.create).not.toHaveBeenCalled()
    expect(prisma.packVerification.update).not.toHaveBeenCalled()
  })

  it('cancelled session → reopened in place (was a unique violation before)', async () => {
    const { svc, prisma } = makeSvc()
    prisma.packVerification.findUnique.mockResolvedValueOnce(session(PackVerificationStatus.CANCELLED, 'old'))
    await svc.startOrGet('t1', 'o1', 'u1')
    expect(prisma.packVerification.create).not.toHaveBeenCalled()
    expect(prisma.packVerification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'old' },
        data: expect.objectContaining({
          status: PackVerificationStatus.OPEN,
          lines: { deleteMany: {}, create: [{ variantId: 'v1', qtyExpected: 2 }] },
        }),
      }),
    )
  })

  it('manual +1: increments the line and writes the order history', async () => {
    const { prisma } = makeSvc()
    const activity = { append: jest.fn(async () => undefined) }
    const svc = new WmsPackService(
      prisma as never,
      { getSettings: jest.fn(async () => ({ wmsEnabled: true })) } as never,
      {} as never,
      activity as never,
    )
    prisma.packVerification.findUnique.mockResolvedValue(session(PackVerificationStatus.OPEN))
    ;(prisma.order as Record<string, unknown>).findFirst = jest.fn(async () => ({ externalNumber: '#1049' }))
    const lineUpdate = jest.fn(async () => ({}))
    ;(prisma as Record<string, unknown>).packVerificationLine = { update: lineUpdate }
    ;(prisma.variant as Record<string, unknown>).findUnique = jest.fn(async () => ({
      title: 'Default Title',
      sku: null,
      product: { title: 'Sérum' },
    }))
    await svc.manualConfirm('t1', 'o1', 'l1', 'u1')
    expect(lineUpdate).toHaveBeenCalledWith({
      where: { id: 'l1' },
      data: { qtyScanned: { increment: 1 }, missingReason: null },
    })
    expect(activity.append).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        action: 'wms.pack.manual_confirm',
        entityType: 'Order',
        entityId: 'o1',
        entityRef: '#1049',
        actorUserId: 'u1',
        summaryParams: { item: 'Sérum', qty: 1 },
      }),
    )
  })

  it('manual +1 on a complete line is refused', async () => {
    const { svc, prisma } = makeSvc()
    const full = session(PackVerificationStatus.OPEN)
    full.lines[0]!.qtyScanned = 2
    prisma.packVerification.findUnique.mockResolvedValue(full)
    ;(prisma.order as Record<string, unknown>).findFirst = jest.fn(async () => ({ externalNumber: '#1' }))
    await expect(svc.manualConfirm('t1', 'o1', 'l1')).rejects.toThrow()
  })

  it('other errors still surface', async () => {
    const { svc, prisma } = makeSvc()
    prisma.packVerification.create.mockRejectedValueOnce(new Error('db down'))
    await expect(svc.startOrGet('t1', 'o1')).rejects.toThrow('db down')
  })
})
