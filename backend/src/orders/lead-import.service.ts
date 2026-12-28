import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { MembershipRole, OrderStatus, Prisma } from '@prisma/client'

import { storedReason } from '@afterlead/shared'
import { apiMessage } from '../common/api-text'
import { ActivityLogService } from '../activity/activity-log.service'
import { ConfirmationQueueEventsService } from '../confirmation/confirmation-queue-events.service'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { PrismaService } from '../prisma/prisma.service'
import { SalesChannelsService } from '../sales-channels/sales-channels.service'
import { appendOrderEvents, productIdsFromLines } from './order-domain-events'
import { firstEnabledStageId } from './order-stages'
import { OrdersEventsService } from './orders-events.service'
import { phoneNormalizedOf } from './phone-normalized'
import {
  classifyLeadRows,
  LEAD_IMPORT_MAX,
  previewCounts,
  rowsToImport,
  type ExistingPhoneHit,
  type LeadImportRowInput,
  type LeadPreviewRow,
} from './lead-import-classify'
import { LEAD_QUEUE_PRIORITY, type LeadQueuePriority } from './lead-import-kpi'
import { isUntouchedLead } from './lead-import-untouched'

type BatchCounts = {
  status: 'running' | 'done' | 'failed' | 'cancelled'
  queuePriority: LeadQueuePriority
  importDuplicates: boolean
  defaultProduct: string | null
  valid: number
  fileDuplicate: number
  existingDuplicate: number
  blacklist: number
  invalid: number
  imported: number
  processed: number
  total: number
  cancelledUntouched?: number
  pendingRows?: LeadPreviewRow[]
}

export type LeadImportStartBody = {
  boutiqueId: string
  label: string
  queuePriority: LeadQueuePriority
  importDuplicates?: boolean
  defaultProduct?: string | null
  rows: LeadImportRowInput[]
}

