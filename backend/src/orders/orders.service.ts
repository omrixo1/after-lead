import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { MembershipRole, OrderStatus, Prisma } from '@prisma/client'

import {
  formatTnPhoneDisplay,
  normalizeTnPhone,
  phoneSearchDigits,
} from '../apps/core/normalized-order'
import { allowedNextStatuses } from '../apps/core/order-status'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { PrismaService } from '../prisma/prisma.service'
import { OrderTransitionService } from './order-transition.service'
import type { ReturnLineDecision, TransitionSource } from './order-transition.types'
import { TN_GOVERNORATES } from './tn-governorates'

const PAGE_SIZES = new Set([25, 50, 100])

const LIST_SELECT = {
  id: true,
  tenantId: true,
  connectionId: true,
  source: true,
  externalId: true,
  externalNumber: true,
  status: true,
  currency: true,
  total: true,
  shippingFee: true,
  isCod: true,
  paymentMethod: true,
  customerName: true,
  customerPhone: true,
  customerEmail: true,
  shippingCity: true,
  shippingAddress: true,
  shippingGov: true,
  shippingNotes: true,
  lines: true,
  warehouseId: true,
  externalStatus: true,
  cancelled: true,
  cancelFlagged: true,
  externalChangedAt: true,
  externalChangeSummary: true,
  createdAtExternal: true,
  confirmedAt: true,
  carrier: true,
  trackingNumber: true,
  carrierStatusRaw: true,
  carrierUpdatedAt: true,
  deliveryAttempts: true,
  shipmentSyncedAt: true,
  labelPrintedAt: true,
  printCount: true,
  pickupDate: true,
  createdAt: true,
  updatedAt: true,
  connection: {
    select: { id: true, name: true, provider: true },
  },
  warehouse: {
    select: { id: true, name: true, code: true },
  },
} satisfies Prisma.OrderSelect

