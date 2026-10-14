import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { MembershipRole, OrderStatus, Prisma } from '@prisma/client'

import {
  formatTnPhoneDisplay,
  normalizeTnPhone,
  phoneSearchDigits,
  type NormalizedOrderLine,
} from '../apps/core/normalized-order'
import { allowedNextStatuses, canTransition } from '../apps/core/order-status'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { StockService } from '../inventory/stock.service'
import { PrismaService } from '../prisma/prisma.service'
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
  externalStatus: true,
  cancelled: true,
  cancelFlagged: true,
  externalChangedAt: true,
  externalChangeSummary: true,
  createdAtExternal: true,
  createdAt: true,
  updatedAt: true,
  connection: {
    select: { id: true, name: true, provider: true },
  },
} satisfies Prisma.OrderSelect

export type OrdersListQuery = {
  tenantId: string
  /** Filtre statut, liste, ou onglet agrégé « returns ». */
  status?: OrderStatus | OrderStatus[] | 'returns' | (string & {})
  connectionId?: string
  source?: string
  q?: string
  governorate?: string
  city?: string
  product?: string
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
    @Optional() private readonly stock?: StockService,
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
      if (g.status === 'RETURN_PENDING' || g.status === 'RETURNED') returns += g._count._all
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
    return {
      ...this.toDetailRow(rest),
      attemptCount,
      callbackAt: callbackAt?.toISOString() ?? null,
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
  }) {
    const order = await this.prisma.order.findFirst({
      where: { id: args.id, tenantId: args.tenantId },
      select: { id: true, status: true, lines: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    if (!canTransition(order.status, args.toStatus)) {
      throw new BadRequestException(
        `Transition invalide : ${order.status} → ${args.toStatus}`,
      )
    }
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    if (this.stock && order.status === OrderStatus.CONFIRMED) {
      if (args.toStatus === OrderStatus.SHIPPED) {
        await this.stock.shipOrder({
          tenantId: args.tenantId,
          orderId: order.id,
          lines,
          actorUserId: args.actorUserId,
        })
      } else if (args.toStatus === OrderStatus.CANCELLED) {
        await this.stock.releaseOrder({
          tenantId: args.tenantId,
          orderId: order.id,
          lines,
          actorUserId: args.actorUserId,
        })
      }
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.order.update({
        where: { id: order.id },
        data: { status: args.toStatus },
        select: LIST_SELECT,
      })
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: args.toStatus,
          actorUserId: args.actorUserId,
          reason: args.reason?.trim() || null,
        },
      })
      return row
    })
    return {
      ...this.toListRow(updated),
      allowedNextStatuses: allowedNextStatuses(updated.status),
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
      lines: Array<{ title: string; quantity: number; unitPrice: number; variantTitle?: string }>
    },
  ) {
    const name = body.customerName?.trim()
    const phone = normalizeTnPhone(body.customerPhone)
    if (!name) throw new BadRequestException('customerName requis')
    if (!phone) throw new BadRequestException('customerPhone requis')
    if (!Array.isArray(body.lines) || body.lines.length === 0) {
      throw new BadRequestException('Au moins une ligne produit est requise')
    }
    const lines: NormalizedOrderLine[] = body.lines.map((l) => ({
      title: String(l.title || 'Article').trim(),
      variantTitle: l.variantTitle?.trim() || undefined,
      quantity: Math.max(1, Number(l.quantity) || 1),
      unitPrice: Number(l.unitPrice) || 0,
    }))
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
      and.push({ status: { in: ['RETURN_PENDING', 'RETURNED'] } })
    } else if (Array.isArray(args.status) && args.status.length) {
      and.push({ status: { in: args.status } })
    } else if (typeof args.status === 'string' && args.status && args.status !== 'returns') {
      and.push({ status: args.status as OrderStatus })
    }

    if (args.connectionId) and.push({ connectionId: args.connectionId })
    if (args.source) and.push({ source: args.source })
    if (args.governorate?.trim()) {
      and.push({ shippingGov: { equals: args.governorate.trim(), mode: 'insensitive' } })
    }
    if (args.city?.trim()) {
      and.push({ shippingCity: { contains: args.city.trim(), mode: 'insensitive' } })
    }
    if (args.product?.trim()) {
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
    [key: string]: unknown
  }) {
    const lines = Array.isArray(row.lines) ? (row.lines as NormalizedOrderLine[]) : []
    const first = lines[0]
    const qty = lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0)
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
      linesSummary: {
        title: first?.title ?? '—',
        count: lines.length,
        qty,
      },
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      externalChangedAt: row.externalChangedAt?.toISOString() ?? null,
    }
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
    const lines = Array.isArray(row.lines) ? (row.lines as NormalizedOrderLine[]) : []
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
        title: l.title,
        variantTitle: l.variantTitle ?? null,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        imageUrl: l.imageUrl ?? null,
        sku: l.sku ?? null,
      })),
    }
  }
}
