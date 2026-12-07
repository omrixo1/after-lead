import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import {
  AuditActorType,
  AuditResult,
  AuditSource,
  MembershipRole,
  Prisma,
} from '@prisma/client'
import { randomBytes } from 'crypto'

import { PrismaService } from '../prisma/prisma.service'
import { categoryForAction } from './activity-actions'
import { computeRowHash, GENESIS_HASH } from './activity-hash'
import {
  maskChanges,
  shortUserAgent,
  truncateIp,
  type ChangeEntry,
} from './activity-masking'

export type ActivityWriteInput = {
  tenantId: string
  action: string
  actorType?: AuditActorType
  actorUserId?: string | null
  actorName?: string | null
  actorRole?: string | null
  entityType?: string | null
  entityId?: string | null
  entityRef?: string | null
  summaryKey?: string | null
  summaryParams?: Prisma.InputJsonValue
  changes?: Record<string, ChangeEntry> | null
  metadata?: Prisma.InputJsonValue
  correlationId?: string | null
  requestId?: string | null
  source?: AuditSource | null
  result?: AuditResult
  category?: string | null
  ip?: string | null
  userAgent?: string | null
  method?: string
  path?: string
  description?: string
  /** Instant (défaut now). */
  occurredAt?: Date
}

export type ActivityListQuery = {
  cursor?: string | null
  take?: number
  /** Page 1-based (prioritaire sur cursor pour la pagination solide). */
  page?: number
  q?: string
  from?: string
  to?: string
  actorIds?: string[]
  actorTypes?: AuditActorType[]
  categories?: string[]
  actions?: string[]
  result?: AuditResult
  entityType?: string
  entityId?: string
  correlationId?: string
  requestId?: string
  /** AGENT: forcer filtre sur soi. */
  onlyActorUserId?: string | null
  /** Masquer finance si pas d’accès. */
  hideFinance?: boolean
  /** Boutiques autorisées (restreint les événements Order aux commandes de ces boutiques). */
  allowedBoutiqueIds?: string[]
  revealPii?: boolean
}

@Injectable()
export class ActivityLogService {
  private readonly logger = new Logger(ActivityLogService.name)

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Écriture append-only + hash chain.
   * À appeler DANS la même transaction Prisma que le changement métier.
   */
  async append(
    tx: Prisma.TransactionClient | PrismaService,
    input: ActivityWriteInput,
  ): Promise<{ id: string; rowHash: string }> {
    const id = `al_${randomBytes(12).toString('hex')}`
    const occurredAt = input.occurredAt ?? new Date()
    const actorType = input.actorType ?? AuditActorType.USER
    const result = input.result ?? AuditResult.SUCCESS
    const category = input.category ?? categoryForAction(input.action)
    const changes = maskChanges(input.changes ?? null, { revealPii: false })
    const ip = truncateIp(input.ip)
    const userAgent = shortUserAgent(input.userAgent)

    await tx.tenantAuditChain.upsert({
      where: { tenantId: input.tenantId },
      create: {
        tenantId: input.tenantId,
        lastHash: GENESIS_HASH,
        lastId: null,
        updatedAt: new Date(),
      },
      update: {},
    })

    const tip = await tx.tenantAuditChain.findUnique({
      where: { tenantId: input.tenantId },
    })
    const prevHash = tip?.lastHash || GENESIS_HASH

    const rowHash = computeRowHash(prevHash, {
      id,
      tenantId: input.tenantId,
      occurredAt: occurredAt.toISOString(),
      action: input.action,
      actorType,
      actorId: input.actorUserId ?? null,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      result,
    })

    await tx.auditLog.create({
      data: {
        id,
        tenantId: input.tenantId,
        userId: input.actorUserId ?? undefined,
        actorUserId: input.actorUserId ?? undefined,
        actorType,
        actorName: input.actorName ?? undefined,
        actorRole: input.actorRole ?? undefined,
        action: input.action,
        description: input.description ?? input.action,
        method: input.method ?? '',
        path: input.path ?? '',
        entityType: input.entityType ?? undefined,
        entityId: input.entityId ?? undefined,
        entityRef: input.entityRef ?? undefined,
        targetType: input.entityType ?? undefined,
        targetId: input.entityId ?? undefined,
        summaryKey: input.summaryKey ?? `activity.action.${input.action}`,
        summaryParams: input.summaryParams ?? undefined,
        changes: (changes ?? undefined) as Prisma.InputJsonValue | undefined,
        metadata: input.metadata ?? undefined,
        correlationId: input.correlationId ?? undefined,
        requestId: input.requestId ?? undefined,
        source: input.source ?? undefined,
        result,
        category,
        ip: ip ?? undefined,
        userAgent: userAgent ?? undefined,
        occurredAt,
        prevHash,
        rowHash,
        createdAt: occurredAt,
      },
    })

    await tx.tenantAuditChain.update({
      where: { tenantId: input.tenantId },
      data: { lastHash: rowHash, lastId: id, updatedAt: new Date() },
    })

    return { id, rowHash }
  }

