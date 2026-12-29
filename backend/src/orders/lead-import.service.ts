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
import { PrismaService } from '../prisma/prisma.service'
import { SalesChannelsService } from '../sales-channels/sales-channels.service'
import { randomUUID } from 'crypto'

import { orderEventRows, productIdsFromLines } from './order-domain-events'
import { firstEnabledStageId } from './order-stages'
import { OrdersEventsService } from './orders-events.service'
import { leadImportLines, leadImportProductQuery, leadPhoneBlocksImport } from './lead-import-dedupe'
import {
  classifyLeadRows,
  LEAD_IMPORT_MAX,
  leadPhoneKey,
  leadPhoneLocal8,
  previewCounts,
  rowsToImport,
  type ExistingPhoneHit,
  type LeadImportRowInput,
  type LeadPreviewRow,
} from './lead-import-classify'
import { LEAD_QUEUE_PRIORITY, type LeadQueuePriority } from './lead-import-kpi'
import { isUntouchedLead } from './lead-import-untouched'
import {
  IMPORT_CANCELLED_TAG,
  LEAD_IMPORT_RESTORE_MS,
  importCancelOf,
  isImportCancelled,
  liveOrderWhere,
  withImportCancel,
  withoutImportCancel,
} from './order-live'
import { memberDisplayName } from './order-origin'

export const LEAD_IMPORT_CHUNK = 100
export const LEAD_IMPORT_CANCEL_MS = 10 * 60 * 1000