export type OrdersListQuery = {
  tenantId: string
  /** Filtre statut, liste, ou onglet agrégé « returns ». */
  status?: OrderStatus | OrderStatus[] | 'returns' | (string & {})
  /** Sous-filtre Attente stock : confirmée (confirmedAt) vs non appelée. */
  stockKind?: 'confirmed' | 'uncalled' | 'all'
  connectionId?: string
  source?: string
  q?: string
  governorate?: string
  city?: string
  product?: string
  productId?: string
  variantId?: string
  createdFrom?: string
  createdTo?: string
  page?: number
  pageSize?: number
  sort?: 'createdAt' | 'updatedAt' | 'total'
  sortDir?: 'asc' | 'desc'
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
  ) {}

  async list(args: OrdersListQuery) {
    const pageSize = PAGE_SIZES.has(args.pageSize ?? 0) ? (args.pageSize as number) : 25
    const page = Math.max(args.page ?? 1, 1)
    const skip = (page - 1) * pageSize
    const sortField = args.sort === 'updatedAt' || args.sort === 'total' ? args.sort : 'createdAt'
    const sortDir = args.sortDir === 'asc' ? 'asc' : 'desc'
    const where = await this.buildWhere(args)

    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { [sortField]: sortDir },
        take: pageSize,
        skip,
        select: LIST_SELECT,
      }),
      this.prisma.order.count({ where }),
    ])

    return {
      items: rows.map((row) => this.toListRow(row)),
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    }
  }

  async counts(args: Omit<OrdersListQuery, 'status' | 'page' | 'pageSize' | 'sort' | 'sortDir'>) {
    const base = await this.buildWhere({ ...args, status: undefined })
    const grouped = await this.prisma.order.groupBy({
      by: ['status'],
      where: base,
      _count: { _all: true },
    })
    const byStatus = Object.fromEntries(
      (Object.values(OrderStatus) as OrderStatus[]).map((s) => [s, 0]),
    ) as Record<OrderStatus, number>
    let all = 0
    let returns = 0
    for (const g of grouped) {
      byStatus[g.status] = g._count._all
      all += g._count._all
      if (g.status === 'RETURN_IN_TRANSIT' || g.status === 'RETURNED') returns += g._count._all
    }
    return { all, returns, byStatus }
  }

  async getById(tenantId: string, id: string) {
    const row = await this.prisma.order.findFirst({
      where: { id, tenantId },
      select: {
        ...LIST_SELECT,
        attemptCount: true,
        callbackAt: true,
        unreachableAt: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            fromStatus: true,
            toStatus: true,
            actorUserId: true,
            reason: true,
            createdAt: true,
          },
        },
        confirmationAttempts: {
          where: { undoneAt: null },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            outcome: true,
            reason: true,
            callbackAt: true,
            nextStatus: true,
            agentUserId: true,
            createdAt: true,
          },
        },
      },
    })
    if (!row) throw new NotFoundException('Commande introuvable')
    const { statusHistory, confirmationAttempts, attemptCount, callbackAt, unreachableAt, ...rest } =
      row
    const agentIds = [...new Set(confirmationAttempts.map((a) => a.agentUserId))]
    const agents = agentIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: agentIds } },
          select: { id: true, fullName: true, email: true },
        })
      : []
    const agentName = new Map(
      agents.map((a) => [a.id, a.fullName?.trim() || a.email || a.id.slice(0, 8)]),
    )
    const lastCallbackAttempt =
      confirmationAttempts.find((a) => a.callbackAt != null) ?? confirmationAttempts[0] ?? null

    return {
      ...this.toDetailRow(rest),
      attemptCount,
      callbackAt: callbackAt?.toISOString() ?? null,
      callbackScheduledByUserId: lastCallbackAttempt?.agentUserId ?? null,
      callbackScheduledByName: lastCallbackAttempt
        ? agentName.get(lastCallbackAttempt.agentUserId) ?? null
        : null,
      unreachableAt: unreachableAt?.toISOString() ?? null,
      allowedNextStatuses: allowedNextStatuses(row.status),
      statusHistory: statusHistory.map((h) => ({
        ...h,
        createdAt: h.createdAt.toISOString(),
      })),
      confirmationAttempts: confirmationAttempts.map((a) => ({
        id: a.id,
        outcome: a.outcome,
        reason: a.reason,
        callbackAt: a.callbackAt?.toISOString() ?? null,
        nextStatus: a.nextStatus,
        agentUserId: a.agentUserId,
        agentName: agentName.get(a.agentUserId) ?? a.agentUserId.slice(0, 8),
        createdAt: a.createdAt.toISOString(),
      })),
    }
  }

  async updateStatus(args: {
    tenantId: string
    id: string
    toStatus: OrderStatus
    actorUserId: string
    reason?: string
    source?: TransitionSource
    returnDecisions?: ReturnLineDecision[]
  }) {
    const result = await this.transitions.transition(args.id, args.toStatus, {
      tenantId: args.tenantId,
      actorUserId: args.actorUserId,
      reason: args.reason,
      source: args.source ?? 'table',
      returnDecisions: args.returnDecisions,
    })
    const updated = await this.prisma.order.findFirstOrThrow({
      where: { id: result.orderId, tenantId: args.tenantId },
      select: LIST_SELECT,
    })
    return {
      ...this.toListRow(updated),
      allowedNextStatuses: allowedNextStatuses(updated.status),
      shortages: result.shortages ?? null,
      appliedStatus: result.appliedStatus,
    }
  }

  async createManual(
    tenantId: string,
    actorUserId: string,
    body: {
      customerName: string
      customerPhone: string
      customerEmail?: string
      shippingCity?: string
      shippingAddress?: string
      shippingGov?: string
      shippingNotes?: string
      currency?: string
      total: number
      shippingFee?: number
      isCod?: boolean
      paymentMethod?: string
      lines: Array<{
        title: string
        quantity: number
        unitPrice: number
        variantTitle?: string
        variantId?: string
        sku?: string
        imageUrl?: string
      }>
    },
  ) {
    const name = body.customerName?.trim()
    const phone = normalizeTnPhone(body.customerPhone)
    if (!name) throw new BadRequestException('customerName requis')
    if (!phone) throw new BadRequestException('customerPhone requis')
    if (!Array.isArray(body.lines) || body.lines.length === 0) {
      throw new BadRequestException('Au moins une ligne produit est requise')
    }

    const lines: StoredOrderLine[] = []
    for (const l of body.lines) {
      const quantity = Math.max(1, Number(l.quantity) || 1)
      const unitPrice = Number(l.unitPrice) || 0
      const title = String(l.title || 'Article').trim()
      if (l.variantId) {
        const variant = await this.prisma.variant.findFirst({
          where: { id: l.variantId, tenantId },
          select: {
            id: true,
            sku: true,
            title: true,
            imageUrl: true,
            product: { select: { title: true, imageUrl: true } },
          },
        })
        if (!variant) throw new BadRequestException(`Variante introuvable: ${l.variantId}`)
        const catalogTitle =
          variant.product.title + (variant.title ? ` — ${variant.title}` : '')
        lines.push({
          title: catalogTitle || title,
          variantTitle: l.variantTitle?.trim() || variant.title || undefined,
          quantity,
          unitPrice,
          sku: variant.sku ?? l.sku,
          variantId: variant.id,
          mappingStatus: 'MAPPED',
          lineType: 'PRODUCT',
          imageUrl: variant.imageUrl || variant.product.imageUrl || l.imageUrl,
          catalogTitle,
          catalogImageUrl: variant.imageUrl || variant.product.imageUrl || undefined,
        } as StoredOrderLine & { catalogTitle?: string; catalogImageUrl?: string })
      } else {
        lines.push({
          title,
          variantTitle: l.variantTitle?.trim() || undefined,
          quantity,
          unitPrice,
          mappingStatus: 'UNMAPPED',
          lineType: 'PRODUCT',
        })
      }
    }

    const total = Number(body.total)
    if (!Number.isFinite(total) || total < 0) throw new BadRequestException('total invalide')

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.order.create({
        data: {
          tenantId,
          connectionId: null,
          source: 'manual',
          externalId: null,
          externalNumber: null,
          status: 'PENDING',
          currency: body.currency?.trim() || 'TND',
          total: new Prisma.Decimal(total),
          shippingFee: new Prisma.Decimal(body.shippingFee ?? 0),
          isCod: body.isCod ?? true,
          paymentMethod: body.paymentMethod ?? 'COD',
          customerName: name,
          customerPhone: phone,
          customerEmail: body.customerEmail?.trim() || null,
          shippingCity: body.shippingCity?.trim() || '',
          shippingAddress: body.shippingAddress?.trim() || '',
          shippingGov: body.shippingGov?.trim() || null,
          shippingNotes: body.shippingNotes?.trim() || null,
          lines: lines as unknown as Prisma.InputJsonValue,
        },
        select: LIST_SELECT,
      })
      await tx.orderStatusHistory.create({
        data: {
          orderId: row.id,
          fromStatus: null,
          toStatus: 'PENDING',
          actorUserId,
          reason: 'Création manuelle',
        },
      })
      return row
    })
    return this.toListRow(created)
  }

  async delete(tenantId: string, id: string, role: MembershipRole | null | undefined) {
    if (role !== MembershipRole.OWNER && role !== MembershipRole.TENANT_ADMIN) {
      throw new ForbiddenException('Seuls OWNER / TENANT_ADMIN peuvent supprimer une commande')
    }
    const order = await this.prisma.order.findFirst({
      where: { id, tenantId },
      select: { id: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    await this.prisma.order.delete({ where: { id } })
    return { ok: true }
  }

  async listSources(tenantId: string) {
    const connections = await this.prisma.appConnection.findMany({
      where: { tenantId },
      select: { id: true, name: true, provider: true, status: true, externalAccountId: true },
      orderBy: { name: 'asc' },
    })
    return {
      connections,
      sources: ['manual', ...new Set(connections.map((c) => c.provider))],
      governorates: [...TN_GOVERNORATES],
    }
  }

  private async buildWhere(args: OrdersListQuery): Promise<Prisma.OrderWhereInput> {
    const and: Prisma.OrderWhereInput[] = [{ tenantId: args.tenantId }]

    if (args.status === 'returns') {
      and.push({ status: { in: ['RETURN_IN_TRANSIT', 'RETURNED'] } })
    } else if (Array.isArray(args.status) && args.status.length) {
      and.push({ status: { in: args.status } })
    } else if (typeof args.status === 'string' && args.status && args.status !== 'returns') {
      and.push({ status: args.status as OrderStatus })
    }

    if (args.stockKind === 'confirmed') {
      and.push({ status: OrderStatus.AWAITING_STOCK, confirmedAt: { not: null } })
    } else if (args.stockKind === 'uncalled') {
      and.push({ status: OrderStatus.AWAITING_STOCK, confirmedAt: null })
    }

    if (args.connectionId) and.push({ connectionId: args.connectionId })
    if (args.source) and.push({ source: args.source })
    if (args.governorate?.trim()) {
      and.push({ shippingGov: { equals: args.governorate.trim(), mode: 'insensitive' } })
    }
    if (args.city?.trim()) {
      and.push({ shippingCity: { contains: args.city.trim(), mode: 'insensitive' } })
    }
    if (args.variantId?.trim()) {
      const needle = args.variantId.trim()
      const ids = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Order"
        WHERE "tenantId" = ${args.tenantId}
          AND lines::text LIKE ${'%' + needle + '%'}
      `
      and.push({ id: { in: ids.map((r) => r.id) } })
    } else if (args.productId?.trim()) {
      const variants = await this.prisma.variant.findMany({
        where: { productId: args.productId.trim(), tenantId: args.tenantId },
        select: { id: true },
      })
      const vids = variants.map((v) => v.id)
      if (!vids.length) {
        and.push({ id: { in: [] } })
      } else {
        const patterns = vids.map((id) => `%${id}%`)
        const ids = await this.prisma.$queryRaw<{ id: string }[]>`
          SELECT DISTINCT o.id FROM "Order" o
          WHERE o."tenantId" = ${args.tenantId}
            AND (${Prisma.join(
              patterns.map((p) => Prisma.sql`o.lines::text LIKE ${p}`),
              ' OR ',
            )})
        `
        and.push({ id: { in: ids.map((r) => r.id) } })
      }
    } else if (args.product?.trim()) {
      const needle = `%${args.product.trim().replace(/[%_\\]/g, '')}%`
      const ids = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Order"
        WHERE "tenantId" = ${args.tenantId}
          AND lines::text ILIKE ${needle}
      `
      and.push({ id: { in: ids.map((r) => r.id) } })
    }

    const from = args.createdFrom ? new Date(args.createdFrom) : null
    const to = args.createdTo ? new Date(args.createdTo) : null
    if (from && !Number.isNaN(from.getTime())) {
      and.push({ createdAt: { gte: from } })
    }
    if (to && !Number.isNaN(to.getTime())) {
      and.push({ createdAt: { lte: to } })
    }

    const q = args.q?.trim()
    if (q) {
      const digits = phoneSearchDigits(q)
      const phoneVariants = new Set<string>()
      if (digits) {
        phoneVariants.add(digits)
        phoneVariants.add(normalizeTnPhone(q))
        if (digits.length === 8) phoneVariants.add(`+216${digits}`)
        if (digits.startsWith('216') && digits.length >= 11) {
          phoneVariants.add(`+${digits}`)
          phoneVariants.add(digits.slice(-8))
        }
      }
      and.push({
        OR: [
          { customerName: { contains: q, mode: 'insensitive' } },
          { externalNumber: { contains: q, mode: 'insensitive' } },
          { id: { contains: q } },
          ...[...phoneVariants].filter(Boolean).map((p) => ({
            customerPhone: { contains: p },
          })),
        ],
      })
    }

    return { AND: and }
  }

  private toListRow(row: {
    id: string
    source: string
    externalNumber: string | null
    status: OrderStatus
    currency: string
    total: Prisma.Decimal | number
    shippingFee: Prisma.Decimal | number
    isCod: boolean
    customerName: string
    customerPhone: string
    shippingCity: string
    shippingAddress: string
    shippingGov: string | null
    lines: unknown
    createdAt: Date
    updatedAt: Date
    externalChangedAt: Date | null
    connection: { id: string; name: string; provider: string } | null
    warehouseId?: string | null
    warehouse?: { id: string; name: string; code: string | null } | null
    [key: string]: unknown
  }) {
    const lines = Array.isArray(row.lines) ? (row.lines as StoredOrderLine[]) : []
    const first = lines[0]
    const qty = lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0)
    const displayTitle =
      first?.catalogTitle || first?.title || '—'
    const displayImage =
      first?.catalogImageUrl || first?.imageUrl || null
    return {
      id: row.id,
      externalNumber: row.externalNumber,
      source: row.source,
      connection: row.connection,
      customerName: row.customerName,
      phone: formatTnPhoneDisplay(row.customerPhone),
      phoneE164: row.customerPhone,
      governorate: row.shippingGov,
      city: row.shippingCity,
      address: row.shippingAddress,
      total: Number(row.total),
      currency: row.currency,
      shippingFee: Number(row.shippingFee),
      isCod: row.isCod,
      warehouseId: row.warehouseId ?? row.warehouse?.id ?? null,
      warehouse: row.warehouse
        ? { id: row.warehouse.id, name: row.warehouse.name, code: row.warehouse.code }
        : null,
      linesSummary: {
        title: displayTitle,
        imageUrl: displayImage,
        count: lines.length,
        qty,
        variantId: first?.variantId ?? null,
        mappingStatus: first?.mappingStatus ?? null,
      },
      status: row.status,
      confirmedAt:
        row.confirmedAt instanceof Date
          ? row.confirmedAt.toISOString()
          : (row.confirmedAt as string | null | undefined) ?? null,
      carrier: (row.carrier as string | null | undefined) ?? null,
      trackingNumber: (row.trackingNumber as string | null | undefined) ?? null,
      carrierStatusRaw: (row.carrierStatusRaw as string | null | undefined) ?? null,
      carrierUpdatedAt:
        row.carrierUpdatedAt instanceof Date
          ? row.carrierUpdatedAt.toISOString()
          : (row.carrierUpdatedAt as string | null | undefined) ?? null,
      deliveryAttempts: Number(row.deliveryAttempts ?? 0),
      shipmentSyncedAt:
        row.shipmentSyncedAt instanceof Date
          ? row.shipmentSyncedAt.toISOString()
          : (row.shipmentSyncedAt as string | null | undefined) ?? null,
      labelPrintedAt:
        row.labelPrintedAt instanceof Date
          ? row.labelPrintedAt.toISOString()
          : (row.labelPrintedAt as string | null | undefined) ?? null,
      printCount: Number(row.printCount ?? 0),
      pickupDate:
        row.pickupDate instanceof Date
          ? row.pickupDate.toISOString()
          : (row.pickupDate as string | null | undefined) ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      externalChangedAt: row.externalChangedAt?.toISOString() ?? null,
    }
  }

  async patchCarrier(
    tenantId: string,
    orderId: string,
    body: {
      carrier?: string | null
      trackingNumber?: string | null
      carrierStatusRaw?: string | null
      deliveryAttempts?: number
      /** Si true, applique le mapping carrier → transition de statut. */
      applyStatusFromRaw?: boolean
    },
    actorUserId?: string,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, status: true, carrier: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')

    const carrier =
      body.carrier !== undefined ? (body.carrier?.trim() || null) : undefined
    const trackingNumber =
      body.trackingNumber !== undefined
        ? (body.trackingNumber?.trim() || null)
        : undefined
    const carrierStatusRaw =
      body.carrierStatusRaw !== undefined
        ? (body.carrierStatusRaw?.trim() || null)
        : undefined
    const deliveryAttempts =
      body.deliveryAttempts != null
        ? Math.max(0, Math.floor(body.deliveryAttempts))
        : undefined

    const data: Prisma.OrderUpdateInput = {
      ...(carrier !== undefined ? { carrier } : {}),
      ...(trackingNumber !== undefined ? { trackingNumber } : {}),
      ...(carrierStatusRaw !== undefined ? { carrierStatusRaw } : {}),
      ...(deliveryAttempts !== undefined ? { deliveryAttempts } : {}),
      carrierUpdatedAt: new Date(),
    }

    await this.prisma.order.update({ where: { id: orderId }, data })

    if (body.applyStatusFromRaw && carrierStatusRaw) {
      const { mapCarrierRawStatus } = await import('./carrier-status-mapping')
      const mapped = mapCarrierRawStatus(
        carrier ?? order.carrier,
        carrierStatusRaw,
      )
      if (mapped && mapped !== order.status) {
        await this.transitions.transition(orderId, mapped, {
          tenantId,
          actorUserId,
          reason: `carrier:${carrierStatusRaw}`,
          source: 'drawer',
        })
      }
    }

    return this.getById(tenantId, orderId)
  }

  private toDetailRow(row: Parameters<OrdersService['toListRow']>[0] & {
    customerEmail: string | null
    shippingNotes: string | null
    paymentMethod: string | null
    externalStatus: string | null
    cancelled: boolean
    cancelFlagged: boolean
    externalChangeSummary: unknown
    createdAtExternal: Date | null
  }) {
    const lines = Array.isArray(row.lines) ? (row.lines as StoredOrderLine[]) : []
    return {
      ...this.toListRow(row),
      customerEmail: row.customerEmail,
      shippingNotes: row.shippingNotes,
      paymentMethod: row.paymentMethod,
      externalStatus: row.externalStatus,
      cancelled: row.cancelled,
      cancelFlagged: row.cancelFlagged,
      externalChangeSummary: row.externalChangeSummary,
      createdAtExternal: row.createdAtExternal?.toISOString() ?? null,
      lines: lines.map((l) => ({
        title: l.catalogTitle || l.title,
        variantTitle: l.variantTitle ?? null,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        imageUrl: l.catalogImageUrl || l.imageUrl || null,
        sku: l.sku ?? null,
        variantId: l.variantId ?? null,
        mappingStatus: l.mappingStatus ?? (l.variantId ? 'MAPPED' : 'UNMAPPED'),
        lineType: l.lineType ?? 'PRODUCT',
        productId: undefined as string | undefined,
      })),
    }
  }
}