  /** Raccourci hors transaction (création d’une tx dédiée). */
  async record(input: ActivityWriteInput) {
    return this.prisma.$transaction((tx) => this.append(tx, input))
  }

  async list(tenantId: string, query: ActivityListQuery) {
    const take = Math.min(Math.max(query.take ?? 50, 1), 100)
    const page = Math.max(1, Math.floor(query.page ?? 1))
    const useOffset = query.page != null || !query.cursor
    const occurredAt: Prisma.DateTimeFilter = {}
    if (query.from) occurredAt.gte = new Date(query.from)
    if (query.to) occurredAt.lte = new Date(query.to)

    const and: Prisma.AuditLogWhereInput[] = [{ tenantId }]
    if (query.from || query.to) and.push({ occurredAt })
    if (query.onlyActorUserId) and.push({ actorUserId: query.onlyActorUserId })
    if (query.actorIds?.length) and.push({ actorUserId: { in: query.actorIds } })
    if (query.actorTypes?.length) and.push({ actorType: { in: query.actorTypes } })
    if (query.categories?.length) and.push({ category: { in: query.categories } })
    if (query.actions?.length) and.push({ action: { in: query.actions } })
    if (query.result) and.push({ result: query.result })
    if (query.entityType) and.push({ entityType: query.entityType })
    if (query.entityId) and.push({ entityId: query.entityId })
    if (query.correlationId) and.push({ correlationId: query.correlationId })
    if (query.requestId) and.push({ requestId: query.requestId })
    if (query.hideFinance) {
      and.push({ OR: [{ category: { not: 'finance' } }, { category: null }] })
    }
    if (query.allowedBoutiqueIds) {
      if (!query.allowedBoutiqueIds.length) {
        and.push({ OR: [{ entityType: null }, { entityType: { not: 'Order' } }] })
      } else {
        const allowedOrders = await this.prisma.order.findMany({
          where: { tenantId, boutiqueId: { in: query.allowedBoutiqueIds } },
          select: { id: true },
        })
        const allowedOrderIds = allowedOrders.map((o) => o.id)
        and.push({
          OR: [
            { entityType: null },
            { entityType: { not: 'Order' } },
            { entityType: 'Order', entityId: { in: allowedOrderIds } },
          ],
        })
      }
    }
    and.push({ NOT: { action: 'activity.retention.purged', summaryParams: { path: ['count'], equals: 0 } } })
    if (query.q?.trim()) {
      const q = query.q.trim()
      and.push({
        OR: [
          { entityRef: { contains: q, mode: 'insensitive' } },
          { entityId: { contains: q, mode: 'insensitive' } },
          { requestId: { contains: q, mode: 'insensitive' } },
          { actorName: { contains: q, mode: 'insensitive' } },
          { action: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      })
    }

    const where: Prisma.AuditLogWhereInput = { AND: and }
    const select = {
      id: true,
      occurredAt: true,
      createdAt: true,
      actorType: true,
      actorUserId: true,
      actorName: true,
      actorRole: true,
      action: true,
      category: true,
      entityType: true,
      entityId: true,
      entityRef: true,
      summaryKey: true,
      summaryParams: true,
      description: true,
      source: true,
      result: true,
      correlationId: true,
      requestId: true,
      changes: true,
      actor: { select: { fullName: true, email: true } },
    } as const

    if (useOffset) {
      const skip = (page - 1) * take
      const [total, rows] = await Promise.all([
        this.prisma.auditLog.count({ where }),
        this.prisma.auditLog.findMany({
          where,
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          take,
          skip,
          select,
        }),
      ])
      const labels = await this.entityLabels(tenantId, rows)
      const items = rows.map((r) => this.toListItem(r, query.revealPii === true, labels))
      const pageCount = Math.max(1, Math.ceil(total / take) || 1)
      const hasMore = page * take < total
      return {
        items,
        nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
        take,
        total,
        page,
        pageCount,
      }
    }

    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      cursor: { id: query.cursor! },
      skip: 1,
      select,
    })

    const hasMore = rows.length > take
    const pageRows = hasMore ? rows.slice(0, take) : rows
    const labels = await this.entityLabels(tenantId, pageRows)
    const items = pageRows.map((r) => this.toListItem(r, query.revealPii === true, labels))
    const nextCursor = hasMore ? items[items.length - 1]?.id ?? null : null
    return { items, nextCursor, take, total: null as number | null, page: null as number | null, pageCount: null as number | null }
  }