export type LeadImportErrorRow = {
  phone: string
  name: string
  product: string | null
  note: string | null
  reason: string
}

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
  inputTotal: number
  skipped: number
  skippedDuplicates: number
  failed: number
  cancelledUntouched?: number
  pendingRows?: LeadPreviewRow[]
  errorRows?: LeadImportErrorRow[]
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

    const skippedDuplicates = body.importDuplicates === true ? 0 : counts.fileDuplicate + counts.existingDuplicate
    const batchCounts: BatchCounts = {
      status: 'running',
      queuePriority,
      importDuplicates: body.importDuplicates === true,
      defaultProduct: String(body.defaultProduct ?? '').trim() || null,
      ...counts,
      imported: 0,
      processed: 0,
      total: toCreate.length,
      inputTotal: parsed.length,
      skipped: parsed.length - toCreate.length,
      skippedDuplicates,
      failed: 0,
      pendingRows: toCreate,
      errorRows: [],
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

  async getBatch(
    tenantId: string,
    id: string,
    actor?: { userId: string; role: MembershipRole | string | null | undefined },
  ) {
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
    const [enriched] = await this.enrichBatches(tenantId, [batch], actor)
    return enriched
  }

  async listBatches(
    tenantId: string,
    actor?: { userId: string; role: MembershipRole | string | null | undefined },
  ) {
    const rows = await this.prisma.leadImportBatch.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { boutique: { select: { id: true, name: true } } },
    })
    return this.enrichBatches(tenantId, rows, actor)
  }

  async retryErrors(tenantId: string, actorUserId: string, batchId: string) {
    const batch = await this.prisma.leadImportBatch.findFirst({ where: { id: batchId, tenantId } })
    if (!batch) throw new NotFoundException(apiMessage('leads.batchNotFound'))
    const counts = (batch.counts ?? {}) as BatchCounts
    const errorRows = counts.errorRows ?? []
    if (!errorRows.length) throw new BadRequestException(apiMessage('leads.noErrorsToRetry'))
    const pendingRows: LeadPreviewRow[] = errorRows.map((row, index) => ({
      index,
      phoneRaw: row.phone,
      phone: leadPhoneKey(row.phone),
      name: row.name,
      product: row.product,
      note: row.note,
      bucket: 'valid',
      existingOrderId: null,
      existingExternalNumber: null,
    }))
    const next: BatchCounts = {
      ...counts,
      status: 'running',
      processed: 0,
      total: pendingRows.length,
      failed: 0,
      pendingRows,
      errorRows: [],
    }
    await this.prisma.leadImportBatch.update({
      where: { id: batchId },
      data: { counts: next as unknown as Prisma.InputJsonValue },
    })
    void this.runBatch(tenantId, actorUserId, batchId, pendingRows, next).catch((err) => {
      this.logger.error(`lead import retry ${batchId}: ${err instanceof Error ? err.message : String(err)}`)
    })
    return { id: batchId, counts: this.publicCounts(next) }
  }

  assertCanUndo(
    role: MembershipRole | string | null | undefined,
    actorUserId: string,
    createdBy: string,
  ) {
    if (role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN) return
    if (actorUserId && actorUserId === createdBy) return
    throw new ForbiddenException(apiMessage('leads.undoForbidden'))
  }

  async cancelUntouched(
    tenantId: string,
    actorUserId: string,
    batchId: string,
    role?: MembershipRole | string | null,
  ) {
    const batch = await this.prisma.leadImportBatch.findFirst({ where: { id: batchId, tenantId } })
    if (!batch) throw new NotFoundException(apiMessage('leads.batchNotFound'))
    this.assertCanUndo(role, actorUserId, batch.createdBy)
    const orders = await this.prisma.order.findMany({
      where: { tenantId, leadImportBatchId: batchId, isLead: true, ...liveOrderWhere() },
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
        tags: true,
        _count: { select: { confirmationAttempts: true } },
      },
    })
    const removable = orders.filter((o) => isUntouchedLead(o, o._count.confirmationAttempts))
    const now = new Date()
    if (removable.length) {
      await this.prisma.$interactiveTransaction(async (tx) => {
        for (const o of removable) {
          const tags = o.tags.includes(IMPORT_CANCELLED_TAG) ? o.tags : [...o.tags, IMPORT_CANCELLED_TAG]
          await tx.order.update({
            where: { id: o.id },
            data: { tags, raw: withImportCancel(o.raw, now) },
          })
          await tx.orderStatusHistory.create({
            data: {
              orderId: o.id,
              fromStatus: o.status,
              toStatus: o.status,
              actorUserId,
              reason: 'import annulé',
              reasonParams: { changeSource: 'bulk', rule: 'import_cancelled' },
              enteredAt: now,
              exitedAt: now,
            },
          })
        }
      })
      for (const o of removable) this.ordersEvents.notifyDeleted(tenantId, o.id)
      this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'eligible' })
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
      description: `Annulation import leads « ${batch.label} » : ${removable.length} lead(s) jamais appelé(s) ni modifié(s) masqué(s)`,
      metadata: { removed: removable.length, kept: orders.length - removable.length },
    })
    return { removed: removable.length, kept: orders.length - removable.length }
  }

  async restoreCancelled(
    tenantId: string,
    actorUserId: string,
    batchId: string,
    role?: MembershipRole | string | null,
  ) {
    const batch = await this.prisma.leadImportBatch.findFirst({ where: { id: batchId, tenantId } })
    if (!batch) throw new NotFoundException(apiMessage('leads.batchNotFound'))
    this.assertCanUndo(role, actorUserId, batch.createdBy)
    const hidden = await this.prisma.order.findMany({
      where: { tenantId, leadImportBatchId: batchId, tags: { has: IMPORT_CANCELLED_TAG } },
      select: { id: true, status: true, tags: true, raw: true },
    })
    const cutoff = Date.now() - LEAD_IMPORT_RESTORE_MS
    const restorable = hidden.filter((o) => {
      const meta = importCancelOf(o.raw)
      const at = meta ? new Date(meta.at).getTime() : 0
      return at >= cutoff
    })
    if (!restorable.length) throw new BadRequestException(apiMessage('leads.restoreExpired'))
    await this.prisma.$interactiveTransaction(async (tx) => {
      for (const o of restorable) {
        await tx.order.update({
          where: { id: o.id },
          data: {
            tags: o.tags.filter((tag) => tag !== IMPORT_CANCELLED_TAG),
            raw: withoutImportCancel(o.raw),
          },
        })
        await tx.orderStatusHistory.create({
          data: {
            orderId: o.id,
            fromStatus: o.status,
            toStatus: o.status,
            actorUserId,
            reason: 'import restauré',
            reasonParams: { changeSource: 'bulk', rule: 'import_restored' },
          },
        })
      }
    })
    this.ordersEvents.notifyCreatedMany(tenantId, restorable.length, { status: 'PENDING', isCod: true })
    this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'created' })
    await this.activity.record({
      tenantId,
      action: 'order.lead_import_restored',
      actorUserId,
      entityType: 'LeadImportBatch',
      entityId: batchId,
      entityRef: batch.label,
      description: `Restauration import leads « ${batch.label} » : ${restorable.length} lead(s)`,
      metadata: { restored: restorable.length },
    })
    return { restored: restorable.length }
  }

  async purgeExpiredCancelled(tenantId?: string) {
    const cutoff = new Date(Date.now() - LEAD_IMPORT_RESTORE_MS)
    const hidden = await this.prisma.order.findMany({
      where: {
        ...(tenantId ? { tenantId } : {}),
        tags: { has: IMPORT_CANCELLED_TAG },
      },
      select: { id: true, tenantId: true, raw: true, updatedAt: true },
      take: 5000,
    })
    const expired = hidden.filter((o) => {
      const meta = importCancelOf(o.raw)
      const at = meta ? new Date(meta.at) : o.updatedAt
      return at < cutoff
    })
    if (!expired.length) return { purged: 0 }
    await this.prisma.order.deleteMany({ where: { id: { in: expired.map((o) => o.id) } } })
    return { purged: expired.length }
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
          where: { tenantId, leadImportBatchId: { in: ids }, ...liveOrderWhere() },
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

  private async enrichBatches(
    tenantId: string,
    rows: Array<{
      id: string
      label: string
      createdAt: Date
      createdBy: string
      boutiqueId: string
      boutique: { id: string; name: string }
      counts: Prisma.JsonValue
    }>,
    actor?: { userId: string; role: MembershipRole | string | null | undefined },
  ) {
    const ids = rows.map((r) => r.id)
    const orders = ids.length
      ? await this.prisma.order.findMany({
          where: { tenantId, leadImportBatchId: { in: ids } },
          select: {
            id: true,
            leadImportBatchId: true,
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
            tags: true,
            _count: { select: { confirmationAttempts: true } },
          },
        })
      : []
    const creatorIds = [...new Set(rows.map((r) => r.createdBy).filter(Boolean))]
    const creators = creatorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: creatorIds } },
          select: { id: true, fullName: true, email: true },
        })
      : []
    const creatorName = new Map(creators.map((u) => [u.id, memberDisplayName(u)]))
    const byBatch = new Map<string, typeof orders>()
    for (const o of orders) {
      const key = o.leadImportBatchId!
      const list = byBatch.get(key) ?? []
      list.push(o)
      byBatch.set(key, list)
    }
    const restoreCutoff = Date.now() - LEAD_IMPORT_RESTORE_MS
    return rows.map((row) => {
      const batchOrders = byBatch.get(row.id) ?? []
      const live = batchOrders.filter((o) => !isImportCancelled(o.tags))
      const hidden = batchOrders.filter((o) => isImportCancelled(o.tags))
      const restorable = hidden.filter((o) => {
        const meta = importCancelOf(o.raw)
        const at = meta ? new Date(meta.at).getTime() : 0
        return at >= restoreCutoff
      })
      const untouched = live.filter((o) => isUntouchedLead(o, o._count.confirmationAttempts)).length
      const called = live.length - untouched
      const canAct =
        !actor ||
        actor.role === MembershipRole.OWNER ||
        actor.role === MembershipRole.TENANT_ADMIN ||
        actor.userId === row.createdBy
      return {
        ...row,
        createdAt: row.createdAt.toISOString(),
        createdByName: creatorName.get(row.createdBy) ?? null,
        created: live.length,
        called,
        untouched,
        cancelled: hidden.length,
        restorable: restorable.length,
        canUndo: canAct && untouched > 0,
        canRestore: canAct && restorable.length > 0,
        counts: this.publicCounts((row.counts ?? {}) as BatchCounts),
      }
    })
  }

  private publicCounts(counts: BatchCounts) {
    const { pendingRows: _pending, ...rest } = counts
    const imported = rest.imported ?? 0
    const failed = rest.failed ?? 0
    const inputTotal = rest.inputTotal ?? rest.total ?? 0
    const skipped = rest.skipped ?? Math.max(0, inputTotal - imported - failed)
    return { ...rest, imported, failed, inputTotal, skipped }
  }

  private parseRows(rows: LeadImportRowInput[]): LeadImportRowInput[] {
    if (!Array.isArray(rows)) throw new BadRequestException(apiMessage('leads.rowsRequired'))
    if (rows.length === 0) throw new BadRequestException(apiMessage('leads.rowsRequired'))
    if (rows.length > LEAD_IMPORT_MAX) throw new BadRequestException(apiMessage('leads.tooMany', { max: LEAD_IMPORT_MAX }))
    return rows
  }

  private phoneLookupWhere(phones: string[]) {
    const local8 = [...new Set(phones.map((p) => leadPhoneLocal8(p)).filter((d): d is string => Boolean(d)))]
    return {
      OR: [
        { phoneNormalized: { in: phones } },
        ...(local8.length
          ? [
              { phoneNormalized: { in: local8 } },
              ...local8.flatMap((digits) => [
                { phoneNormalized: { endsWith: digits } },
                { customerPhone: { endsWith: digits } },
              ]),
            ]
          : []),
      ],
    }
  }

  private async classify(tenantId: string, rows: LeadImportRowInput[]): Promise<LeadPreviewRow[]> {
    const phones = [
      ...new Set(rows.map((r) => leadPhoneKey(String(r.phone ?? ''))).filter((p): p is string => Boolean(p))),
    ]
    const existingByPhone = new Map<string, ExistingPhoneHit[]>()
    const blacklist = new Set<string>()
    if (phones.length) {
      const existing = await this.prisma.order.findMany({
        where: {
          tenantId,
          ...liveOrderWhere(),
          ...this.phoneLookupWhere(phones),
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
        const phone = leadPhoneKey(row.phoneNormalized) || leadPhoneKey(row.customerPhone)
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
            order: { ...liveOrderWhere(), ...this.phoneLookupWhere(phones) },
        },
        select: { order: { select: { phoneNormalized: true, customerPhone: true } } },
      })
      for (const row of blocked) {
        const phone = leadPhoneKey(row.order.phoneNormalized) || leadPhoneKey(row.order.customerPhone)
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
      let processed = Math.min(counts.processed ?? 0, rows.length)
      const errorRows: LeadImportErrorRow[] = [...(counts.errorRows ?? [])]
      for (let offset = processed; offset < rows.length; offset += LEAD_IMPORT_CHUNK) {
        const chunk = rows.slice(offset, offset + LEAD_IMPORT_CHUNK)
        try {
          const created = await this.createLeadChunk({
            tenantId,
            actorUserId,
            batchId,
            boutiqueId: channel.boutiqueId,
            salesChannelId: channel.salesChannelId,
            stageId,
            queuePriority: counts.queuePriority,
            defaultProduct: counts.defaultProduct,
            importDuplicates: counts.importDuplicates,
            rows: chunk,
            catalog,
          })
          imported += created
          if (created > 0) {
            this.ordersEvents.notifyCreatedMany(tenantId, created, { status: 'PENDING', isCod: true })
            this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'created' })
          }
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err)
          this.logger.warn(`lead import chunk ${batchId}: ${reason}`)
          for (const row of chunk) {
            errorRows.push({
              phone: row.phone ?? row.phoneRaw,
              name: row.name,
              product: row.product,
              note: row.note,
              reason,
            })
          }
        }
        processed += chunk.length
        await this.prisma.leadImportBatch.update({
          where: { id: batchId },
          data: {
            counts: {
              ...counts,
              status: 'running',
              imported,
              processed,
              total: rows.length,
              failed: errorRows.length,
              errorRows,
              pendingRows: rows,
            } as unknown as Prisma.InputJsonValue,
          },
        })
      }
      const inputTotal = counts.inputTotal ?? rows.length
      const failed = errorRows.length
      const skipped = Math.max(0, inputTotal - imported - failed)
      const status = failed > 0 ? 'failed' : 'done'
      await this.prisma.leadImportBatch.update({
        where: { id: batchId },
        data: {
          counts: {
            ...counts,
            status,
            imported,
            processed: rows.length,
            total: rows.length,
            inputTotal,
            skipped,
            failed,
            errorRows,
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
        metadata: { imported, skipped, failed, total: inputTotal },
      })
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      const processed = Math.min(counts.processed ?? 0, rows.length)
      const errorRows: LeadImportErrorRow[] = [
        ...(counts.errorRows ?? []),
        ...rows.slice(processed).map((row) => ({
          phone: row.phone ?? row.phoneRaw,
          name: row.name,
          product: row.product,
          note: row.note,
          reason,
        })),
      ]
      const imported = counts.imported ?? 0
      const inputTotal = counts.inputTotal ?? rows.length
      await this.prisma.leadImportBatch.update({
        where: { id: batchId },
        data: {
          counts: {
            ...counts,
            status: 'failed',
            imported,
            failed: errorRows.length,
            skipped: Math.max(0, inputTotal - imported - errorRows.length),
            errorRows,
            pendingRows: rows,
          } as unknown as Prisma.InputJsonValue,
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

  private async createLeadChunk(args: {
    tenantId: string
    actorUserId: string
    batchId: string
    boutiqueId: string
    salesChannelId: string
    stageId: string | null
    queuePriority: LeadQueuePriority
    defaultProduct: string | null
    importDuplicates: boolean
    rows: LeadPreviewRow[]
    catalog: Awaited<ReturnType<LeadImportService['loadCatalog']>>
  }): Promise<number> {
    const prepared = args.rows
      .map((row) => {
        const phone = row.phone
        if (!phone) return null
        const phoneNormalized = leadPhoneKey(phone) ?? phone
        const name = row.name.trim() || 'Lead'
        const productQuery = leadImportProductQuery(row.product, args.defaultProduct)
        const lines = leadImportLines(args.catalog, productQuery)
        const linesNet = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0)
        return { row, phone, phoneNormalized, name, lines, linesNet }
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
    if (!prepared.length) return 0

    return this.prisma.$interactiveTransaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`lead-batch:${args.batchId}`}, 0))`
      const phones = [...new Set(prepared.map((row) => row.phoneNormalized))]
      const [sameBatch, existing, blocked] = await Promise.all([
        tx.order.findMany({
          where: {
            tenantId: args.tenantId,
            leadImportBatchId: args.batchId,
            phoneNormalized: { in: phones },
            ...liveOrderWhere(),
          },
          select: { phoneNormalized: true },
        }),
        tx.order.findMany({
          where: {
            tenantId: args.tenantId,
            ...liveOrderWhere(),
            ...this.phoneLookupWhere(phones),
          },
          select: { phoneNormalized: true, customerPhone: true, status: true, createdAt: true },
        }),
        tx.confirmationAttempt.findMany({
          where: {
            tenantId: args.tenantId,
            outcome: 'do_not_call',
            undoneAt: null,
            order: { ...liveOrderWhere(), ...this.phoneLookupWhere(phones) },
          },
          select: { order: { select: { phoneNormalized: true } } },
        }),
      ])
      const inBatch = new Set(sameBatch.map((row) => row.phoneNormalized).filter(Boolean) as string[])
      const blacklist = new Set(
        blocked
          .map((row) => leadPhoneKey(row.order.phoneNormalized))
          .filter((phone): phone is string => Boolean(phone)),
      )
      const hitsByPhone = new Map<string, Array<{ status: string; createdAt: Date }>>()
      for (const hit of existing) {
        const phone = leadPhoneKey(hit.phoneNormalized) || leadPhoneKey(hit.customerPhone)
        if (!phone) continue
        const list = hitsByPhone.get(phone) ?? []
        list.push({ status: hit.status, createdAt: hit.createdAt })
        hitsByPhone.set(phone, list)
      }

      const seen = new Set<string>()
      const toCreate = prepared.filter((row) => {
        if (inBatch.has(row.phoneNormalized) || seen.has(row.phoneNormalized)) return false
        seen.add(row.phoneNormalized)
        if (blacklist.has(row.phoneNormalized)) return false
        if (!args.importDuplicates && leadPhoneBlocksImport(hitsByPhone.get(row.phoneNormalized) ?? [], false)) {
          return false
        }
        return true
      })
      if (!toCreate.length) return 0

      await tx.tenantInventorySettings.upsert({
        where: { tenantId: args.tenantId },
        create: { tenantId: args.tenantId, manualOrderSeq: 0 },
        update: {},
      })
      const reserved = await tx.$queryRaw<Array<{ manualOrderSeq: number; manualOrderShippingFee: Prisma.Decimal }>>`
        UPDATE "TenantInventorySettings"
        SET "manualOrderSeq" = "manualOrderSeq" + ${toCreate.length}
        WHERE "tenantId" = ${args.tenantId}
        RETURNING "manualOrderSeq", "manualOrderShippingFee"
      `
      const lastSeq = reserved[0]?.manualOrderSeq ?? toCreate.length
      const firstSeq = lastSeq - toCreate.length + 1
      const storeFee = (
        await tx.boutique.findFirst({
          where: { id: args.boutiqueId, tenantId: args.tenantId },
          select: { shippingFeeOverride: true },
        })
      )?.shippingFeeOverride
      const shippingFee = Number(storeFee ?? reserved[0]?.manualOrderShippingFee ?? 7)
      const reason = storedReason('manualCreation')
      const orders = toCreate.map((item, index) => {
        const id = randomUUID()
        const total = Math.round((item.linesNet + shippingFee) * 1000) / 1000
        return {
          id,
          tenantId: args.tenantId,
          boutiqueId: args.boutiqueId,
          salesChannelId: args.salesChannelId,
          source: 'lead_import',
          externalNumber: `#M${firstSeq + index}`,
          status: OrderStatus.PENDING,
          stageId: args.stageId,
          currency: 'TND',
          total: new Prisma.Decimal(total),
          shippingFee: new Prisma.Decimal(shippingFee),
          isCod: true,
          paymentMethod: 'COD',
          customerName: item.name,
          customerPhone: item.phone,
          phoneNormalized: item.phoneNormalized,
          shippingCity: '',
          shippingAddress: '',
          internalNote: item.row.note,
          lines: item.lines as unknown as Prisma.InputJsonValue,
          originalLines: item.lines as unknown as Prisma.InputJsonValue,
          isLead: true,
          leadImportBatchId: args.batchId,
          manualPriority: LEAD_QUEUE_PRIORITY[args.queuePriority],
          raw: { leadImport: { name: item.name, note: item.row.note, lines: item.lines } } as unknown as Prisma.InputJsonValue,
          totalNumber: total,
          productIds: productIdsFromLines(item.lines),
        }
      })

      await tx.order.createMany({
        data: orders.map(({ totalNumber: _t, productIds: _p, ...row }) => row),
        skipDuplicates: true,
      })
      const created = await tx.order.findMany({
        where: { tenantId: args.tenantId, id: { in: orders.map((row) => row.id) } },
        select: { id: true },
      })
      const createdIds = new Set(created.map((row) => row.id))
      const kept = orders.filter((row) => createdIds.has(row.id))
      if (!kept.length) return 0
      await tx.orderStatusHistory.createMany({
        data: kept.map((row) => ({
          orderId: row.id,
          fromStatus: null,
          toStatus: OrderStatus.PENDING,
          actorUserId: args.actorUserId,
          reason: reason.reason,
          reasonCode: reason.reasonCode,
          reasonParams: { changeSource: 'bulk' },
        })),
      })
      await tx.orderEvent.createMany({
        data: orderEventRows(
          kept.map((row) => ({
            type: 'order.created',
            tenantId: args.tenantId,
            orderId: row.id,
            fromStatus: null,
            toStatus: OrderStatus.PENDING,
            fromStageId: null,
            toStageId: args.stageId,
            actor: { kind: 'user' as const, userId: args.actorUserId },
            source: 'lead_import',
            snapshot: {
              amount: String(row.totalNumber),
              governorate: null,
              sourceStore: 'lead_import',
              productIds: row.productIds,
            },
          })),
        ),
      })
      return kept.length
    })
  }
}
