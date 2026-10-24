import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { MembershipRole, Prisma } from '@prisma/client'

import { DashboardService, resolvePeriod } from '../dashboard/dashboard.service'
import { PrismaService } from '../prisma/prisma.service'
import { maskPhones, wrapUntrustedData } from './ai-masking'
import { searchHelpDocs } from './help-docs'

export type AiToolActor = {
  tenantId: string
  userId: string
  role: MembershipRole | null
  permissions: string[]
}

export type AiEntityChip = {
  type: 'order' | 'product' | 'customer' | 'carrier' | 'agent' | 'help'
  id: string
  label: string
}

export type AiToolResult = {
  ok: boolean
  data?: unknown
  error?: string
  entities?: AiEntityChip[]
  missing?: string[]
}

const FINANCE_ROLES: MembershipRole[] = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
]

@Injectable()
export class AiToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboard: DashboardService,
  ) {}

  toolDefinitions(actor: AiToolActor) {
    const canFinance =
      actor.role != null && FINANCE_ROLES.includes(actor.role)
    const tools: Array<{
      name: string
      description: string
      input_schema: Record<string, unknown>
    }> = [
      {
        name: 'searchOrders',
        description:
          'Search orders by reference, phone fragment, or customer name (tenant-scoped).',
        input_schema: {
          type: 'object',
          properties: {
            q: { type: 'string' },
            limit: { type: 'number' },
          },
          required: ['q'],
        },
      },
      {
        name: 'getOrder',
        description:
          'Get one order with status history and shipment info. Phones masked unless needed.',
        input_schema: {
          type: 'object',
          properties: { orderId: { type: 'string' } },
          required: ['orderId'],
        },
      },
      {
        name: 'getMetrics',
        description:
          'Tenant KPIs from dashboard overview (docs/METRICS.md). Agents see only their stats.',
        input_schema: {
          type: 'object',
          properties: {
            preset: {
              type: 'string',
              enum: ['today', '7d', '30d', 'month', 'lastMonth'],
            },
          },
        },
      },
      {
        name: 'getStock',
        description: 'Stock levels for a SKU or product name query.',
        input_schema: {
          type: 'object',
          properties: { q: { type: 'string' } },
          required: ['q'],
        },
      },
      {
        name: 'getProduct',
        description: 'Product detail by id or search.',
        input_schema: {
          type: 'object',
          properties: {
            productId: { type: 'string' },
            q: { type: 'string' },
          },
        },
      },
      {
        name: 'getAgentStats',
        description:
          'Confirmation / delivery stats for agents (self-only for AGENT role).',
        input_schema: {
          type: 'object',
          properties: { agentUserId: { type: 'string' } },
        },
      },
      {
        name: 'getCarrierStatus',
        description: 'List carrier accounts and connection status.',
        input_schema: { type: 'object', properties: {} },
      },
      {
        name: 'searchHelpDocs',
        description: 'Search After Lead help documentation.',
        input_schema: {
          type: 'object',
          properties: { q: { type: 'string' } },
          required: ['q'],
        },
      },
    ]
    if (canFinance) {
      tools.push({
        name: 'getFinanceSnapshot',
        description:
          'Read-only finance snapshot (expenses / remittances counts). OWNER/ADMIN only.',
        input_schema: { type: 'object', properties: {} },
      })
    }
    return tools
  }

  async execute(
    actor: AiToolActor,
    name: string,
    input: Record<string, unknown>,
    opts?: { revealPhone?: boolean },
  ): Promise<AiToolResult> {
    try {
      switch (name) {
        case 'searchOrders':
          this.requirePerm(actor, 'orders.view')
          return this.searchOrders(
            actor,
            String(input.q ?? ''),
            Number(input.limit ?? 8),
          )
        case 'getOrder':
          this.requirePerm(actor, 'orders.view')
          return this.getOrder(
            actor,
            String(input.orderId ?? ''),
            opts?.revealPhone,
          )
        case 'getMetrics':
          this.requirePerm(actor, 'orders.view')
          return this.getMetrics(actor, String(input.preset ?? 'today'))
        case 'getStock':
          this.requirePerm(actor, 'inventory.view')
          return this.getStock(actor, String(input.q ?? ''))
        case 'getProduct':
          this.requirePerm(actor, 'products.view')
          return this.getProduct(
            actor,
            input.productId ? String(input.productId) : null,
            input.q ? String(input.q) : null,
          )
        case 'getAgentStats':
          this.requirePerm(actor, 'analytics.view')
          return this.getAgentStats(
            actor,
            input.agentUserId ? String(input.agentUserId) : null,
          )
        case 'getCarrierStatus':
          this.requirePerm(actor, 'delivery.view')
          return this.getCarrierStatus(actor)
        case 'searchHelpDocs':
          return this.searchHelp(String(input.q ?? ''))
        case 'getFinanceSnapshot':
          this.requireFinance(actor)
          return this.getFinanceSnapshot(actor)
        default:
          return { ok: false, error: `Unknown tool: ${name}` }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Tool failed'
      return { ok: false, error: message }
    }
  }

  private requirePerm(actor: AiToolActor, key: string) {
    const isAdmin =
      actor.role === MembershipRole.OWNER ||
      actor.role === MembershipRole.TENANT_ADMIN
    if (isAdmin) return
    if (!actor.permissions.includes(key)) {
      throw new ForbiddenException(`Permission manquante: ${key}`)
    }
  }

  private requireFinance(actor: AiToolActor) {
    if (!actor.role || !FINANCE_ROLES.includes(actor.role)) {
      throw new ForbiddenException('Finance réservée aux OWNER/ADMIN')
    }
  }

  private async searchOrders(
    actor: AiToolActor,
    q: string,
    limit: number,
  ): Promise<AiToolResult> {
    if (!q.trim()) return { ok: true, data: [], missing: ['query'] }
    const take = Math.min(Math.max(limit, 1), 20)
    const where: Prisma.OrderWhereInput = {
      tenantId: actor.tenantId,
      OR: [
        { externalNumber: { contains: q, mode: 'insensitive' } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q.replace(/\D/g, '') } },
        { externalId: { contains: q, mode: 'insensitive' } },
        { trackingNumber: { contains: q, mode: 'insensitive' } },
      ],
    }
    if (actor.role === MembershipRole.AGENT) {
      where.assignedUserId = actor.userId
    }
    const rows = await this.prisma.order.findMany({
      where,
      take,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        status: true,
        total: true,
        shippingGov: true,
        createdAt: true,
      },
    })
    const entities: AiEntityChip[] = rows.map((r) => ({
      type: 'order',
      id: r.id,
      label: r.externalNumber || r.id.slice(0, 8),
    }))
    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        total: r.total != null ? Number(r.total) : null,
      })),
      entities,
      missing: rows.length ? undefined : ['orders'],
    }
  }

  private async getOrder(
    actor: AiToolActor,
    orderId: string,
    revealPhone?: boolean,
  ): Promise<AiToolResult> {
    if (!orderId) {
      return { ok: false, error: 'orderId required', missing: ['orderId'] }
    }
    const where: Prisma.OrderWhereInput = {
      id: orderId,
      tenantId: actor.tenantId,
    }
    if (actor.role === MembershipRole.AGENT) {
      where.assignedUserId = actor.userId
    }
    const row = await this.prisma.order.findFirst({
      where,
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        customerPhone: true,
        status: true,
        total: true,
        shippingGov: true,
        shippingCity: true,
        shippingAddress: true,
        deliveryNote: true,
        internalNote: true,
        createdAt: true,
        confirmedAt: true,
        carrierAccountId: true,
        trackingNumber: true,
        carrierStatusRaw: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: {
            fromStatus: true,
            toStatus: true,
            reason: true,
            createdAt: true,
          },
        },
      },
    })
    if (!row) throw new NotFoundException('Commande introuvable')
    const phone = revealPhone
      ? row.customerPhone
      : maskPhones(row.customerPhone ?? '')
    return {
      ok: true,
      data: {
        ...row,
        customerPhone: phone,
        total: row.total != null ? Number(row.total) : null,
        deliveryNote: row.deliveryNote
          ? wrapUntrustedData('order.deliveryNote', row.deliveryNote)
          : null,
        internalNote: row.internalNote
          ? wrapUntrustedData('order.internalNote', row.internalNote)
          : null,
        shippingAddress: row.shippingAddress
          ? wrapUntrustedData('order.address', row.shippingAddress)
          : null,
      },
      entities: [
        {
          type: 'order',
          id: row.id,
          label: row.externalNumber || row.id.slice(0, 8),
        },
      ],
    }
  }

  private async getMetrics(
    actor: AiToolActor,
    presetRaw: string,
  ): Promise<AiToolResult> {
    const allowed = ['today', '7d', '30d', 'month', 'lastMonth'] as const
    const preset = allowed.includes(presetRaw as (typeof allowed)[number])
      ? (presetRaw as (typeof allowed)[number])
      : 'today'
    const period = resolvePeriod(preset, null, null)
    const overview = await this.dashboard.getOverview({
      tenantId: actor.tenantId,
      filters: {
        preset,
        from: period.from,
        to: period.to,
        dateBase: 'created',
        memberIds: [],
        connectionId: null,
        provider: null,
      },
      actorUserId: actor.userId,
      actorRole: actor.role,
    })
    const o = overview as {
      kpis?: unknown
      restricted?: boolean
      orders?: unknown
      calls?: unknown
    }
    return {
      ok: true,
      data: {
        preset,
        kpis: o.kpis ?? overview,
        restricted: o.restricted,
      },
    }
  }

  private async getStock(actor: AiToolActor, q: string): Promise<AiToolResult> {
    if (!q.trim()) return { ok: true, data: [], missing: ['query'] }
    const variants = await this.prisma.variant.findMany({
      where: {
        tenantId: actor.tenantId,
        OR: [
          { sku: { contains: q, mode: 'insensitive' } },
          { title: { contains: q, mode: 'insensitive' } },
          { product: { title: { contains: q, mode: 'insensitive' } } },
        ],
      },
      take: 10,
      select: {
        id: true,
        sku: true,
        title: true,
        productId: true,
        product: { select: { id: true, title: true } },
        levels: {
          select: {
            onHand: true,
            reserved: true,
            incoming: true,
            warehouse: { select: { name: true, code: true } },
          },
        },
      },
    })
    const entities: AiEntityChip[] = variants.map((v) => ({
      type: 'product',
      id: v.productId,
      label: v.product.title || v.sku || v.id.slice(0, 8),
    }))
    return {
      ok: true,
      data: variants.map((v) => ({
        ...v,
        levels: v.levels.map((l) => ({
          ...l,
          available: Math.max(0, l.onHand - l.reserved),
        })),
      })),
      entities,
      missing: variants.length ? undefined : ['stock'],
    }
  }

  private async getProduct(
    actor: AiToolActor,
    productId: string | null,
    q: string | null,
  ): Promise<AiToolResult> {
    if (productId) {
      const product = await this.prisma.product.findFirst({
        where: { id: productId, tenantId: actor.tenantId },
        select: {
          id: true,
          title: true,
          status: true,
          variants: {
            take: 20,
            select: { id: true, sku: true, title: true, price: true },
          },
        },
      })
      if (!product) {
        return { ok: false, error: 'Produit introuvable', missing: ['product'] }
      }
      return {
        ok: true,
        data: {
          ...product,
          variants: product.variants.map((v) => ({
            ...v,
            price: Number(v.price),
          })),
        },
        entities: [{ type: 'product', id: product.id, label: product.title }],
      }
    }
    if (!q?.trim()) return { ok: true, data: [], missing: ['query'] }
    const products = await this.prisma.product.findMany({
      where: {
        tenantId: actor.tenantId,
        title: { contains: q, mode: 'insensitive' },
      },
      take: 8,
      select: { id: true, title: true, status: true },
    })
    return {
      ok: true,
      data: products,
      entities: products.map((p) => ({
        type: 'product' as const,
        id: p.id,
        label: p.title,
      })),
      missing: products.length ? undefined : ['product'],
    }
  }

  private async getAgentStats(
    actor: AiToolActor,
    agentUserId: string | null,
  ): Promise<AiToolResult> {
    const targetId =
      actor.role === MembershipRole.AGENT
        ? actor.userId
        : agentUserId || actor.userId
    const period = resolvePeriod('today', null, null)
    const overview = await this.dashboard.getOverview({
      tenantId: actor.tenantId,
      filters: {
        preset: 'today',
        from: period.from,
        to: period.to,
        dateBase: 'created',
        memberIds: [targetId],
        connectionId: null,
        provider: null,
      },
      actorUserId: actor.userId,
      actorRole: actor.role,
    })
    return {
      ok: true,
      data: { agentUserId: targetId, overview },
      entities: [{ type: 'agent', id: targetId, label: 'Agent' }],
    }
  }

  private async getCarrierStatus(actor: AiToolActor): Promise<AiToolResult> {
    const accounts = await this.prisma.carrierAccount.findMany({
      where: { tenantId: actor.tenantId },
      select: {
        id: true,
        name: true,
        carrierKey: true,
        active: true,
        isDefault: true,
        createdAt: true,
      },
      take: 20,
    })
    return {
      ok: true,
      data: accounts,
      entities: accounts.map((a) => ({
        type: 'carrier' as const,
        id: a.id,
        label: a.name || a.carrierKey,
      })),
      missing: accounts.length ? undefined : ['carriers'],
    }
  }

  private searchHelp(q: string): AiToolResult {
    const docs = searchHelpDocs(q)
    return {
      ok: true,
      data: docs.map((d) => ({ id: d.id, title: d.title, body: d.body })),
      entities: docs.map((d) => ({
        type: 'help' as const,
        id: d.id,
        label: d.title,
      })),
      missing: docs.length ? undefined : ['help'],
    }
  }

  private async getFinanceSnapshot(actor: AiToolActor): Promise<AiToolResult> {
    const [expenses, remittances, payables] = await Promise.all([
      this.prisma.financeExpense.count({
        where: { tenantId: actor.tenantId, deletedAt: null },
      }),
      this.prisma.financeRemittance.count({
        where: { tenantId: actor.tenantId },
      }),
      this.prisma.financePurchase.count({
        where: {
          tenantId: actor.tenantId,
          deletedAt: null,
          status: { in: ['SENT', 'PARTIALLY_RECEIVED', 'RECEIVED'] },
        },
      }),
    ])
    return {
      ok: true,
      data: { expenses, remittances, openPurchases: payables },
    }
  }
}