  async get(
    tenantId: string,
    id: string,
    opts?: {
      revealPii?: boolean
      hideFinance?: boolean
      onlyActorUserId?: string | null
      allowedBoutiqueIds?: string[]
    },
  ) {
    const row = await this.prisma.auditLog.findFirst({
      where: { id, tenantId },
      include: { actor: { select: { fullName: true, email: true } } },
    })
    if (!row) throw new NotFoundException('Événement introuvable')
    if (opts?.onlyActorUserId && row.actorUserId !== opts.onlyActorUserId) {
      throw new ForbiddenException('Accès refusé')
    }
    if (opts?.hideFinance && row.category === 'finance') {
      throw new ForbiddenException('Accès finance requis')
    }
    if (opts?.allowedBoutiqueIds && row.entityType === 'Order' && row.entityId) {
      const ord = await this.prisma.order.findFirst({
        where: { id: row.entityId, tenantId },
        select: { boutiqueId: true },
      })
      if (!ord?.boutiqueId || !opts.allowedBoutiqueIds.includes(ord.boutiqueId)) {
        throw new ForbiddenException('Accès boutique refusé')
      }
    }
    const related = row.correlationId
      ? await this.prisma.auditLog.findMany({
          where: {
            tenantId,
            correlationId: row.correlationId,
            id: { not: id },
          },
          orderBy: { occurredAt: 'asc' },
          take: 50,
          select: {
            id: true,
            occurredAt: true,
            action: true,
            entityRef: true,
            entityType: true,
            entityId: true,
            summaryKey: true,
            summaryParams: true,
            description: true,
            result: true,
          },
        })
      : []

    return {
      ...this.toListItem(row, opts?.revealPii === true, await this.entityLabels(tenantId, [row])),
      changes: maskChanges(
        (row.changes as Record<string, ChangeEntry> | null) ?? null,
        { revealPii: opts?.revealPii === true },
      ),
      metadata: row.metadata,
      ip: row.ip,
      userAgent: row.userAgent,
      prevHash: row.prevHash,
      rowHash: row.rowHash,
      method: row.method,
      path: row.path,
      related,
    }
  }