@Injectable()
export class LeadImportService {
  private readonly logger = new Logger(LeadImportService.name)
  private readonly running = new Set<string>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly salesChannels: SalesChannelsService,
    private readonly ordersEvents: OrdersEventsService,
    private readonly queueEvents: ConfirmationQueueEventsService,
    private readonly activity: ActivityLogService,
  ) {}

  assertManager(role: MembershipRole | string | null | undefined) {
    if (role !== MembershipRole.OWNER && role !== MembershipRole.TENANT_ADMIN) {
      throw new ForbiddenException(apiMessage('leads.ownerOnly'))
    }
  }

  async preview(tenantId: string, rows: LeadImportRowInput[]) {
    const parsed = this.parseRows(rows)
    const classified = await this.classify(tenantId, parsed)
    return { rows: classified, counts: previewCounts(classified) }
  }

  async start(tenantId: string, actorUserId: string, body: LeadImportStartBody) {
    const label = String(body.label ?? '').trim()
    if (!label) throw new BadRequestException(apiMessage('leads.labelRequired'))
    if (label.length > 80) throw new BadRequestException(apiMessage('leads.labelRequired'))
    const boutiqueId = String(body.boutiqueId ?? '').trim()
    if (!boutiqueId) throw new BadRequestException(apiMessage('leads.boutiqueRequired'))
    const boutique = await this.prisma.boutique.findFirst({
      where: { id: boutiqueId, tenantId },
      select: { id: true },
    })
    if (!boutique) throw new BadRequestException(apiMessage('leads.boutiqueRequired'))
    const queuePriority: LeadQueuePriority =
      body.queuePriority === 'before' || body.queuePriority === 'after' ? body.queuePriority : 'mixed'
    const parsed = this.parseRows(body.rows)
    const classified = await this.classify(tenantId, parsed)
    const counts = previewCounts(classified)
    const toCreate = rowsToImport(classified, body.importDuplicates === true)
    if (!toCreate.length) throw new BadRequestException(apiMessage('leads.nothingToImport'))

    const batchCounts: BatchCounts = {
      status: 'running',
      queuePriority,
      importDuplicates: body.importDuplicates === true,
      defaultProduct: String(body.defaultProduct ?? '').trim() || null,
      ...counts,
      imported: 0,
      processed: 0,
      total: toCreate.length,
      pendingRows: toCreate,
    }
    const batch = await this.prisma.leadImportBatch.create({
      data: {
        tenantId,
        boutiqueId,
        label,
        createdBy: actorUserId,
        counts: batchCounts as unknown as Prisma.InputJsonValue,
      },
    })
    void this.runBatch(tenantId, actorUserId, batch.id, toCreate, batchCounts).catch((err) => {
      this.logger.error(`lead import ${batch.id}: ${err instanceof Error ? err.message : String(err)}`)
    })
    return { id: batch.id, counts: this.publicCounts(batchCounts) }
  }

  async getBatch(tenantId: string, id: string) {
    const batch = await this.prisma.leadImportBatch.findFirst({
      where: { id, tenantId },
      include: { boutique: { select: { id: true, name: true } } },
    })
    if (!batch) throw new NotFoundException(apiMessage('leads.batchNotFound'))
    const counts = (batch.counts ?? {}) as BatchCounts
    if (counts.status === 'running' && !this.running.has(batch.id) && counts.pendingRows?.length) {
      void this.runBatch(tenantId, batch.createdBy, batch.id, counts.pendingRows, counts).catch((err) => {
        this.logger.error(`lead import resume ${batch.id}: ${err instanceof Error ? err.message : String(err)}`)
      })
    }
    return { ...batch, counts: this.publicCounts(counts) }
  }

  async listBatches(tenantId: string) {
    const rows = await this.prisma.leadImportBatch.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { boutique: { select: { id: true, name: true } } },
    })
    return rows.map((row) => ({ ...row, counts: this.publicCounts((row.counts ?? {}) as BatchCounts) }))
  }

  async cancelUntouched(tenantId: string, actorUserId: string, batchId: string) {
    const batch = await this.getBatch(tenantId, batchId)
    const orders = await this.prisma.order.findMany({
      where: { tenantId, leadImportBatchId: batchId, isLead: true },
      select: {
        id: true,
        status: true,
        attemptCount: true,
        confirmedAt: true,
        customerName: true,
        internalNote: true,
        shippingAddress: true,
        shippingCity: true,
        shippingGov: true,
        lines: true,
        raw: true,
        _count: { select: { confirmationAttempts: true } },
      },
    })
    const removable = orders.filter((o) => isUntouchedLead(o, o._count.confirmationAttempts))
    if (removable.length) {
      await this.prisma.order.deleteMany({ where: { tenantId, id: { in: removable.map((o) => o.id) } } })
      for (const o of removable) this.ordersEvents.notifyDeleted(tenantId, o.id)
    }
    const prev = (batch.counts ?? {}) as BatchCounts
    const next: BatchCounts = {
      ...prev,
      status: prev.status === 'running' ? 'running' : 'cancelled',
      cancelledUntouched: (prev.cancelledUntouched ?? 0) + removable.length,
    }
    await this.prisma.leadImportBatch.update({
      where: { id: batchId },
      data: { counts: next as unknown as Prisma.InputJsonValue },
    })
    await this.activity.record({
      tenantId,
      action: 'order.lead_import_cancelled',
      actorUserId,
      entityType: 'LeadImportBatch',
      entityId: batchId,
      entityRef: batch.label,
      description: `Annulation import leads « ${batch.label} » : ${removable.length} lead(s) jamais appelé(s) ni modifié(s) supprimé(s)`,
      metadata: { removed: removable.length, kept: orders.length - removable.length },
    })
    return { removed: removable.length, kept: orders.length - removable.length }
  }

  async report(tenantId: string, boutiqueIds?: string[] | null) {
    const batches = await this.prisma.leadImportBatch.findMany({
      where: {
        tenantId,
        ...(boutiqueIds ? { boutiqueId: { in: boutiqueIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { boutique: { select: { id: true, name: true } } },
    })
    const ids = batches.map((b) => b.id)
    const orders = ids.length
      ? await this.prisma.order.findMany({
          where: { tenantId, leadImportBatchId: { in: ids } },
          select: {
            id: true,
            leadImportBatchId: true,
            status: true,
            confirmedAt: true,
            confirmationAttempts: { where: { undoneAt: null }, select: { contactMade: true }, take: 20 },
          },
        })
      : []
    const byBatch = new Map<string, typeof orders>()
    for (const o of orders) {
      const key = o.leadImportBatchId!
      const list = byBatch.get(key) ?? []
      list.push(o)
      byBatch.set(key, list)
    }
    const delivered = new Set<OrderStatus>([
      OrderStatus.DELIVERED,
      OrderStatus.PAID,
      OrderStatus.PARTIALLY_DELIVERED,
    ])
    return {
      campaigns: batches.map((batch) => {
        const rows = byBatch.get(batch.id) ?? []
        const imported = rows.length
        const reached = rows.filter((o) => o.confirmationAttempts.some((a) => a.contactMade)).length
        const confirmed = rows.filter((o) => o.confirmedAt != null).length
        const deliveredCount = rows.filter((o) => delivered.has(o.status)).length
        const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null)
        return {
          id: batch.id,
          label: batch.label,
          boutique: batch.boutique,
          createdAt: batch.createdAt.toISOString(),
          imported,
          reached,
          confirmed,
          delivered: deliveredCount,
          reachedRate: pct(reached, imported),
          confirmedRate: pct(confirmed, imported),
          deliveredRate: pct(deliveredCount, imported),
          counts: this.publicCounts((batch.counts ?? {}) as BatchCounts),
        }
      }),
    }
  }

  private publicCounts(counts: BatchCounts) {
    const { pendingRows: _pending, ...rest } = counts
    return rest
  }

  private parseRows(rows: LeadImportRowInput[]): LeadImportRowInput[] {
    if (!Array.isArray(rows)) throw new BadRequestException(apiMessage('leads.rowsRequired'))
    if (rows.length === 0) throw new BadRequestException(apiMessage('leads.rowsRequired'))
    if (rows.length > LEAD_IMPORT_MAX) throw new BadRequestException(apiMessage('leads.tooMany', { max: LEAD_IMPORT_MAX }))
    return rows
  }

  private phoneKey(phoneNormalized: string | null | undefined, customerPhone: string | null | undefined): string | null {
    return phoneNormalized || phoneNormalizedOf(customerPhone)
  }

  private async classify(tenantId: string, rows: LeadImportRowInput[]): Promise<LeadPreviewRow[]> {
    const phones = [
      ...new Set(rows.map((r) => phoneNormalizedOf(String(r.phone ?? ''))).filter((p): p is string => Boolean(p))),
    ]
    const existingByPhone = new Map<string, ExistingPhoneHit[]>()
    const blacklist = new Set<string>()
    if (phones.length) {
      const local8 = phones.map((p) => p.replace(/\D/g, '').slice(-8)).filter((d) => d.length === 8)
      const existing = await this.prisma.order.findMany({
        where: {
          tenantId,
          OR: [
            { phoneNormalized: { in: phones } },
            {
              phoneNormalized: null,
              OR: local8.map((d) => ({ customerPhone: { endsWith: d } })),
            },
          ],
        },
        select: {
          id: true,
          externalNumber: true,
          status: true,
          createdAt: true,
          phoneNormalized: true,
          customerPhone: true,
        },
        orderBy: { createdAt: 'desc' },
      })
      for (const row of existing) {
        const phone = this.phoneKey(row.phoneNormalized, row.customerPhone)
        if (!phone || !phones.includes(phone)) continue
        const list = existingByPhone.get(phone) ?? []
        list.push({
          id: row.id,
          externalNumber: row.externalNumber,
          status: row.status,
          createdAt: row.createdAt,
        })
        existingByPhone.set(phone, list)
      }
      const blocked = await this.prisma.confirmationAttempt.findMany({
        where: {
          tenantId,
          outcome: 'do_not_call',
          undoneAt: null,
          order: {
            OR: [
              { phoneNormalized: { in: phones } },
              {
                phoneNormalized: null,
                OR: local8.map((d) => ({ customerPhone: { endsWith: d } })),
              },
            ],
          },
        },
        select: { order: { select: { phoneNormalized: true, customerPhone: true } } },
      })
      for (const row of blocked) {
        const phone = this.phoneKey(row.order.phoneNormalized, row.order.customerPhone)
        if (phone) blacklist.add(phone)
      }
    }
    return classifyLeadRows(rows, existingByPhone, blacklist)
  }

  private async runBatch(
    tenantId: string,
    actorUserId: string,
    batchId: string,
    rows: LeadPreviewRow[],
    counts: BatchCounts,
  ) {
    if (this.running.has(batchId)) return
    this.running.add(batchId)
    try {
      const batch = await this.prisma.leadImportBatch.findFirstOrThrow({ where: { id: batchId, tenantId } })
      const channel = await this.salesChannels.resolveForManualOrder(this.prisma, tenantId, null, batch.boutiqueId)
      const stageId = await firstEnabledStageId(this.prisma, tenantId, OrderStatus.PENDING)
      const catalog = await this.loadCatalog(tenantId)
      let imported = counts.imported ?? 0
      let processed = 0
      for (const row of rows) {
        processed += 1
        try {
          const created = await this.createLeadOrder({
            tenantId,
            actorUserId,
            batchId,
            boutiqueId: channel.boutiqueId,
            salesChannelId: channel.salesChannelId,
            stageId,
            label: batch.label,
            queuePriority: counts.queuePriority,
            defaultProduct: counts.defaultProduct,
            row,
            catalog,
          })
          if (created) {
            imported += 1
            this.ordersEvents.notifyCreated(tenantId, created, { status: 'PENDING', isCod: true })
            this.queueEvents.notifyOrderAvailable(tenantId, { orderId: created, reason: 'created' })
          }
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            // Same phone already created in this batch (idempotent retry).
          } else {
            this.logger.warn(`lead ${row.phone}: ${err instanceof Error ? err.message : String(err)}`)
          }
        }
        if (processed % 25 === 0 || processed === rows.length) {
          await this.prisma.leadImportBatch.update({
            where: { id: batchId },
            data: {
              counts: {
                ...counts,
                status: 'running',
                imported,
                processed,
                total: rows.length,
                pendingRows: rows,
              } as unknown as Prisma.InputJsonValue,
            },
          })
        }
      }
      await this.prisma.leadImportBatch.update({
        where: { id: batchId },
        data: {
          counts: {
            ...counts,
            status: 'done',
            imported,
            processed: rows.length,
            total: rows.length,
            pendingRows: undefined,
          } as unknown as Prisma.InputJsonValue,
        },
      })
      await this.activity.record({
        tenantId,
        action: 'order.lead_import',
        actorUserId,
        entityType: 'LeadImportBatch',
        entityId: batchId,
        entityRef: batch.label,
        description: `Import leads « ${batch.label} » : ${imported} créé(s)`,
        metadata: { imported, total: rows.length },
      })
    } catch (err) {
      await this.prisma.leadImportBatch.update({
        where: { id: batchId },
        data: {
          counts: { ...counts, status: 'failed' } as unknown as Prisma.InputJsonValue,
        },
      })
      throw err
    } finally {
      this.running.delete(batchId)
    }
  }

  private async loadCatalog(tenantId: string) {
    const variants = await this.prisma.variant.findMany({
      where: { tenantId },
      select: {
        id: true,
        sku: true,
        title: true,
        price: true,
        imageUrl: true,
        requiresShipping: true,
        product: { select: { id: true, title: true, imageUrl: true } },
      },
    })
    return variants
  }

  private resolveProduct(
    catalog: Awaited<ReturnType<LeadImportService['loadCatalog']>>,
    query: string | null,
  ): StoredOrderLine[] {
    if (!query) return []
    const q = query.trim().toLowerCase()
    const bySku = catalog.find((v) => (v.sku ?? '').trim().toLowerCase() === q)
    const byName =
      bySku ??
      catalog.find((v) => v.product.title.trim().toLowerCase() === q) ??
      catalog.find((v) => `${v.product.title} ${v.title ?? ''}`.trim().toLowerCase() === q)
    if (!byName) {
      return [
        {
          title: query.trim(),
          quantity: 1,
          unitPrice: 0,
          mappingStatus: 'UNMAPPED',
          lineType: 'PRODUCT',
        },
      ]
    }
    const catalogTitle = byName.product.title + (byName.title ? ` — ${byName.title}` : '')
    return [
      {
        title: catalogTitle,
        variantTitle: byName.title || undefined,
        quantity: 1,
        unitPrice: Number(byName.price ?? 0) || 0,
        sku: byName.sku ?? undefined,
        variantId: byName.id,
        mappingStatus: 'MAPPED',
        lineType: 'PRODUCT',
        requiresShipping: byName.requiresShipping,
        imageUrl: byName.imageUrl || byName.product.imageUrl || undefined,
      },
    ]
  }

  private async createLeadOrder(args: {
    tenantId: string
    actorUserId: string
    batchId: string
    boutiqueId: string
    salesChannelId: string
    stageId: string | null
    label: string
    queuePriority: LeadQueuePriority
    defaultProduct: string | null
    row: LeadPreviewRow
    catalog: Awaited<ReturnType<LeadImportService['loadCatalog']>>
  }): Promise<string | null> {
    const phone = args.row.phone
    if (!phone) return null
    const existing = await this.prisma.order.findFirst({
      where: { tenantId: args.tenantId, leadImportBatchId: args.batchId, phoneNormalized: phone },
      select: { id: true },
    })
    if (existing) return null
    const name = args.row.name.trim() || 'Lead'
    const productQuery = args.row.product || args.defaultProduct
    const lines = this.resolveProduct(args.catalog, productQuery)
    const linesNet = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0)
    const snapshot = { name, note: args.row.note, lines }
    const created = await this.prisma.$transaction(async (tx) => {
      const settings = await tx.tenantInventorySettings.upsert({
        where: { tenantId: args.tenantId },
        create: { tenantId: args.tenantId, manualOrderSeq: 1 },
        update: { manualOrderSeq: { increment: 1 } },
        select: { manualOrderSeq: true, manualOrderShippingFee: true },
      })
      const storeFee = (
        await tx.boutique.findFirst({
          where: { id: args.boutiqueId, tenantId: args.tenantId },
          select: { shippingFeeOverride: true },
        })
      )?.shippingFeeOverride
      const shippingFee = Number(storeFee ?? settings.manualOrderShippingFee ?? 7)
      const total = Math.round((linesNet + shippingFee) * 1000) / 1000
      const row = await tx.order.create({
        data: {
          tenantId: args.tenantId,
          boutiqueId: args.boutiqueId,
          salesChannelId: args.salesChannelId,
          source: 'lead_import',
          externalNumber: `#M${settings.manualOrderSeq}`,
          status: OrderStatus.PENDING,
          stageId: args.stageId,
          currency: 'TND',
          total: new Prisma.Decimal(total),
          shippingFee: new Prisma.Decimal(shippingFee),
          isCod: true,
          paymentMethod: 'COD',
          customerName: name,
          customerPhone: phone,
          phoneNormalized: phoneNormalizedOf(phone),
          shippingCity: '',
          shippingAddress: '',
          internalNote: args.row.note,
          lines: lines as unknown as Prisma.InputJsonValue,
          originalLines: lines as unknown as Prisma.InputJsonValue,
          isLead: true,
          leadImportBatchId: args.batchId,
          manualPriority: LEAD_QUEUE_PRIORITY[args.queuePriority],
          raw: { leadImport: snapshot } as unknown as Prisma.InputJsonValue,
        },
        select: { id: true },
      })
      await tx.orderStatusHistory.create({
        data: {
          orderId: row.id,
          fromStatus: null,
          toStatus: OrderStatus.PENDING,
          actorUserId: args.actorUserId,
          ...storedReason('manualCreation'),
        },
      })
      await appendOrderEvents(tx, [
        {
          type: 'order.created',
          tenantId: args.tenantId,
          orderId: row.id,
          fromStatus: null,
          toStatus: OrderStatus.PENDING,
          fromStageId: null,
          toStageId: args.stageId,
          actor: { kind: 'user', userId: args.actorUserId },
          source: 'lead_import',
          snapshot: {
            amount: String(total),
            governorate: null,
            sourceStore: 'lead_import',
            productIds: productIdsFromLines(lines),
          },
        },
      ])
      return row.id
    })
    return created
  }
}
