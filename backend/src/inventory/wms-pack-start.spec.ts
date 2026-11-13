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

  it('other errors still surface', async () => {
    const { svc, prisma } = makeSvc()
    prisma.packVerification.create.mockRejectedValueOnce(new Error('db down'))
    await expect(svc.startOrGet('t1', 'o1')).rejects.toThrow('db down')
  })
})
