import { Prisma } from '@prisma/client'

import type { ActivityLogService } from '../activity/activity-log.service'
import type { ConfirmationQueueEventsService } from '../confirmation/confirmation-queue-events.service'
import { PrismaService } from '../prisma/prisma.service'
import type { SalesChannelsService } from '../sales-channels/sales-channels.service'
import { LeadImportService } from './lead-import.service'
import { OrdersEventsService } from './orders-events.service'
import { phoneNormalizedOf } from './phone-normalized'

jest.setTimeout(30_000)

const stamp = `${Date.now()}`

function localPhone(n: number): string {
  return String(20_000_000 + n)
}

describe('bulk lead import', () => {
  const prisma = new PrismaService()
  const ordersEvents = new OrdersEventsService()
  const queueEvents = { notifyOrderAvailable: () => undefined } as unknown as ConfirmationQueueEventsService
  let service: LeadImportService
  let tenantId: string
  let actorUserId: string
  let boutiqueId: string
  let salesChannelId: string

  beforeAll(async () => {
    await prisma.$connect()
    tenantId = (await prisma.tenant.create({ data: { name: `LEAD ${stamp}`, slug: `lead-${stamp}` } })).id
    actorUserId = (
      await prisma.user.create({ data: { email: `lead-owner-${stamp}@t.io`, passwordHash: 'x', tenantId } })
    ).id
    boutiqueId = (await prisma.boutique.create({ data: { tenantId, name: 'Lead store', isDefault: true } })).id
    salesChannelId = (
      await prisma.salesChannel.create({
        data: { tenantId, boutiqueId, name: 'Manuel', integration: 'manual', isDefault: true, active: true },
      })
    ).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, manualOrderSeq: 0, manualOrderShippingFee: 7 },
    })
    const salesChannels = {
      resolveForManualOrder: async () => ({ salesChannelId, boutiqueId }),
    } as unknown as SalesChannelsService
    const activity = { record: async () => undefined } as unknown as ActivityLogService
    service = new LeadImportService(prisma, salesChannels, ordersEvents, queueEvents, activity)
  })

  afterAll(async () => {
    await prisma.tenant.delete({ where: { id: tenantId } }).catch(() => undefined)
    await prisma.$disconnect()
  })

  it('imports 485 of 500 rows, one live event per chunk, and creates 0 on the same batch retry', async () => {
    const existingPhones = Array.from({ length: 10 }, (_, i) => localPhone(i + 1))
    await prisma.order.createMany({
      data: existingPhones.map((phone, i) => ({
        tenantId,
        boutiqueId,
        salesChannelId,
        source: 'manual',
        externalNumber: `#E${i + 1}`,
        status: 'PENDING',
        currency: 'TND',
        total: new Prisma.Decimal(7),
        shippingFee: new Prisma.Decimal(7),
        customerName: 'Existing',
        customerPhone: phone,
        phoneNormalized: phoneNormalizedOf(phone),
        shippingCity: '',
        shippingAddress: '',
        lines: [],
      })),
    })

    const uniqueNew = Array.from({ length: 485 }, (_, i) => localPhone(100 + i))
    const fileDupes = uniqueNew.slice(0, 5)
    const rows = [
      ...uniqueNew.map((phone) => ({ phone, name: `Lead ${phone}` })),
      ...existingPhones.map((phone) => ({ phone, name: 'Existing dup' })),
      ...fileDupes.map((phone) => ({ phone, name: 'File dup' })),
    ]
    expect(rows).toHaveLength(500)

    const preview = await service.preview(tenantId, rows)
    expect(preview.counts.valid).toBe(485)
    expect(preview.counts.existingDuplicate).toBe(10)
    expect(preview.counts.fileDuplicate).toBe(5)

    const createdEvents: Array<{ orderId: string; count?: number }> = []
    const stop = ordersEvents.subscribe(tenantId, (payload) => {
      if (payload.type === 'orders.created') createdEvents.push({ orderId: payload.orderId, count: payload.count })
    })

    const startedAt = Date.now()
    const started = await service.start(tenantId, actorUserId, {
      boutiqueId,
      label: `Bulk ${stamp}`,
      queuePriority: 'mixed',
      importDuplicates: false,
      rows,
    })
    expect(started.counts.total).toBe(485)

    let batch = await service.getBatch(tenantId, started.id)
    while (batch.counts.status === 'running' && Date.now() - startedAt < 20_000) {
      await new Promise((resolve) => setTimeout(resolve, 50))
      batch = await service.getBatch(tenantId, started.id)
    }
    const elapsedMs = Date.now() - startedAt
    stop()

    expect(batch.counts.status).toBe('done')
    expect(batch.counts.imported).toBe(485)
    expect(elapsedMs).toBeLessThan(5000)

    const imported = await prisma.order.findMany({
      where: { tenantId, leadImportBatchId: started.id },
      select: { externalNumber: true, phoneNormalized: true },
      orderBy: { externalNumber: 'asc' },
    })
    expect(imported).toHaveLength(485)
    const numbers = imported.map((row) => row.externalNumber)
    expect(new Set(numbers).size).toBe(485)
    const seqs = numbers.map((n) => Number(String(n).replace('#M', ''))).sort((a, b) => a - b)
    expect(seqs).toEqual(Array.from({ length: 485 }, (_, i) => seqs[0]! + i))
    expect(new Set(imported.map((row) => row.phoneNormalized)).size).toBe(485)

    expect(createdEvents).toHaveLength(5)
    expect(createdEvents.every((event) => event.orderId === '')).toBe(true)
    expect(createdEvents.map((event) => event.count)).toEqual([100, 100, 100, 100, 85])

    const pendingRows = (await service.preview(tenantId, uniqueNew.map((phone) => ({ phone })))).rows
    await prisma.leadImportBatch.update({
      where: { id: started.id },
      data: {
        counts: {
          ...(await prisma.leadImportBatch.findUniqueOrThrow({ where: { id: started.id } })).counts as object,
          status: 'running',
          imported: 485,
          processed: 0,
          total: 485,
          pendingRows,
        } as Prisma.InputJsonValue,
      },
    })
    const retryStarted = Date.now()
    let retry = await service.getBatch(tenantId, started.id)
    while (retry.counts.status === 'running' && Date.now() - retryStarted < 20_000) {
      await new Promise((resolve) => setTimeout(resolve, 50))
      retry = await service.getBatch(tenantId, started.id)
    }
    expect(retry.counts.status).toBe('done')
    expect(await prisma.order.count({ where: { tenantId, leadImportBatchId: started.id } })).toBe(485)
  })

  it('skips 3 existing duplicates at import time: 137 rows → 134 created', async () => {
    const existingPhones = [localPhone(900), localPhone(901), localPhone(902)]
    await prisma.order.createMany({
      data: existingPhones.map((phone, i) => ({
        tenantId,
        boutiqueId,
        salesChannelId,
        source: 'manual',
        externalNumber: `#D${i + 1}`,
        status: 'PENDING',
        currency: 'TND',
        total: new Prisma.Decimal(7),
        shippingFee: new Prisma.Decimal(7),
        customerName: 'Existing',
        customerPhone: phone,
        // One stored as 8 digits: import must still treat it as the same phone.
        phoneNormalized: i === 0 ? phone : phoneNormalizedOf(phone),
        shippingCity: '',
        shippingAddress: '',
        lines: [],
      })),
    })
    const fresh = Array.from({ length: 134 }, (_, i) => localPhone(1000 + i))
    const rows = [...fresh, ...existingPhones].map((phone) => ({ phone, name: `Lead ${phone}` }))
    expect(rows).toHaveLength(137)

    const started = await service.start(tenantId, actorUserId, {
      boutiqueId,
      label: `Dup ${stamp}`,
      queuePriority: 'mixed',
      importDuplicates: false,
      rows,
    })
    const startedAt = Date.now()
    let batch = await service.getBatch(tenantId, started.id)
    while (batch.counts.status === 'running' && Date.now() - startedAt < 20_000) {
      await new Promise((resolve) => setTimeout(resolve, 50))
      batch = await service.getBatch(tenantId, started.id)
    }
    expect(batch.counts.status).toBe('done')
    expect(batch.counts.imported).toBe(134)
    expect(batch.counts.skipped).toBe(3)
    expect(batch.counts.skippedDuplicates).toBe(3)
    expect((batch.counts.imported ?? 0) + (batch.counts.skipped ?? 0)).toBe(batch.counts.inputTotal)
    expect(await prisma.order.count({ where: { tenantId, leadImportBatchId: started.id } })).toBe(134)
    expect(
      await prisma.order.count({
        where: { tenantId, leadImportBatchId: started.id, phoneNormalized: { in: existingPhones.map((p) => phoneNormalizedOf(p)!) } },
      }),
    ).toBe(0)
  })
})
