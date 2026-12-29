import { MembershipRole, Prisma } from '@prisma/client'
import { readFileSync } from 'fs'
import { join } from 'path'

import type { ActivityLogService } from '../activity/activity-log.service'
import type { ConfirmationQueueEventsService } from '../confirmation/confirmation-queue-events.service'
import { PrismaService } from '../prisma/prisma.service'
import type { SalesChannelsService } from '../sales-channels/sales-channels.service'
import { LeadImportService } from './lead-import.service'
import { liveOrderWhere } from './order-live'
import { originsForOrders } from './order-origin'
import { OrdersEventsService } from './orders-events.service'

jest.setTimeout(30_000)

const stamp = `${Date.now()}`

function localPhone(n: number): string {
  return String(30_000_000 + n)
}

describe('lead import undo hides untouched leads', () => {
  const prisma = new PrismaService()
  const ordersEvents = new OrdersEventsService()
  const queueEvents = { notifyOrderAvailable: () => undefined } as unknown as ConfirmationQueueEventsService
  let service: LeadImportService
  let tenantId: string
  let actorUserId: string
  let otherUserId: string
  let boutiqueId: string
  let salesChannelId: string

  beforeAll(async () => {
    await prisma.$connect()
    tenantId = (await prisma.tenant.create({ data: { name: `LEADU ${stamp}`, slug: `leadu-${stamp}` } })).id
    actorUserId = (
      await prisma.user.create({
        data: { email: `leadu-owner-${stamp}@t.io`, passwordHash: 'x', tenantId, fullName: 'Importer Owner' },
      })
    ).id
    otherUserId = (
      await prisma.user.create({
        data: { email: `leadu-agent-${stamp}@t.io`, passwordHash: 'x', tenantId, fullName: 'Other Agent' },
      })
    ).id
    await prisma.membership.createMany({
      data: [
        { userId: actorUserId, tenantId, role: MembershipRole.OWNER },
        { userId: otherUserId, tenantId, role: MembershipRole.AGENT },
      ],
    })
    boutiqueId = (await prisma.boutique.create({ data: { tenantId, name: 'Lead undo store', isDefault: true } })).id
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

  async function waitDone(id: string) {
    const startedAt = Date.now()
    let batch = await service.getBatch(tenantId, id)
    while (batch.counts.status === 'running' && Date.now() - startedAt < 20_000) {
      await new Promise((resolve) => setTimeout(resolve, 50))
      batch = await service.getBatch(tenantId, id)
    }
    expect(batch.counts.status).toBe('done')
    return batch
  }

  it('Fermer never calls cancel: dialog source has close only', () => {
    const src = readFileSync(join(__dirname, '../../../merchant-app/src/pages/orders/ImportLeadsDialog.tsx'), 'utf8')
    expect(src).not.toMatch(/lastBatchId/)
    expect(src).toMatch(/t\('common.close'\)/)
    const footer = src.slice(src.indexOf('<ModalFooter>'), src.indexOf('</ModalFooter>'))
    expect(footer).toMatch(/common.close/)
    expect(footer).not.toMatch(/cancelLeadImport/)
  })

  it('closing after import deletes 0 orders; undo hides; restore brings them back', async () => {
    const phones = [localPhone(1), localPhone(2), localPhone(3)]
    const started = await service.start(tenantId, actorUserId, {
      boutiqueId,
      label: `Leads ${stamp}`,
      queuePriority: 'mixed',
      importDuplicates: false,
      rows: phones.map((phone) => ({ phone, name: `Lead ${phone}` })),
    })
    await waitDone(started.id)

    const afterImport = await prisma.order.count({ where: { tenantId, leadImportBatchId: started.id } })
    expect(afterImport).toBe(3)

    // Opening the dialog and clicking Fermer is a close: no cancel call, so the batch stays intact.
    expect(await prisma.order.count({ where: { tenantId, leadImportBatchId: started.id, ...liveOrderWhere() } })).toBe(3)

    await expect(
      service.cancelUntouched(tenantId, otherUserId, started.id, MembershipRole.AGENT),
    ).rejects.toBeTruthy()
    expect(await prisma.order.count({ where: { tenantId, leadImportBatchId: started.id } })).toBe(3)

    const undone = await service.cancelUntouched(tenantId, actorUserId, started.id, MembershipRole.OWNER)
    expect(undone.removed).toBe(3)
    expect(await prisma.order.count({ where: { tenantId, leadImportBatchId: started.id } })).toBe(3)
    expect(await prisma.order.count({ where: { tenantId, leadImportBatchId: started.id, ...liveOrderWhere() } })).toBe(0)

    const hidden = await prisma.order.findMany({
      where: { tenantId, leadImportBatchId: started.id },
      select: { tags: true, raw: true },
    })
    expect(hidden.every((row) => row.tags.includes('import_cancelled'))).toBe(true)
    expect(
      hidden.every((row) => {
        const raw = row.raw as { importCancel?: { reason?: string } } | null
        return raw?.importCancel?.reason === 'import annulé'
      }),
    ).toBe(true)

    const listed = await prisma.order.findMany({
      where: { tenantId, ...liveOrderWhere() },
      select: { id: true },
    })
    expect(listed).toHaveLength(0)

    const restored = await service.restoreCancelled(tenantId, actorUserId, started.id, MembershipRole.OWNER)
    expect(restored.restored).toBe(3)
    expect(await prisma.order.count({ where: { tenantId, leadImportBatchId: started.id, ...liveOrderWhere() } })).toBe(3)
  })

  it('manual create origin uses the first history actor, never a raw id', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        boutiqueId,
        salesChannelId,
        source: 'manual',
        externalNumber: `#MORIG${stamp}`,
        status: 'PENDING',
        currency: 'TND',
        total: new Prisma.Decimal(7),
        shippingFee: new Prisma.Decimal(7),
        customerName: 'Manual',
        customerPhone: localPhone(90),
        shippingCity: '',
        shippingAddress: '',
        lines: [],
      },
    })
    await prisma.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: null,
        toStatus: 'PENDING',
        actorUserId,
      },
    })
    const origin = (await originsForOrders(prisma, tenantId, [
      {
        id: order.id,
        source: 'manual',
        createdAt: order.createdAt,
        boutique: { name: 'Lead undo store' },
      },
    ])).get(order.id)
    expect(origin?.kind).toBe('manual')
    expect(origin?.actorName).toBe('Importer Owner')
    expect(origin?.actorName).not.toMatch(/^[0-9a-f-]{8}/i)
  })
})