  async exportCsv(
    tenantId: string,
    query: ActivityListQuery,
    actorUserId: string | null,
  ): Promise<{ csv: string; count: number }> {
    const page = await this.list(tenantId, { ...query, take: 5000, cursor: null })
    const header = [
      'occurredAt',
      'actorType',
      'actorName',
      'action',
      'category',
      'entityType',
      'entityRef',
      'result',
      'source',
      'requestId',
      'correlationId',
    ]
    const lines = [header.join(',')]
    for (const item of page.items) {
      lines.push(
        [
          item.occurredAt,
          item.actorType,
          csvEscape(item.actorName),
          csvEscape(item.action),
          csvEscape(item.category),
          csvEscape(item.entityType),
          csvEscape(item.entityRef),
          item.result,
          item.source ?? '',
          item.requestId ?? '',
          item.correlationId ?? '',
        ].join(','),
      )
    }
    await this.record({
      tenantId,
      action: 'export.created',
      actorUserId,
      actorType: AuditActorType.USER,
      category: 'export',
      summaryKey: 'activity.action.export.created',
      summaryParams: { count: page.items.length, format: 'csv' },
      entityType: 'ActivityExport',
      entityRef: `CSV·${page.items.length}`,
      source: AuditSource.WEB,
      result: AuditResult.SUCCESS,
    })
    return { csv: lines.join('\n'), count: page.items.length }
  }

  /** Vérifie la chaîne de hachage d’un tenant (échantillon récent ou complet). */
  async verifyChain(
    tenantId: string,
    opts?: { limit?: number },
  ): Promise<{ ok: boolean; checked: number; brokenAt?: string }> {
    const limit = opts?.limit ?? 5_000
    const rows = await this.prisma.auditLog.findMany({
      where: { tenantId, rowHash: { not: null } },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      take: limit,
      select: {
        id: true,
        tenantId: true,
        occurredAt: true,
        action: true,
        actorType: true,
        actorUserId: true,
        entityType: true,
        entityId: true,
        result: true,
        prevHash: true,
        rowHash: true,
      },
    })
    let prev = GENESIS_HASH
    let checked = 0
    for (const row of rows) {
      const expected = computeRowHash(prev, {
        id: row.id,
        tenantId: row.tenantId,
        occurredAt: row.occurredAt.toISOString(),
        action: row.action,
        actorType: row.actorType,
        actorId: row.actorUserId,
        entityType: row.entityType,
        entityId: row.entityId,
        result: row.result,
      })
      checked++
      if (row.prevHash && row.prevHash !== prev) {
        return { ok: false, checked, brokenAt: row.id }
      }
      if (row.rowHash !== expected) {
        return { ok: false, checked, brokenAt: row.id }
      }
      prev = row.rowHash!
    }
    return { ok: true, checked }
  }

  async purgeOlderThan(
    tenantId: string,
    olderThan: Date,
    actorUserId: string | null,
  ): Promise<{ archived: number }> {
    // L’append-only trigger bloque DELETE — on archive via table staging +
    // désactivation temporaire du trigger uniquement en migration/admin.
    // Ici : on journalise l’intention et on compte les lignes concernées.
    const count = await this.prisma.auditLog.count({
      where: { tenantId, occurredAt: { lt: olderThan } },
    })
    if (count === 0) return { archived: 0 }
    await this.record({
      tenantId,
      action: 'activity.retention.purged',
      actorUserId,
      actorType: AuditActorType.SYSTEM,
      category: 'settings',
      summaryKey: 'activity.action.activity.retention.purged',
      summaryParams: { count, olderThan: olderThan.toISOString() },
      metadata: { note: 'cold_export_required_before_delete', count },
      source: AuditSource.SCHEDULER,
    })
    this.logger.warn(
      `Retention: ${count} events older than ${olderThan.toISOString()} for tenant ${tenantId} (delete blocked by append-only; export then ops purge)`,
    )
    return { archived: count }
  }

  resolveViewerScope(args: {
    role: MembershipRole
    userId: string
    permissions: string[]
  }): { onlyActorUserId: string | null; hideFinance: boolean; revealPii: boolean } {
    if (args.role === MembershipRole.OWNER) {
      return { onlyActorUserId: null, hideFinance: false, revealPii: true }
    }
    if (args.role === MembershipRole.TENANT_ADMIN) {
      // Admin : finance visible sauf si permissions d’équipe explicitement sans finance.*
      const hasTeamPerms = args.permissions.length > 0
      const finance =
        !hasTeamPerms ||
        args.permissions.includes('finance.view') ||
        args.permissions.includes('finance.manage')
      return { onlyActorUserId: null, hideFinance: !finance, revealPii: true }
    }
    // AGENT : mon activité uniquement
    return { onlyActorUserId: args.userId, hideFinance: true, revealPii: false }
  }

