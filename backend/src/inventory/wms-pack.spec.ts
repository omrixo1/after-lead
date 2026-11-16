import { BadRequestException } from '@nestjs/common'
import { PackVerificationStatus } from '@prisma/client'

import { WmsPackService } from './wms-pack.service'

const shelfSettings = {
  getSettings: jest.fn(async () => ({
    wmsEnabled: true,
    wmsPackVerify: true,
    reservationMode: 'SHELF',
  })),
}

describe('WmsPackService', () => {
  beforeEach(() => {
    shelfSettings.getSettings.mockClear()
    shelfSettings.getSettings.mockResolvedValue({
      wmsEnabled: true,
      wmsPackVerify: true,
      reservationMode: 'SHELF',
    })
  })

  it('assertPackAllowed refuse si wmsPackVerify et pas PASSED', async () => {
    const prisma = {
      packVerification: {
        findUnique: jest.fn(async () => ({ status: PackVerificationStatus.OPEN })),
      },
    }
    const settings = {
      getSettings: jest.fn(async () => ({ wmsEnabled: true, wmsPackVerify: true })),
    }
    const svc = new WmsPackService(prisma as never, settings as never, {} as never)
    await expect(svc.assertPackAllowed('t1', 'o1')).rejects.toBeInstanceOf(BadRequestException)
  })

  it('assertPackAllowed laisse passer si PASSED', async () => {
    const prisma = {
      packVerification: {
        findUnique: jest.fn(async () => ({ status: PackVerificationStatus.PASSED })),
      },
    }
    const settings = {
      getSettings: jest.fn(async () => ({ wmsEnabled: true, wmsPackVerify: true })),
    }
    const svc = new WmsPackService(prisma as never, settings as never, {} as never)
    await expect(svc.assertPackAllowed('t1', 'o1')).resolves.toBeUndefined()
  })

  it('assertPackAllowed no-op si pack verify off', async () => {
    const settings = {
      getSettings: jest.fn(async () => ({ wmsEnabled: true, wmsPackVerify: false })),
    }
    const svc = new WmsPackService({} as never, settings as never, {} as never)
    await expect(svc.assertPackAllowed('t1', 'o1')).resolves.toBeUndefined()
  })

  it('PARCEL_ONLY refuse complete (never pack an order)', async () => {
    const settings = {
      getSettings: jest.fn(async () => ({
        wmsEnabled: true,
        wmsPackVerify: true,
        reservationMode: 'PARCEL_ONLY',
      })),
    }
    const svc = new WmsPackService({} as never, settings as never, {} as never)
    await expect(svc.complete('t1', 'o1')).rejects.toBeInstanceOf(BadRequestException)
  })

  it('complete → PASSED quand scans complets', async () => {
    const lines = [
      { id: 'l1', variantId: 'v1', qtyExpected: 2, qtyScanned: 2, missingReason: null },
      { id: 'l2', variantId: 'v2', qtyExpected: 1, qtyScanned: 1, missingReason: null },
    ]
    const prisma = {
      packVerification: {
        findUnique: jest.fn(async () => ({
          id: 'pv1',
          tenantId: 't1',
          orderId: 'o1',
          status: PackVerificationStatus.OPEN,
          actorUserId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          completedAt: null,
          lines,
        })),
        update: jest.fn(async ({ data }: { data: { status: PackVerificationStatus } }) => ({
          id: 'pv1',
          tenantId: 't1',
          orderId: 'o1',
          status: data.status,
          actorUserId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          completedAt: new Date(),
          lines,
        })),
      },
      variant: {
        findMany: jest.fn(async () => [
          { id: 'v1', title: 'A', sku: null, barcode: 'A1' },
          { id: 'v2', title: 'B', sku: null, barcode: 'B1' },
        ]),
      },
      order: {
        findFirst: jest.fn(async () => ({
          id: 'o1',
          externalNumber: '#1026',
          customerName: 'Amira',
          status: 'PACKING',
        })),
      },
    }
    const svc = new WmsPackService(prisma as never, shelfSettings as never, {} as never)
    const res = await svc.complete('t1', 'o1')
    expect(res.status).toBe(PackVerificationStatus.PASSED)
    expect(res.order).toEqual(
      expect.objectContaining({ id: 'o1', externalNumber: '#1026', customerName: 'Amira' }),
    )
    expect(prisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o1', tenantId: 't1' } }),
    )
  })

  it('complete bloqué si manquant sans motif', async () => {
    const lines = [
      { id: 'l1', variantId: 'v1', qtyExpected: 2, qtyScanned: 1, missingReason: null },
    ]
    const prisma = {
      packVerification: {
        findUnique: jest.fn(async () => ({
          id: 'pv1',
          tenantId: 't1',
          orderId: 'o1',
          status: PackVerificationStatus.OPEN,
          actorUserId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          completedAt: null,
          lines,
        })),
      },
    }
    const svc = new WmsPackService(prisma as never, shelfSettings as never, {} as never)
    await expect(svc.complete('t1', 'o1')).rejects.toBeInstanceOf(BadRequestException)
  })

  it('complete → PASSED si manquant déclaré', async () => {
    const lines = [
      { id: 'l1', variantId: 'v1', qtyExpected: 2, qtyScanned: 1, missingReason: 'RUPTURE' },
    ]
    const prisma = {
      packVerification: {
        findUnique: jest.fn(async () => ({
          id: 'pv1',
          tenantId: 't1',
          orderId: 'o1',
          status: PackVerificationStatus.OPEN,
          actorUserId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          completedAt: null,
          lines,
        })),
        update: jest.fn(async ({ data }: { data: { status: PackVerificationStatus } }) => ({
          id: 'pv1',
          tenantId: 't1',
          orderId: 'o1',
          status: data.status,
          actorUserId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          completedAt: new Date(),
          lines,
        })),
      },
      variant: {
        findMany: jest.fn(async () => [{ id: 'v1', title: 'A', sku: null, barcode: 'A1' }]),
      },
      order: { findFirst: jest.fn(async () => null) },
    }
    const svc = new WmsPackService(prisma as never, shelfSettings as never, {} as never)
    const res = await svc.complete('t1', 'o1')
    expect(res.status).toBe(PackVerificationStatus.PASSED)
  })
})
