import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  FinanceMatchStatus,
  FinancePaymentMethod,
  FinanceRecurrence,
  FinanceRemittanceSource,
  MembershipRole,
  OrderStatus,
  Prisma,
} from '@prisma/client'

import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { StockService } from '../inventory/stock.service'
import { auditFinanceWrite } from './finance-audit'
import {
  DEFAULT_EXPENSE_CATEGORIES,
  agingBucket,
  allocateExtraCosts,
  autoMatchRemittance,
  computeCommission,
  computePayrollNet,
  computePl,
  DELIVERED_STATUSES,
  type BonusTier,
  weightedAverageCost,
} from './finance-math'
import { FinanceStorageService } from './finance-storage.service'
import { dinarsToMillimes, money } from './money'

type Actor = {
  userId: string
  role: MembershipRole
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
    private readonly stock: StockService,
    private readonly storage: FinanceStorageService,
  ) {}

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
      throw new ForbiddenException('Seul le propriétaire peut modifier ce réglage.')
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
    throw new ForbiddenException('Salaires & commissions réservés au propriétaire.')
  }

  // ─── P&L ───────────────────────────────────────────────────────────

  async overview(
    tenantId: string,
    filters: { from: Date; to: Date; boutiqueId?: string | null },
  ) {
    await this.ensureDefaults(tenantId)
    const orderWhere: Prisma.OrderWhereInput = {
      tenantId,
      createdAt: { gte: filters.from, lte: filters.to },
      ...(filters.boutiqueId
        ? { boutiqueId: filters.boutiqueId }
        : {}),
    }
    const orders = await this.prisma.order.findMany({
      where: orderWhere,
      select: {
        id: true,
        status: true,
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
      },
    })

    const variantIds = new Set<string>()
    for (const o of orders) {
      const lines = Array.isArray(o.lines) ? o.lines : []
      for (const raw of lines) {
        const line = raw as { variantId?: string }
        if (line.variantId) variantIds.add(line.variantId)
      }
    }
    const variants = await this.prisma.variant.findMany({
      where: { id: { in: [...variantIds] } },
      select: { id: true, costPrice: true },
    })
    const costByVariant = new Map(
      variants.map((v) => [v.id, dinarsToMillimes(v.costPrice)]),
    )

    const plOrders = orders.map((o) => {
      const lines = Array.isArray(o.lines) ? o.lines : []
      let cogs = 0
      for (const raw of lines) {
        const line = raw as { variantId?: string; quantity?: number }
        if (!line.variantId) continue
        const qty = Number(line.quantity) || 0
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
      }
    })

    const expensesAgg = await this.prisma.financeExpense.aggregate({
      where: {
        tenantId,
        deletedAt: null,
        date: { gte: filters.from, lte: filters.to },
        ...(filters.boutiqueId ? { boutiqueId: filters.boutiqueId } : {}),
      },
      _sum: { amountMillimes: true },
    })
    const expensesMillimes = expensesAgg._sum.amountMillimes ?? 0

    const payrollAgg = await this.prisma.financePayrollLine.aggregate({
      where: {
        payrollRun: {
          tenantId,
          deletedAt: null,
          paidAt: { gte: filters.from, lte: filters.to },
        },
      },
      _sum: { netMillimes: true },
    })
    const payrollMillimes = payrollAgg._sum.netMillimes ?? 0

    const pl = computePl({ orders: plOrders, expensesMillimes, payrollMillimes })

    // Série mensuelle (12 mois glissants bornés à la période)
    const byMonth = new Map<string, { revenue: number; costs: number; net: number }>()
    for (const o of orders) {
      if (!DELIVERED_STATUSES.has(o.status)) continue
      // createdAt not in select — reload light: use filter month from total only via id skip
    }
    // Recalcul mensuel via requête dédiée
    const monthly = await this.monthlySeries(tenantId, filters)

    const byBoutique = new Map<string, number>()
    const byChannel = new Map<string, number>()
    for (const o of plOrders) {
      if (!DELIVERED_STATUSES.has(o.status)) continue
      const m = dinarsToMillimes(o.total)
      const b = o.boutiqueId ?? 'none'
      const c = o.channelKey ?? 'unknown'
      byBoutique.set(b, (byBoutique.get(b) ?? 0) + m)
      byChannel.set(c, (byChannel.get(c) ?? 0) + m)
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
    }
  }

  private async monthlySeries(
    tenantId: string,
    filters: { from: Date; to: Date; boutiqueId?: string | null },
  ) {
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        createdAt: { gte: filters.from, lte: filters.to },
        status: { in: [OrderStatus.DELIVERED, OrderStatus.PAID, OrderStatus.PARTIALLY_DELIVERED] },
        ...(filters.boutiqueId ? { boutiqueId: filters.boutiqueId } : {}),
      },
      select: {
        createdAt: true,
        total: true,
        deliveryFee: true,
        returnFee: true,
        relanceFees: true,
        otherFees: true,
        shippingTotalCost: true,
      },
    })
    const map = new Map<string, { revenue: number; shipping: number }>()
    for (const o of orders) {
      const key = `${o.createdAt.getUTCFullYear()}-${String(o.createdAt.getUTCMonth() + 1).padStart(2, '0')}`
      const row = map.get(key) ?? { revenue: 0, shipping: 0 }
      row.revenue += dinarsToMillimes(o.total)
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

  async listRemittances(tenantId: string) {
    return this.prisma.financeRemittance.findMany({
      where: { tenantId, deletedAt: null },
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
      throw new BadRequestException('Montant invalide')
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
    if (!rem) throw new NotFoundException('Versement introuvable')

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
    if (!rem) throw new NotFoundException('Versement introuvable')

    for (const link of links) {
      const order = await this.prisma.order.findFirst({
        where: { id: link.orderId, tenantId },
      })
      if (!order) throw new NotFoundException(`Commande ${link.orderId}`)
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

  async reconciliationSummary(tenantId: string) {
    const delivered = await this.prisma.order.findMany({
      where: {
        tenantId,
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

  async listExpenses(tenantId: string, filters?: { from?: Date; to?: Date }) {
    return this.prisma.financeExpense.findMany({
      where: {
        tenantId,
        deletedAt: null,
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
      note?: string
      attachmentId?: string
    },
  ) {
    if (!Number.isFinite(body.amountMillimes) || body.amountMillimes <= 0) {
      throw new BadRequestException('Montant invalide')
    }
    const row = await this.prisma.financeExpense.create({
      data: {
        tenantId,
        date: new Date(body.date),
        categoryId: body.categoryId,
        amountMillimes: Math.trunc(body.amountMillimes),
        boutiqueId: body.boutiqueId || null,
        paymentMethod: body.paymentMethod ?? FinancePaymentMethod.CASH,
        supplier: body.supplier || null,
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
      note?: string
    },
  ) {
    const row = await this.prisma.financeRecurringExpense.create({
      data: {
        tenantId,
        categoryId: body.categoryId,
        amountMillimes: Math.trunc(body.amountMillimes),
        recurrence: body.recurrence,
        nextRunAt: new Date(body.nextRunAt),
        boutiqueId: body.boutiqueId || null,
        paymentMethod: body.paymentMethod ?? FinancePaymentMethod.CASH,
        supplier: body.supplier || null,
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

    const employees = await this.prisma.financeEmployee.findMany({
      where: { tenantId, deletedAt: null, active: true },
      include: { commissionRules: { where: { deletedAt: null, active: true } } },
    })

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
      const rule = emp.commissionRules[0]
      let confirmedCount = 0
      let deliveredCount = 0
      if (emp.userId) {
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
            assignedUserId: emp.userId,
            status: { in: [OrderStatus.DELIVERED, OrderStatus.PAID, OrderStatus.PARTIALLY_DELIVERED] },
            updatedAt: { gte: periodMonth, lt: periodEnd },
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
      const net = computePayrollNet({
        baseMillimes: emp.monthlySalaryMillimes,
        commissionsMillimes: commission.commissionsMillimes,
        bonusMillimes: commission.bonusMillimes,
        advancesMillimes,
      })
      await this.prisma.financePayrollLine.create({
        data: {
          payrollRunId: run.id,
          employeeId: emp.id,
          baseMillimes: emp.monthlySalaryMillimes,
          commissionsMillimes: commission.commissionsMillimes,
          bonusMillimes: commission.bonusMillimes,
          advancesMillimes,
          netMillimes: net,
          breakdownJson: commission.breakdown,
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
    if (!payrollCat) throw new BadRequestException('Catégorie salaires manquante')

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
          `${l.employee.fullName}: base ${(l.baseMillimes / 1000).toFixed(3)} + comm ${(l.commissionsMillimes / 1000).toFixed(3)} + bonus ${(l.bonusMillimes / 1000).toFixed(3)} − avances ${(l.advancesMillimes / 1000).toFixed(3)} = net ${(l.netMillimes / 1000).toFixed(3)} TND`,
      ),
    ]
    return lines.join('\n')
  }

  // ─── Purchases ────────────────────────────────────────────────────

  async listSuppliers(tenantId: string) {
    const suppliers = await this.prisma.financeSupplier.findMany({
      where: { tenantId, deletedAt: null },
      include: { purchases: { where: { deletedAt: null }, include: { lines: true } } },
      orderBy: { name: 'asc' },
    })
    return suppliers.map((s) => {
      let owed = 0
      let paid = 0
      for (const p of s.purchases) {
        const linesTotal = p.lines.reduce(
          (acc, l) => acc + l.qty * (l.landedUnitCostMillimes ?? l.unitCostMillimes),
          0,
        )
        const total = linesTotal // extra already in landed
        paid += p.paidMillimes
        owed += Math.max(0, total - p.paidMillimes)
      }
      return {
        id: s.id,
        name: s.name,
        phone: s.phone,
        email: s.email,
        paid: money(paid),
        owed: money(owed),
      }
    })
  }

  async createSupplier(
    tenantId: string,
    actor: Actor,
    body: { name: string; phone?: string; email?: string; note?: string },
  ) {
    const row = await this.prisma.financeSupplier.create({
      data: {
        tenantId,
        name: body.name.trim(),
        phone: body.phone || null,
        email: body.email || null,
        note: body.note || null,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.supplier.create',
      entityType: 'FinanceSupplier',
      entityId: row.id,
    })
    return row
  }

  async createPurchase(
    tenantId: string,
    actor: Actor,
    body: {
      supplierId: string
      date: string
      extraCostMillimes?: number
      paidMillimes?: number
      note?: string
      receive?: boolean
      lines: Array<{ variantId: string; qty: number; unitCostMillimes: number }>
    },
  ) {
    if (!body.lines?.length) throw new BadRequestException('Lignes requises')
    const extra = body.extraCostMillimes ?? 0
    const landed = allocateExtraCosts(
      body.lines.map((l) => ({ qty: l.qty, unitCostMillimes: l.unitCostMillimes })),
      extra,
    )
    const purchase = await this.prisma.financePurchase.create({
      data: {
        tenantId,
        supplierId: body.supplierId,
        date: new Date(body.date),
        extraCostMillimes: extra,
        paidMillimes: body.paidMillimes ?? 0,
        note: body.note || null,
        createdById: actor.userId,
        lines: {
          create: body.lines.map((l, i) => ({
            variantId: l.variantId,
            qty: l.qty,
            unitCostMillimes: l.unitCostMillimes,
            landedUnitCostMillimes: landed[i]!,
          })),
        },
      },
      include: { lines: true },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.purchase.create',
      entityType: 'FinancePurchase',
      entityId: purchase.id,
    })
    if (body.receive) {
      await this.receivePurchase(tenantId, actor, purchase.id)
    }
    return this.prisma.financePurchase.findUniqueOrThrow({
      where: { id: purchase.id },
      include: { lines: true },
    })
  }

  async receivePurchase(tenantId: string, actor: Actor, purchaseId: string) {
    const purchase = await this.prisma.financePurchase.findFirst({
      where: { id: purchaseId, tenantId, deletedAt: null },
      include: { lines: true },
    })
    if (!purchase) throw new NotFoundException()
    if (purchase.receivedAt) return purchase

    const defaultWh = await this.prisma.warehouse.findFirst({
      where: { tenantId, archivedAt: null },
      orderBy: { createdAt: 'asc' },
    })
    if (!defaultWh) throw new BadRequestException('Aucun entrepôt')

    for (const line of purchase.lines) {
      const variant = await this.prisma.variant.findFirst({
        where: { id: line.variantId, tenantId },
      })
      if (!variant) continue
      const onHand = await this.prisma.inventoryLevel.findFirst({
        where: { variantId: line.variantId, warehouseId: defaultWh.id },
      })
      const oldQty = onHand?.onHand ?? 0
      const oldCost = dinarsToMillimes(variant.costPrice)
      const landed = line.landedUnitCostMillimes ?? line.unitCostMillimes
      const newCost = weightedAverageCost({
        oldQty,
        oldCostMillimes: oldCost,
        recvQty: line.qty,
        landedUnitCostMillimes: landed,
      })
      await this.stock.applyOnHandDelta({
        tenantId,
        variantId: line.variantId,
        warehouseId: defaultWh.id,
        delta: line.qty,
        type: 'RECEIVE',
        reason: `Achat ${purchase.id}`,
        actorUserId: actor.userId,
      })
      await this.prisma.variant.update({
        where: { id: line.variantId },
        data: { costPrice: new Prisma.Decimal(newCost / 1000) },
      })
    }
    const updated = await this.prisma.financePurchase.update({
      where: { id: purchaseId },
      data: { receivedAt: new Date() },
      include: { lines: true },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.purchase.receive',
      entityType: 'FinancePurchase',
      entityId: purchaseId,
    })
    return updated
  }

  // ─── Reports ──────────────────────────────────────────────────────

  async reports(
    tenantId: string,
    filters: { from: Date; to: Date },
  ) {
    const overview = await this.overview(tenantId, filters)
    const remittances = await this.prisma.financeRemittance.findMany({
      where: {
        tenantId,
        deletedAt: null,
        date: { gte: filters.from, lte: filters.to },
      },
    })
    const expenses = await this.listExpenses(tenantId, filters)
    const purchases = await this.prisma.financePurchase.findMany({
      where: {
        tenantId,
        deletedAt: null,
        date: { gte: filters.from, lte: filters.to },
      },
      include: { lines: true },
    })
    const cashIn = remittances.reduce((s, r) => s + r.amountMillimes, 0)
    const cashOutExpenses = expenses.reduce((s, e) => s + e.amountMillimes, 0)
    const cashOutPurchases = purchases.reduce((s, p) => s + p.paidMillimes, 0)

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
      throw new BadRequestException('Type de fichier non supporté (image/PDF)')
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
