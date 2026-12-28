import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import {
  FinanceMatchStatus,
  FinancePaymentMethod,
  FinanceRecurrence,
  FinanceRemittanceSource,
  MembershipRole,
  OrderStatus,
  Prisma,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { UpsellPointsService } from '../confirmation/upsell-points.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { auditFinanceWrite } from './finance-audit'
import {
  DEFAULT_EXPENSE_CATEGORIES,
  agingBucket,
  autoMatchRemittance,
  computeCommission,
  computePayrollNet,
  computePl,
  orderShippingCostMillimes,
  DELIVERED_STATUSES,
  type BonusTier,
} from './finance-math'
import { FinanceStorageService } from './finance-storage.service'
import { dinarsToMillimes, money } from './money'
import { moneyAmountText } from '../common/money-text'

type Actor = {
  userId: string
  role: MembershipRole
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
    private readonly storage: FinanceStorageService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private upsellPoints(): UpsellPointsService | null {
    try {
      return this.moduleRef.get(UpsellPointsService, { strict: false })
    } catch {
      return null
    }
  }

  async ensureDefaults(tenantId: string) {
    await this.prisma.tenantFinanceSettings.upsert({
      where: { tenantId },
      create: { tenantId },
      update: {},
    })
    const count = await this.prisma.financeExpenseCategory.count({
      where: { tenantId, deletedAt: null },
    })
    if (count === 0) {
      await this.prisma.financeExpenseCategory.createMany({
        data: DEFAULT_EXPENSE_CATEGORIES.map((c) => ({
          tenantId,
          key: c.key,
          nameFr: c.nameFr,
          nameEn: c.nameEn,
          nameAr: c.nameAr,
          sortOrder: c.sortOrder,
          isSystem: true,
        })),
      })
      return
    }
    const existing = await this.prisma.financeExpenseCategory.findMany({
      where: { tenantId, deletedAt: null },
      select: { key: true },
    })
    const have = new Set(existing.map((row) => row.key))
    const missing = DEFAULT_EXPENSE_CATEGORIES.filter((c) => !have.has(c.key))
    if (missing.length) {
      await this.prisma.financeExpenseCategory.createMany({
        data: missing.map((c) => ({
          tenantId,
          key: c.key,
          nameFr: c.nameFr,
          nameEn: c.nameEn,
          nameAr: c.nameAr,
          sortOrder: c.sortOrder,
          isSystem: true,
        })),
      })
    }
  }

  async getSettings(tenantId: string) {
    await this.ensureDefaults(tenantId)
    return this.prisma.tenantFinanceSettings.findUniqueOrThrow({ where: { tenantId } })
  }

  async updateSettings(
    tenantId: string,
    actor: Actor,
    patch: { payrollVisibleToAdmins?: boolean },
  ) {
    if (actor.role !== MembershipRole.OWNER) {
      throw new ForbiddenException(apiMessage('finance.ownerOnlySetting'))
    }
    await this.ensureDefaults(tenantId)
    const row = await this.prisma.tenantFinanceSettings.update({
      where: { tenantId },
      data: { payrollVisibleToAdmins: patch.payrollVisibleToAdmins },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.settings.update',
      entityType: 'TenantFinanceSettings',
      entityId: tenantId,
      metadata: patch,
    })
    return row
  }

  assertPayrollAccess(actor: Actor, payrollVisibleToAdmins: boolean) {
    if (actor.role === MembershipRole.OWNER) return
    if (actor.role === MembershipRole.TENANT_ADMIN && payrollVisibleToAdmins) return
    throw new ForbiddenException(apiMessage('finance.ownerOnlyPayroll'))
  }

  // ─── P&L ───────────────────────────────────────────────────────────

  async overview(
    tenantId: string,
    filters: { from: Date; to: Date; boutiqueId?: string | null; boutiqueIds?: string[] },
  ) {
    // Skip ensureDefaults on the hot path (categories/settings seeded on first finance visit).
    const boutiqueFilter = filters.boutiqueIds
      ? { boutiqueId: { in: filters.boutiqueIds } }
      : filters.boutiqueId
        ? { boutiqueId: filters.boutiqueId }
        : {}
    const orderWhere: Prisma.OrderWhereInput = {
      tenantId,
      createdAt: { gte: filters.from, lte: filters.to },
      ...boutiqueFilter,
    }
    const expenseBoutiqueSql = filters.boutiqueIds?.length
      ? Prisma.sql`AND "boutiqueId" IN (${Prisma.join(filters.boutiqueIds)})`
      : filters.boutiqueId
        ? Prisma.sql`AND "boutiqueId" = ${filters.boutiqueId}`
        : Prisma.empty

    // ≤3 queries: orders · expenses+payroll scalars · variant costs (joined via DISTINCT ids in SQL when possible).
    const [orders, periodScalars] = await Promise.all([
      this.prisma.order.findMany({
        where: orderWhere,
        select: {
          id: true,
          status: true,
          createdAt: true,
          total: true,
          codCollectedAmount: true,
          deliveryFee: true,
          returnFee: true,
          relanceFees: true,
          otherFees: true,
          shippingTotalCost: true,
          boutiqueId: true,
          source: true,
          lines: true,
          isFree: true,
          freeReason: true,
        },
      }),
      this.prisma.$queryRaw<Array<{ expensesMillimes: bigint; payrollMillimes: bigint }>>`
        SELECT
          (
            SELECT COALESCE(SUM("amountMillimes"), 0)::bigint FROM "FinanceExpense"
            WHERE "tenantId" = ${tenantId}
              AND "deletedAt" IS NULL
              AND date >= ${filters.from}
              AND date <= ${filters.to}
              ${expenseBoutiqueSql}
          ) AS "expensesMillimes",
          (
            SELECT COALESCE(SUM(l."netMillimes"), 0)::bigint FROM "FinancePayrollLine" l
            INNER JOIN "FinancePayrollRun" r ON r.id = l."payrollRunId"
            WHERE r."tenantId" = ${tenantId}
              AND r."deletedAt" IS NULL
              AND r."paidAt" >= ${filters.from}
              AND r."paidAt" <= ${filters.to}
          ) AS "payrollMillimes"
      `,
    ])

    const variantIds = new Set<string>()
    for (const o of orders) {
      const lines = Array.isArray(o.lines) ? o.lines : []
      for (const raw of lines) {
        const line = raw as {
          variantId?: string
          bundleComponents?: Array<{ variantId?: string; componentVariantId?: string }>
        }
        if (line.variantId) variantIds.add(line.variantId)
        for (const c of line.bundleComponents ?? []) {
          const id = c.componentVariantId || c.variantId
          if (id) variantIds.add(id)
        }
      }
    }
    const variants =
      variantIds.size > 0
        ? await this.prisma.variant.findMany({
            where: { id: { in: [...variantIds] } },
            select: { id: true, costPrice: true },
          })
        : []
    const costByVariant = new Map(
      variants.map((v) => [v.id, dinarsToMillimes(v.costPrice)]),
    )

    const plOrders = orders.map((o) => {
      const lines = Array.isArray(o.lines) ? o.lines : []
      let cogs = 0
      for (const raw of lines) {
        const line = raw as {
          variantId?: string
          quantity?: number
          bundleComponents?: Array<{
            variantId?: string
            componentVariantId?: string
            qty?: number
            unitCost?: number | null
          }>
        }
        if (!line.variantId) continue
        const qty = Number(line.quantity) || 0
        const comps = line.bundleComponents ?? []
        if (comps.length) {
          for (const c of comps) {
            const id = c.componentVariantId || c.variantId
            if (!id) continue
            const unit =
              c.unitCost != null && Number.isFinite(Number(c.unitCost))
                ? dinarsToMillimes(c.unitCost)
                : (costByVariant.get(id) ?? 0)
            cogs += unit * (Number(c.qty) || 0) * qty
          }
          continue
        }
        cogs += (costByVariant.get(line.variantId) ?? 0) * qty
      }
      return {
        status: o.status,
        total: o.total,
        codCollectedAmount: o.codCollectedAmount,
        deliveryFee: o.deliveryFee,
        returnFee: o.returnFee,
        relanceFees: o.relanceFees,
        otherFees: o.otherFees,
        shippingTotalCost: o.shippingTotalCost,
        cogsMillimes: cogs,
        boutiqueId: o.boutiqueId,
        channelKey: o.source,
        isFree: o.isFree,
      }
    })

    const scalarRow = periodScalars[0]
    const expensesMillimes = Number(scalarRow?.expensesMillimes ?? 0)
    const payrollMillimes = Number(scalarRow?.payrollMillimes ?? 0)

    const pl = computePl({ orders: plOrders, expensesMillimes, payrollMillimes })

    const monthly = this.monthlySeriesFromOrders(orders)

    const byBoutique = new Map<string, number>()
    const byChannel = new Map<string, number>()
    for (const o of plOrders) {
      if (!DELIVERED_STATUSES.has(o.status) || o.isFree) continue
      const m = dinarsToMillimes(o.total)
      const b = o.boutiqueId ?? 'none'
      const c = o.channelKey ?? 'unknown'
      byBoutique.set(b, (byBoutique.get(b) ?? 0) + m)
      byChannel.set(c, (byChannel.get(c) ?? 0) + m)
    }

    const marketingMap = new Map<string, { reason: string; month: string; cogs: number; delivery: number; count: number }>()
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i]!
      if (!o.isFree) continue
      const month = `${o.createdAt.getUTCFullYear()}-${String(o.createdAt.getUTCMonth() + 1).padStart(2, '0')}`
      const reason = (o.freeReason ?? 'OTHER').split(':')[0]!.trim() || 'OTHER'
      const key = `${reason}|${month}`
      const row = marketingMap.get(key) ?? { reason, month, cogs: 0, delivery: 0, count: 0 }
      row.cogs += plOrders[i]?.cogsMillimes ?? 0
      row.delivery += orderShippingCostMillimes(plOrders[i]!)
      row.count += 1
      marketingMap.set(key, row)
    }

    return {
      currency: 'TND',
      period: { from: filters.from.toISOString(), to: filters.to.toISOString() },
      kpis: {
        revenueDelivered: money(pl.revenueDeliveredMillimes),
        collected: money(pl.collectedMillimes),
        toCollect: money(pl.toCollectMillimes),
        cogs: money(pl.cogsMillimes),
        shippingCosts: money(pl.shippingCostMillimes),
        expenses: money(pl.expensesMillimes),
        payroll: money(pl.payrollMillimes),
        net: money(pl.netMillimes),
        marginPct: pl.marginPct,
      },
      monthly,
      byBoutique: [...byBoutique.entries()].map(([id, amountMillimes]) => ({
        boutiqueId: id,
        ...money(amountMillimes),
      })),
      byChannel: [...byChannel.entries()].map(([key, amountMillimes]) => ({
        channel: key,
        ...money(amountMillimes),
      })),
      marketingFree: [...marketingMap.values()]
        .sort((a, b) => a.month.localeCompare(b.month) || a.reason.localeCompare(b.reason))
        .map((r) => ({
          reason: r.reason,
          month: r.month,
          count: r.count,
          cogs: money(r.cogs),
          delivery: money(r.delivery),
        })),
      internalReleases: await this.internalReleaseReport(tenantId, filters.from, filters.to),
    }
  }

  private async internalReleaseReport(tenantId: string, from: Date, to: Date) {
    const rows = await this.prisma.internalRelease.findMany({
      where: {
        tenantId,
        stockOutAt: { gte: from, lte: to },
        status: { in: ['HANDED_OVER', 'SIGNED', 'RETURNED', 'OVERDUE'] },
      },
      select: {
        beneficiaryName: true,
        organisation: true,
        campaign: true,
        stockOutAt: true,
        cogsAmount: true,
        deliveryCost: true,
      },
    })
    const map = new Map<
      string,
      { beneficiary: string; organisation: string; campaign: string; month: string; count: number; cogs: number; delivery: number }
    >()
    for (const row of rows) {
      const at = row.stockOutAt ?? from
      const month = `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`
      const beneficiary = row.beneficiaryName
      const organisation = row.organisation ?? ''
      const campaign = row.campaign ?? ''
      const key = `${beneficiary}|${organisation}|${campaign}|${month}`
      const cur = map.get(key) ?? { beneficiary, organisation, campaign, month, count: 0, cogs: 0, delivery: 0 }
      cur.count += 1
      cur.cogs += dinarsToMillimes(row.cogsAmount)
      cur.delivery += dinarsToMillimes(row.deliveryCost)
      map.set(key, cur)
    }
    return [...map.values()]
      .sort((a, b) => a.month.localeCompare(b.month) || a.beneficiary.localeCompare(b.beneficiary))
      .map((r) => ({
        beneficiary: r.beneficiary,
        organisation: r.organisation,
        campaign: r.campaign,
        month: r.month,
        count: r.count,
        cogs: money(r.cogs),
        delivery: money(r.delivery),
      }))
  }

  private monthlySeriesFromOrders(
    orders: Array<{
      status: OrderStatus
      createdAt: Date
      total: Prisma.Decimal | number
      deliveryFee: Prisma.Decimal | number | null
      returnFee: Prisma.Decimal | number | null
      relanceFees: Prisma.Decimal | number | null
      otherFees: Prisma.Decimal | number | null
      shippingTotalCost: Prisma.Decimal | number | null
    }>,
  ) {
    const delivered = new Set<OrderStatus>([
      OrderStatus.DELIVERED,
      OrderStatus.PAID,
      OrderStatus.PARTIALLY_DELIVERED,
    ])
    const map = new Map<string, { revenue: number; shipping: number }>()
    for (const o of orders) {
      if (!delivered.has(o.status)) continue
      const key = `${o.createdAt.getUTCFullYear()}-${String(o.createdAt.getUTCMonth() + 1).padStart(2, '0')}`
      const row = map.get(key) ?? { revenue: 0, shipping: 0 }
      row.revenue += (o as { isFree?: boolean }).isFree ? 0 : dinarsToMillimes(o.total)
      row.shipping += o.shippingTotalCost
        ? dinarsToMillimes(o.shippingTotalCost)
        : dinarsToMillimes(o.deliveryFee) +
          dinarsToMillimes(o.returnFee) +
          dinarsToMillimes(o.relanceFees) +
          dinarsToMillimes(o.otherFees)
      map.set(key, row)
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({
        month,
        revenue: money(v.revenue),
        costs: money(v.shipping),
        net: money(v.revenue - v.shipping),
      }))
  }

  // ─── Remittances / reconciliation ─────────────────────────────────

  async listRemittances(tenantId: string, filters?: { boutiqueId?: string | null; boutiqueIds?: string[] }) {
    let idFilter: { id: { in: string[] } } | Record<string, never> = {}
    const ids = filters?.boutiqueIds ?? (filters?.boutiqueId ? [filters.boutiqueId] : null)
    if (ids) {
      // Remittances carry no store: keep those that settle at least one order of the store(s).
      const rows = await this.prisma.$queryRaw<Array<{ remittanceId: string }>>`
        SELECT DISTINCT m."remittanceId" AS "remittanceId"
        FROM "FinanceRemittanceMatch" m
        JOIN "Order" o ON o."id" = m."orderId"
        WHERE o."tenantId" = ${tenantId} AND o."boutiqueId" IN (${Prisma.join(ids)})
      `
      idFilter = { id: { in: rows.map((r) => r.remittanceId) } }
    }
    return this.prisma.financeRemittance.findMany({
      where: { tenantId, deletedAt: null, ...idFilter },
      orderBy: { date: 'desc' },
      include: { matches: true },
    })
  }

  async createRemittance(
    tenantId: string,
    actor: Actor,
    body: {
      date: string
      amountMillimes: number
      reference?: string
      carrierAccountId?: string
      fulfillmentAccountId?: string
      scopeKey?: string
      feesMillimes?: number
      note?: string
      source?: FinanceRemittanceSource
      externalId?: string
      autoMatch?: boolean
    },
  ) {
    if (!Number.isFinite(body.amountMillimes) || body.amountMillimes <= 0) {
      throw new BadRequestException(apiMessage('finance.invalidAmount'))
    }
    const remittance = await this.prisma.financeRemittance.create({
      data: {
        tenantId,
        date: new Date(body.date),
        amountMillimes: Math.trunc(body.amountMillimes),
        reference: body.reference?.trim() || null,
        carrierAccountId: body.carrierAccountId || null,
        fulfillmentAccountId: body.fulfillmentAccountId || null,
        scopeKey: body.scopeKey || null,
        feesMillimes: body.feesMillimes ?? 0,
        note: body.note || null,
        source: body.source ?? FinanceRemittanceSource.MANUAL,
        externalId: body.externalId || null,
        createdById: actor.userId,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.remittance.create',
      entityType: 'FinanceRemittance',
      entityId: remittance.id,
    })
    if (body.autoMatch !== false) {
      await this.autoMatchAndApply(tenantId, actor, remittance.id)
    }
    return this.prisma.financeRemittance.findUniqueOrThrow({
      where: { id: remittance.id },
      include: { matches: true },
    })
  }

  async autoMatchAndApply(tenantId: string, actor: Actor, remittanceId: string) {
    const rem = await this.prisma.financeRemittance.findFirst({
      where: { id: remittanceId, tenantId, deletedAt: null },
      include: { matches: true },
    })
    if (!rem) throw new NotFoundException(apiMessage('finance.payoutNotFound'))

    const unpaid = await this.prisma.order.findMany({
      where: {
        tenantId,
        status: { in: [OrderStatus.DELIVERED, OrderStatus.PARTIALLY_DELIVERED] },
        ...(rem.carrierAccountId ? { carrierAccountId: rem.carrierAccountId } : {}),
        ...(rem.fulfillmentAccountId
          ? { fulfillmentAccountId: rem.fulfillmentAccountId }
          : {}),
      },
      select: {
        id: true,
        total: true,
        carrierRef: true,
        trackingNumber: true,
        fulfillmentExternalId: true,
      },
    })
    const candidates = unpaid.map((o) => ({
      orderId: o.id,
      refs: [o.carrierRef, o.trackingNumber, o.fulfillmentExternalId].filter(
        (x): x is string => Boolean(x),
      ),
      expectedMillimes: dinarsToMillimes(o.total),
    }))
    const hits = autoMatchRemittance({
      reference: rem.reference,
      amountMillimes: rem.amountMillimes,
      candidates,
    })
    for (const hit of hits) {
      await this.matchOrders(tenantId, actor, remittanceId, [
        { orderId: hit.orderId, amountMillimes: hit.amountMillimes },
      ])
    }
    return hits
  }

  async matchOrders(
    tenantId: string,
    actor: Actor,
    remittanceId: string,
    links: Array<{ orderId: string; amountMillimes: number }>,
  ) {
    const rem = await this.prisma.financeRemittance.findFirst({
      where: { id: remittanceId, tenantId, deletedAt: null },
      include: { matches: true },
    })
    if (!rem) throw new NotFoundException(apiMessage('finance.payoutNotFound'))

    for (const link of links) {
      const order = await this.prisma.order.findFirst({
        where: { id: link.orderId, tenantId },
      })
      if (!order) throw new NotFoundException(apiMessage('finance.orderNotFound', { orderId: link.orderId }))
      await this.prisma.financeRemittanceMatch.upsert({
        where: {
          remittanceId_orderId: { remittanceId, orderId: link.orderId },
        },
        create: {
          remittanceId,
          orderId: link.orderId,
          amountMillimes: Math.trunc(link.amountMillimes),
          autoMatched: false,
        },
        update: { amountMillimes: Math.trunc(link.amountMillimes) },
      })
      if (order.status !== OrderStatus.PAID) {
        await this.transitions.transition(order.id, OrderStatus.PAID, {
          tenantId,
          actorUserId: actor.userId,
          actorRole: actor.role,
          source: 'reconciliation',
          codCollection: {
            amount: link.amountMillimes / 1000,
            reference: rem.reference || rem.id,
          },
        })
      }
    }

    const matches = await this.prisma.financeRemittanceMatch.findMany({
      where: { remittanceId },
    })
    const matchedSum = matches.reduce((s, m) => s + m.amountMillimes, 0)
    const status: FinanceMatchStatus =
      matchedSum <= 0
        ? FinanceMatchStatus.UNMATCHED
        : matchedSum >= rem.amountMillimes
          ? FinanceMatchStatus.MATCHED
          : FinanceMatchStatus.PARTIAL
    await this.prisma.financeRemittance.update({
      where: { id: remittanceId },
      data: { matchStatus: status },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.remittance.match',
      entityType: 'FinanceRemittance',
      entityId: remittanceId,
      metadata: { links, status },
    })
    return this.prisma.financeRemittance.findUniqueOrThrow({
      where: { id: remittanceId },
      include: { matches: true },
    })
  }

  async reconciliationSummary(tenantId: string, filters?: { boutiqueId?: string | null; boutiqueIds?: string[] }) {
    const boutiqueFilter = filters?.boutiqueIds
      ? { boutiqueId: { in: filters.boutiqueIds } }
      : filters?.boutiqueId
        ? { boutiqueId: filters.boutiqueId }
        : {}
    const delivered = await this.prisma.order.findMany({
      where: {
        tenantId,
        ...boutiqueFilter,
        status: {
          in: [OrderStatus.DELIVERED, OrderStatus.PARTIALLY_DELIVERED, OrderStatus.PAID],
        },
      },
      select: {
        id: true,
        status: true,
        total: true,
        deliveryFee: true,
        shippingTotalCost: true,
        carrierAccountId: true,
        fulfillmentAccountId: true,
        carrier: true,
        updatedAt: true,
        costDiscrepancy: true,
        costDiscrepancyAmount: true,
      },
    })

    const byCarrier = new Map<
      string,
      {
        key: string
        deliveredCount: number
        expectedCodMillimes: number
        feesMillimes: number
        expectedNetMillimes: number
      }
    >()
    for (const o of delivered) {
      const key =
        o.carrierAccountId ||
        o.fulfillmentAccountId ||
        o.carrier ||
        'unknown'
      const row = byCarrier.get(key) ?? {
        key,
        deliveredCount: 0,
        expectedCodMillimes: 0,
        feesMillimes: 0,
        expectedNetMillimes: 0,
      }
      row.deliveredCount += 1
      const cod = dinarsToMillimes(o.total)
      const fees = o.shippingTotalCost
        ? dinarsToMillimes(o.shippingTotalCost)
        : dinarsToMillimes(o.deliveryFee)
      row.expectedCodMillimes += cod
      row.feesMillimes += fees
      row.expectedNetMillimes += cod - fees
      byCarrier.set(key, row)
    }

    const now = new Date()
    const unpaid = delivered.filter((o) => o.status !== OrderStatus.PAID)
    const aging: Record<string, number> = { '0-7': 0, '8-15': 0, '16-30': 0, '30+': 0 }
    for (const o of unpaid) {
      aging[agingBucket(o.updatedAt, now)] += 1
    }

    const discrepancies = delivered
      .filter((o) => o.costDiscrepancy)
      .map((o) => ({
        orderId: o.id,
        amountMillimes: dinarsToMillimes(o.costDiscrepancyAmount),
        type: 'fee_above_tariff',
      }))

    return {
      byCarrier: [...byCarrier.values()].map((r) => ({
        ...r,
        expectedCod: money(r.expectedCodMillimes),
        fees: money(r.feesMillimes),
        expectedNet: money(r.expectedNetMillimes),
      })),
      aging,
      discrepancies,
      unpaidCount: unpaid.length,
    }
  }

  // ─── Expenses ─────────────────────────────────────────────────────

  async listCategories(tenantId: string) {
    await this.ensureDefaults(tenantId)
    return this.prisma.financeExpenseCategory.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
    })
  }

  /** A store id from the client must belong to this workspace. */
  private async assertOwnBoutique(tenantId: string, boutiqueId?: string | null) {
    if (!boutiqueId) return
    const ok = await this.prisma.boutique.count({ where: { id: boutiqueId, tenantId } })
    if (!ok) throw new BadRequestException(apiMessage('common.invalid', { field: 'boutiqueId' }))
  }

  async listExpenses(
    tenantId: string,
    filters?: { from?: Date; to?: Date; boutiqueId?: string | null; boutiqueIds?: string[] },
  ) {
    const boutiqueFilter = filters?.boutiqueIds
      ? { boutiqueId: { in: filters.boutiqueIds } }
      : filters?.boutiqueId
        ? { boutiqueId: filters.boutiqueId }
        : {}
    return this.prisma.financeExpense.findMany({
      where: {
        tenantId,
        deletedAt: null,
        // A selected store shows its own expenses only; shared ones (no store) stay in « Toutes ».
        ...boutiqueFilter,
        ...(filters?.from || filters?.to
          ? {
              date: {
                ...(filters.from ? { gte: filters.from } : {}),
                ...(filters.to ? { lte: filters.to } : {}),
              },
            }
          : {}),
      },
      orderBy: { date: 'desc' },
      include: { category: true },
    })
  }

  async createExpense(
    tenantId: string,
    actor: Actor,
    body: {
      date: string
      categoryId: string
      amountMillimes: number
      boutiqueId?: string | null
      paymentMethod?: FinancePaymentMethod
      supplier?: string
      supplierId?: string | null
      note?: string
      attachmentId?: string
    },
  ) {
    if (!Number.isFinite(body.amountMillimes) || body.amountMillimes <= 0) {
      throw new BadRequestException(apiMessage('finance.invalidAmount'))
    }
    await this.assertOwnBoutique(tenantId, body.boutiqueId)
    let supplierId = body.supplierId?.trim() || null
    let supplierLabel = body.supplier?.trim() || null
    if (supplierId) {
      const s = await this.prisma.financeSupplier.findFirst({
        where: { id: supplierId, tenantId, deletedAt: null },
        select: { id: true, name: true },
      })
      if (!s) throw new NotFoundException(apiMessage('finance.supplierNotFound'))
      supplierId = s.id
      if (!supplierLabel) supplierLabel = s.name
    }
    const row = await this.prisma.financeExpense.create({
      data: {
        tenantId,
        date: new Date(body.date),
        categoryId: body.categoryId,
        amountMillimes: Math.trunc(body.amountMillimes),
        boutiqueId: body.boutiqueId || null,
        paymentMethod: body.paymentMethod ?? FinancePaymentMethod.CASH,
        supplier: supplierLabel,
        supplierId,
        note: body.note || null,
        attachmentId: body.attachmentId || null,
        createdById: actor.userId,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.expense.create',
      entityType: 'FinanceExpense',
      entityId: row.id,
    })
    return row
  }

  async softDeleteExpense(tenantId: string, actor: Actor, id: string) {
    const row = await this.prisma.financeExpense.findFirst({
      where: { id, tenantId, deletedAt: null },
    })
    if (!row) throw new NotFoundException()
    await this.prisma.financeExpense.update({
      where: { id },
      data: { deletedAt: new Date() },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.expense.delete',
      entityType: 'FinanceExpense',
      entityId: id,
    })
    return { ok: true }
  }

  async createRecurring(
    tenantId: string,
    actor: Actor,
    body: {
      categoryId: string
      amountMillimes: number
      recurrence: FinanceRecurrence
      nextRunAt: string
      boutiqueId?: string
      paymentMethod?: FinancePaymentMethod
      supplier?: string
      supplierId?: string | null
      note?: string
    },
  ) {
    await this.assertOwnBoutique(tenantId, body.boutiqueId)
    let supplierId = body.supplierId?.trim() || null
    let supplierLabel = body.supplier?.trim() || null
    if (supplierId) {
      const s = await this.prisma.financeSupplier.findFirst({
        where: { id: supplierId, tenantId, deletedAt: null },
        select: { id: true, name: true },
      })
      if (!s) throw new NotFoundException(apiMessage('finance.supplierNotFound'))
      supplierId = s.id
      if (!supplierLabel) supplierLabel = s.name
    }
    const row = await this.prisma.financeRecurringExpense.create({
      data: {
        tenantId,
        categoryId: body.categoryId,
        amountMillimes: Math.trunc(body.amountMillimes),
        recurrence: body.recurrence,
        nextRunAt: new Date(body.nextRunAt),
        boutiqueId: body.boutiqueId || null,
        paymentMethod: body.paymentMethod ?? FinancePaymentMethod.CASH,
        supplier: supplierLabel,
        supplierId,
        note: body.note || null,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.recurring.create',
      entityType: 'FinanceRecurringExpense',
      entityId: row.id,
    })
    return row
  }

  /** Crée les dépenses dues (à appeler périodiquement / à la lecture). */
  async runDueRecurring(tenantId: string, actorUserId?: string) {
    const now = new Date()
    const due = await this.prisma.financeRecurringExpense.findMany({
      where: { tenantId, active: true, deletedAt: null, nextRunAt: { lte: now } },
    })
    const created = []
    for (const r of due) {
      const exp = await this.prisma.financeExpense.create({
        data: {
          tenantId,
          date: r.nextRunAt,
          categoryId: r.categoryId,
          amountMillimes: r.amountMillimes,
          boutiqueId: r.boutiqueId,
          paymentMethod: r.paymentMethod,
          supplier: r.supplier,
          note: r.note,
          recurringId: r.id,
          createdById: actorUserId,
        },
      })
      const next = new Date(r.nextRunAt)
      if (r.recurrence === FinanceRecurrence.WEEKLY) next.setUTCDate(next.getUTCDate() + 7)
      else next.setUTCMonth(next.getUTCMonth() + 1)
      await this.prisma.financeRecurringExpense.update({
        where: { id: r.id },
        data: { nextRunAt: next },
      })
      created.push(exp)
    }
    return created
  }

  expensesToCsv(rows: Array<Record<string, unknown>>): string {
    if (rows.length === 0) return 'date,category,amountTnd,supplier,note\n'
    const headers = Object.keys(rows[0]!)
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    return [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join(
      '\n',
    )
  }

  // ─── Payroll ──────────────────────────────────────────────────────

  async listEmployees(tenantId: string) {
    return this.prisma.financeEmployee.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { fullName: 'asc' },
    })
  }

  async upsertEmployee(
    tenantId: string,
    actor: Actor,
    body: {
      id?: string
      userId?: string | null
      fullName: string
      roleLabel?: string
      monthlySalaryMillimes: number
      startDate: string
      paymentMethod?: FinancePaymentMethod
      active?: boolean
    },
  ) {
    const data = {
      userId: body.userId || null,
      fullName: body.fullName.trim(),
      roleLabel: body.roleLabel || null,
      monthlySalaryMillimes: Math.trunc(body.monthlySalaryMillimes),
      startDate: new Date(body.startDate),
      paymentMethod: body.paymentMethod ?? FinancePaymentMethod.BANK_TRANSFER,
      active: body.active ?? true,
    }
    const row = body.id
      ? await this.prisma.financeEmployee.update({
          where: { id: body.id },
          data,
        })
      : await this.prisma.financeEmployee.create({
          data: { tenantId, ...data },
        })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: body.id ? 'finance.employee.update' : 'finance.employee.create',
      entityType: 'FinanceEmployee',
      entityId: row.id,
    })
    return row
  }

  async saveCommissionRule(
    tenantId: string,
    actor: Actor,
    body: {
      id?: string
      employeeId?: string | null
      workTeamId?: string | null
      name: string
      perConfirmedMillimes?: number
      perDeliveredMillimes?: number
      bonusTiers?: BonusTier[]
      active?: boolean
    },
  ) {
    const data = {
      employeeId: body.employeeId || null,
      workTeamId: body.workTeamId || null,
      name: body.name,
      perConfirmedMillimes: body.perConfirmedMillimes ?? 0,
      perDeliveredMillimes: body.perDeliveredMillimes ?? 0,
      bonusTiersJson: body.bonusTiers ?? undefined,
      active: body.active ?? true,
    }
    const row = body.id
      ? await this.prisma.financeCommissionRule.update({ where: { id: body.id }, data })
      : await this.prisma.financeCommissionRule.create({ data: { tenantId, ...data } })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.commission.save',
      entityType: 'FinanceCommissionRule',
      entityId: row.id,
    })
    return row
  }

  async createAdvance(
    tenantId: string,
    actor: Actor,
    body: { employeeId: string; date: string; amountMillimes: number; note?: string },
  ) {
    const row = await this.prisma.financeSalaryAdvance.create({
      data: {
        tenantId,
        employeeId: body.employeeId,
        date: new Date(body.date),
        amountMillimes: Math.trunc(body.amountMillimes),
        note: body.note || null,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.advance.create',
      entityType: 'FinanceSalaryAdvance',
      entityId: row.id,
    })
    return row
  }

  async buildPayrollRun(tenantId: string, actor: Actor, periodMonthIso: string) {
    const periodMonth = new Date(periodMonthIso)
    periodMonth.setUTCDate(1)
    periodMonth.setUTCHours(0, 0, 0, 0)
    const periodEnd = new Date(periodMonth)
    periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1)

    const [employees, sharedRules, teamMembers] = await Promise.all([
      this.prisma.financeEmployee.findMany({
        where: { tenantId, deletedAt: null, active: true },
        include: { commissionRules: { where: { deletedAt: null, active: true } } },
      }),
      this.prisma.financeCommissionRule.findMany({
        where: { tenantId, employeeId: null, deletedAt: null, active: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.workTeamMember.findMany({
        where: { team: { tenantId } },
        select: { userId: true, teamId: true },
      }),
    ])
    const teamsByUser = new Map<string, string[]>()
    for (const tm of teamMembers) {
      const arr = teamsByUser.get(tm.userId) ?? []
      arr.push(tm.teamId)
      teamsByUser.set(tm.userId, arr)
    }

    let run = await this.prisma.financePayrollRun.findUnique({
      where: { tenantId_periodMonth: { tenantId, periodMonth } },
    })
    if (!run) {
      run = await this.prisma.financePayrollRun.create({
        data: { tenantId, periodMonth, createdById: actor.userId },
      })
    }

    await this.prisma.financePayrollLine.deleteMany({ where: { payrollRunId: run.id } })

    for (const emp of employees) {
      const userTeams = emp.userId ? (teamsByUser.get(emp.userId) ?? []) : []
      const rule =
        emp.commissionRules[0] ??
        sharedRules.find((r) => r.workTeamId && userTeams.includes(r.workTeamId)) ??
        sharedRules.find((r) => !r.workTeamId)
      let confirmedCount = 0
      let deliveredCount = 0
      if (emp.userId) {
        // Commissions are company-wide across every brand (Boutique) the agent handled.
        confirmedCount = await this.prisma.orderStatusHistory.count({
          where: {
            order: { tenantId },
            toStatus: OrderStatus.CONFIRMED,
            actorUserId: emp.userId,
            createdAt: { gte: periodMonth, lt: periodEnd },
          },
        })
        deliveredCount = await this.prisma.order.count({
          where: {
            tenantId,
            status: { in: [OrderStatus.DELIVERED, OrderStatus.PAID, OrderStatus.PARTIALLY_DELIVERED] },
            updatedAt: { gte: periodMonth, lt: periodEnd },
            OR: [
              { assignedUserId: emp.userId },
              {
                assignedUserId: null,
                statusHistory: {
                  some: { toStatus: OrderStatus.CONFIRMED, actorUserId: emp.userId },
                },
              },
              {
                assignedUserId: null,
                confirmationAttempts: {
                  some: { agentUserId: emp.userId, outcome: 'confirmed', undoneAt: null },
                },
              },
            ],
          },
        })
      }
      const commission = computeCommission({
        confirmedCount,
        deliveredCount,
        perConfirmedMillimes: rule?.perConfirmedMillimes ?? 0,
        perDeliveredMillimes: rule?.perDeliveredMillimes ?? 0,
        bonusTiers: (rule?.bonusTiersJson as BonusTier[] | null) ?? null,
      })
      let upsellBonusMillimes = 0
      let upsellBreakdown: Record<string, unknown> = {}
      const upsellSvc = this.upsellPoints()
      if (emp.userId && upsellSvc) {
        const upsell = await upsellSvc.payrollBonusMillimes(
          tenantId,
          emp.userId,
          periodMonth,
          periodEnd,
        )
        upsellBonusMillimes = upsell.millimes
        upsellBreakdown = {
          upsellPoints: upsell.points,
          upsellTndPerPoint: upsell.tndPerPoint,
          upsellBonusMillimes,
          upsellLedgerIds: upsell.ledgerIds,
        }
      }
      const advancesAgg = await this.prisma.financeSalaryAdvance.aggregate({
        where: {
          tenantId,
          employeeId: emp.id,
          deletedAt: null,
          repaidInRunId: null,
          date: { lt: periodEnd },
        },
        _sum: { amountMillimes: true },
      })
      const advancesMillimes = advancesAgg._sum.amountMillimes ?? 0
      const bonusMillimes = commission.bonusMillimes + upsellBonusMillimes
      const net = computePayrollNet({
        baseMillimes: emp.monthlySalaryMillimes,
        commissionsMillimes: commission.commissionsMillimes,
        bonusMillimes,
        advancesMillimes,
      })
      await this.prisma.financePayrollLine.create({
        data: {
          payrollRunId: run.id,
          employeeId: emp.id,
          baseMillimes: emp.monthlySalaryMillimes,
          commissionsMillimes: commission.commissionsMillimes,
          bonusMillimes,
          advancesMillimes,
          netMillimes: net,
          breakdownJson: {
            ...commission.breakdown,
            ...upsellBreakdown,
          } as Prisma.InputJsonValue,
        },
      })
    }

    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.payroll.build',
      entityType: 'FinancePayrollRun',
      entityId: run.id,
    })
    return this.prisma.financePayrollRun.findUniqueOrThrow({
      where: { id: run.id },
      include: { lines: { include: { employee: true } } },
    })
  }

  async markPayrollPaid(tenantId: string, actor: Actor, runId: string) {
    const run = await this.prisma.financePayrollRun.findFirst({
      where: { id: runId, tenantId, deletedAt: null },
      include: { lines: true },
    })
    if (!run) throw new NotFoundException()
    if (run.paidAt) return run

    const categories = await this.listCategories(tenantId)
    const payrollCat = categories.find((c) => c.key === 'payroll')
    if (!payrollCat) throw new BadRequestException(apiMessage('finance.salaryCategoryMissing'))

    const total = run.lines.reduce((s, l) => s + l.netMillimes, 0)
    await this.prisma.$transaction(async (tx) => {
      await tx.financePayrollRun.update({
        where: { id: runId },
        data: { paidAt: new Date(), status: 'PAID' },
      })
      await tx.financeExpense.create({
        data: {
          tenantId,
          date: new Date(),
          categoryId: payrollCat.id,
          amountMillimes: total,
          paymentMethod: FinancePaymentMethod.BANK_TRANSFER,
          note: `Paie ${run.periodMonth.toISOString().slice(0, 7)}`,
          payrollRunId: runId,
          createdById: actor.userId,
        },
      })
      await tx.financeSalaryAdvance.updateMany({
        where: {
          tenantId,
          employeeId: { in: run.lines.map((l) => l.employeeId) },
          repaidInRunId: null,
          deletedAt: null,
        },
        data: { repaidInRunId: runId },
      })
    })
    const ledgerIds = run.lines.flatMap((l) => {
      const b = l.breakdownJson as { upsellLedgerIds?: string[] } | null
      return Array.isArray(b?.upsellLedgerIds) ? b!.upsellLedgerIds! : []
    })
    if (ledgerIds.length) {
      await this.upsellPoints()?.markLedgersPaid(ledgerIds, runId)
    }
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.payroll.paid',
      entityType: 'FinancePayrollRun',
      entityId: runId,
    })
    return this.prisma.financePayrollRun.findUniqueOrThrow({
      where: { id: runId },
      include: { lines: { include: { employee: true } } },
    })
  }

  async getPayrollRun(tenantId: string, runId: string) {
    return this.prisma.financePayrollRun.findFirst({
      where: { id: runId, tenantId, deletedAt: null },
      include: { lines: { include: { employee: true } } },
    })
  }

  payrollSummaryText(run: {
    periodMonth: Date
    lines: Array<{
      employee: { fullName: string }
      baseMillimes: number
      commissionsMillimes: number
      bonusMillimes: number
      advancesMillimes: number
      netMillimes: number
    }>
  }): string {
    const month = run.periodMonth.toISOString().slice(0, 7)
    const lines = [
      `Fiche de paie récapitulative — ${month}`,
      `(Document de gestion After Lead — non juridique)`,
      '',
      ...run.lines.map(
        (l) =>
          `${l.employee.fullName}: base ${moneyAmountText(l.baseMillimes / 1000)} + comm ${moneyAmountText(l.commissionsMillimes / 1000)} + bonus ${moneyAmountText(l.bonusMillimes / 1000)} − avances ${moneyAmountText(l.advancesMillimes / 1000)} = net ${moneyAmountText(l.netMillimes / 1000)} TND`,
      ),
    ]
    return lines.join('\n')
  }

  // ─── Reports ──────────────────────────────────────────────────────

  async reports(
    tenantId: string,
    filters: { from: Date; to: Date; boutiqueId?: string; boutiqueIds?: string[] },
  ) {
    const overview = await this.overview(tenantId, filters)
    const hasBoutiqueScope = Boolean(filters.boutiqueIds || filters.boutiqueId)
    let cashIn = 0
    if (hasBoutiqueScope) {
      const orderIds = (
        await this.prisma.order.findMany({
          where: {
            tenantId,
            ...(filters.boutiqueIds
              ? { boutiqueId: { in: filters.boutiqueIds } }
              : { boutiqueId: filters.boutiqueId }),
          },
          select: { id: true },
        })
      ).map((o) => o.id)
      if (orderIds.length > 0) {
        const matched = await this.prisma.financeRemittanceMatch.aggregate({
          where: {
            orderId: { in: orderIds },
            remittance: {
              tenantId,
              deletedAt: null,
              date: { gte: filters.from, lte: filters.to },
            },
          },
          _sum: { amountMillimes: true },
        })
        cashIn = matched._sum.amountMillimes ?? 0
      }
    } else {
      const remittances = await this.prisma.financeRemittance.findMany({
        where: {
          tenantId,
          deletedAt: null,
          date: { gte: filters.from, lte: filters.to },
        },
      })
      cashIn = remittances.reduce((s, r) => s + r.amountMillimes, 0)
    }
    const expenses = await this.listExpenses(tenantId, filters)
    const supplierPayments = await this.prisma.financeSupplierPayment.findMany({
      where: {
        tenantId,
        deletedAt: null,
        date: { gte: filters.from, lte: filters.to },
      },
    })
    const cashOutExpenses = expenses.reduce((s, e) => s + e.amountMillimes, 0)
    const cashOutPurchases = supplierPayments.reduce((s, p) => s + p.amountMillimes, 0)

    return {
      pl: overview,
      cashFlow: {
        in: money(cashIn),
        outExpenses: money(cashOutExpenses),
        outPurchases: money(cashOutPurchases),
        outSalaries: overview.kpis.payroll,
        net: money(cashIn - cashOutExpenses - cashOutPurchases - overview.kpis.payroll.amountMillimes),
      },
    }
  }

  // ─── Attachments ──────────────────────────────────────────────────

  async uploadAttachment(
    tenantId: string,
    actor: Actor,
    file: { originalname: string; mimetype: string; buffer: Buffer },
  ) {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    if (!allowed.includes(file.mimetype)) {
      throw new BadRequestException(apiMessage('finance.unsupportedFileType'))
    }
    const stored = await this.storage.putPrivate({
      tenantId,
      fileName: file.originalname,
      mimeType: file.mimetype,
      buffer: file.buffer,
    })
    const row = await this.prisma.financeAttachment.create({
      data: {
        tenantId,
        storageKey: stored.storageKey,
        fileName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: stored.sizeBytes,
        createdById: actor.userId,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.attachment.create',
      entityType: 'FinanceAttachment',
      entityId: row.id,
    })
    return {
      ...row,
      signedUrl: this.storage.signedUrl(row.storageKey),
    }
  }
}