  private toListItem(
    row: {
      id: string
      occurredAt: Date
      createdAt?: Date
      actorType: AuditActorType
      actorUserId: string | null
      actorName: string | null
      actorRole: string | null
      action: string
      category: string | null
      entityType: string | null
      entityId: string | null
      entityRef: string | null
      summaryKey: string | null
      summaryParams: Prisma.JsonValue
      description: string
      source: AuditSource | null
      result: AuditResult
      correlationId: string | null
      requestId: string | null
      changes?: Prisma.JsonValue
      actor?: { fullName: string | null; email: string | null } | null
    },
    revealPii: boolean,
    labels?: Map<string, string>,
  ) {
    const changes = (row.changes as Record<string, ChangeEntry> | null | undefined) ?? null
    return {
      id: row.id,
      occurredAt: row.occurredAt.toISOString(),
      actorType: row.actorType,
      actorUserId: row.actorUserId,
      actorName: row.actorName || row.actor?.fullName || row.actor?.email || null,
      actorRole: row.actorRole,
      action: row.action,
      category: row.category,
      entityType: row.entityType,
      entityId: row.entityId,
      entityRef: row.entityRef,
      /** What the « Élément » column shows: the stored ref, else a name resolved now (workspace, manifest). */
      entityLabel: row.entityRef || (row.entityType && row.entityId ? labels?.get(labelKey(row.entityType, row.entityId)) : null) || null,
      summaryKey: row.summaryKey,
      summaryParams: row.summaryParams,
      description: row.description,
      source: row.source,
      result: row.result,
      correlationId: row.correlationId,
      requestId: row.requestId,
      hasChanges: Boolean(changes && typeof changes === 'object' && Object.keys(changes).length > 0),
      /** Settings rows read « field : before → after » straight from the list. */
      changes: row.action.startsWith('settings.') ? maskChanges(changes, { revealPii }) : null,
    }
  }

  /** Human names for rows that only stored an id: the workspace itself, shipment lots (manifest ref), suppliers. */
  private async entityLabels(
    tenantId: string,
    rows: Array<{ entityType: string | null; entityId: string | null; entityRef: string | null }>,
  ): Promise<Map<string, string>> {
    const labels = new Map<string, string>()
    const missing = rows.filter((r) => !r.entityRef && r.entityType && r.entityId)
    if (missing.some((r) => WORKSPACE_ENTITY_TYPES.has(r.entityType!) && r.entityId === tenantId)) {
      const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } })
      if (tenant?.name) for (const type of WORKSPACE_ENTITY_TYPES) labels.set(labelKey(type, tenantId), tenant.name)
    }
    const lotIds = [...new Set(missing.filter((r) => r.entityType === 'ShipmentLot').map((r) => r.entityId!))]
    if (lotIds.length) {
      const lots = await this.prisma.shipmentLot.findMany({
        where: { tenantId, id: { in: lotIds } },
        select: { id: true, ref: true },
      })
      for (const lot of lots) if (lot.ref) labels.set(labelKey('ShipmentLot', lot.id), lot.ref)
    }
    const supplierIds = [...new Set(missing.filter((r) => r.entityType === 'FinanceSupplier').map((r) => r.entityId!))]
    if (supplierIds.length) {
      const suppliers = await this.prisma.financeSupplier.findMany({
        where: { tenantId, id: { in: supplierIds } },
        select: { id: true, name: true },
      })
      for (const s of suppliers) if (s.name) labels.set(labelKey('FinanceSupplier', s.id), s.name)
    }
    return labels
  }
}

/** Rows about the workspace itself (entityId = tenant id). */
const WORKSPACE_ENTITY_TYPES = new Set(['Tenant', 'TenantInventorySettings'])
const labelKey = (type: string, id: string) => `${type}:${id}`

function csvEscape(v: string | null | undefined): string {
  const s = v ?? ''
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}
