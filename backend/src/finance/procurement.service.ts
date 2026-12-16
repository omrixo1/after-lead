import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  FinanceCostAllocation,
  FinancePaymentMethod,
  FinancePurchaseStatus,
  FinanceSupplierDocumentKind,
  FinanceSupplierStatus,
  FinanceSupplierType,
  MembershipRole,
  Prisma,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { StockService } from '../inventory/stock.service'
import { excludeOpeningOffsetMovementsWhere } from '../inventory/movement-opening-offset'
import { isGiftCardProduct } from '../inventory/gift-card'
import { auditFinanceWrite } from './finance-audit'
import {
  allocateExtraCosts,
  purchaseBalanceDueMillimes,
  purchaseReceivedValueMillimes,
  weightedAverageCost,
  type CostAllocationMethod,
} from './finance-math'
import { dinarsToMillimes, money } from './money'
import { NOT_HELD_LEVEL } from '../inventory/stock-position'
import { moneyAmountText, moneyText } from '../common/money-text'
import {
  canSeeFullRib,
  isValidMf,
  maskRib,
  normalizeMf,
  parsePreferredPaymentMethod,
  parseSupplierType,
  resolveSupplierDisplayName,
} from './supplier-identity'

type Actor = { userId: string; role: MembershipRole }

const OPEN_INCOMING = new Set<FinancePurchaseStatus>([
  FinancePurchaseStatus.SENT,
  FinancePurchaseStatus.PARTIALLY_RECEIVED,
])

@Injectable()
export class ProcurementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
  ) {}

  private extraTotal(p: {
    transportCostMillimes: number
    customsCostMillimes: number
    otherCostMillimes: number
    extraCostMillimes: number
  }) {
    const split =
      (p.transportCostMillimes || 0) +
      (p.customsCostMillimes || 0) +
      (p.otherCostMillimes || 0)
    return split > 0 ? split : p.extraCostMillimes || 0
  }

  private recomputeLanded(
    lines: Array<{ qty: number; unitCostMillimes: number }>,
    extra: number,
    method: FinanceCostAllocation | CostAllocationMethod,
  ) {
    return allocateExtraCosts(lines, extra, method === 'BY_VALUE' ? 'BY_VALUE' : 'BY_QTY')
  }

  private async nextNumber(tenantId: string): Promise<string> {
    const count = await this.prisma.financePurchase.count({ where: { tenantId } })
    return `BC-${String(count + 1).padStart(5, '0')}`
  }

  // ─── Suppliers ────────────────────────────────────────────────────

  async listSuppliers(
    tenantId: string,
    filters?: {
      q?: string
      activite?: string
      governorate?: string
      owedOnly?: boolean
      status?: FinanceSupplierStatus
    },
    actorRole?: MembershipRole,
  ) {
    const status = filters?.status ?? FinanceSupplierStatus.ACTIVE
    const where: Prisma.FinanceSupplierWhereInput = {
      tenantId,
      deletedAt: status === FinanceSupplierStatus.ARCHIVED ? { not: null } : null,
      status,
      ...(filters?.activite ? { activite: filters.activite } : {}),
      ...(filters?.governorate ? { governorate: filters.governorate } : {}),
      ...(filters?.q?.trim()
        ? {
            OR: [
              { name: { contains: filters.q.trim(), mode: 'insensitive' } },
              { raisonSociale: { contains: filters.q.trim(), mode: 'insensitive' } },
              { nomCommercial: { contains: filters.q.trim(), mode: 'insensitive' } },
              { mf: { contains: filters.q.trim().toUpperCase(), mode: 'insensitive' } },
              { phone: { contains: filters.q.trim() } },
              { contactName: { contains: filters.q.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    }
    const suppliers = await this.prisma.financeSupplier.findMany({
      where,
      include: {
        purchases: {
          where: { deletedAt: null, status: { not: FinancePurchaseStatus.CANCELLED } },
          include: { lines: true },
          orderBy: { date: 'desc' },
        },
        variantLinks: { where: { isPreferred: true } },
        payments: { where: { deletedAt: null } },
      },
      orderBy: { name: 'asc' },
    })
    let rows = suppliers.map((s) => this.mapSupplierRow(s, actorRole))
    if (filters?.owedOnly) {
      rows = rows.filter((r) => (r.owed.amountMillimes ?? 0) > 0)
    }
    return rows
  }

  async suppliersSummary(tenantId: string, actorRole?: MembershipRole) {
    const now = new Date()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const [activeCount, archivedCount, pendingReceiptCount, monthPurchases, activeSuppliers] =
      await Promise.all([
        this.prisma.financeSupplier.count({
          where: { tenantId, deletedAt: null, status: FinanceSupplierStatus.ACTIVE },
        }),
        this.prisma.financeSupplier.count({
          where: {
            tenantId,
            OR: [
              { deletedAt: { not: null } },
              { status: FinanceSupplierStatus.ARCHIVED },
            ],
          },
        }),
        this.prisma.financePurchase.count({
          where: {
            tenantId,
            deletedAt: null,
            status: { in: [FinancePurchaseStatus.SENT, FinancePurchaseStatus.PARTIALLY_RECEIVED] },
          },
        }),
        this.prisma.financePurchase.findMany({
          where: {
            tenantId,
            deletedAt: null,
            status: { not: FinancePurchaseStatus.CANCELLED },
            date: { gte: monthStart, lt: monthEnd },
          },
          include: { lines: true },
        }),
        this.prisma.financeSupplier.findMany({
          where: { tenantId, deletedAt: null, status: FinanceSupplierStatus.ACTIVE },
          include: {
            purchases: {
              where: { deletedAt: null, status: { not: FinancePurchaseStatus.CANCELLED } },
              include: { lines: true },
            },
            payments: { where: { deletedAt: null } },
          },
        }),
      ])
    let purchasedThisMonthMillimes = 0
    for (const p of monthPurchases) {
      purchasedThisMonthMillimes += purchaseReceivedValueMillimes({ lines: p.lines })
    }
    let totalOwedMillimes = 0
    let owedCount = 0
    for (const s of activeSuppliers) {
      const row = this.mapSupplierRow(s, actorRole)
      const owed = row.owed.amountMillimes ?? 0
      totalOwedMillimes += owed
      if (owed > 0) owedCount += 1
    }
    return {
      activeCount,
      archivedCount,
      owedCount,
      purchasedThisMonthMillimes,
      totalOwedMillimes,
      pendingReceiptCount,
    }
  }

  async checkSupplierMf(tenantId: string, mfRaw: string | undefined) {
    const mf = normalizeMf(mfRaw)
    if (!mf) return { conflict: false, archived: false }
    const row = await this.prisma.financeSupplier.findFirst({
      where: { tenantId, mf },
      select: { name: true, deletedAt: true, status: true },
    })
    if (!row) return { conflict: false, archived: false }
    const archived =
      row.deletedAt != null || row.status === FinanceSupplierStatus.ARCHIVED
    return { conflict: true, archived, name: row.name }
  }

  async getSupplier(tenantId: string, id: string, actorRole?: MembershipRole) {
    const s = await this.prisma.financeSupplier.findFirst({
      where: { id, tenantId },
      include: {
        purchases: {
          where: { deletedAt: null, status: { not: FinancePurchaseStatus.CANCELLED } },
          include: { lines: true },
          orderBy: { date: 'desc' },
        },
        payments: { where: { deletedAt: null } },
        variantLinks: true,
      },
    })
    if (!s) throw new NotFoundException()
    const base = this.mapSupplierRow(s, actorRole)
    const lastPurchase = s.purchases[0]?.date ?? null
    return {
      ...base,
      type: s.type,
      raisonSociale: s.raisonSociale,
      firstName: s.firstName,
      lastName: s.lastName,
      nomCommercial: s.nomCommercial,
      activite: s.activite,
      mf: s.mf,
      rne: s.rne,
      phone2: s.phone2,
      whatsapp: s.whatsapp,
      email: s.email,
      contactName: s.contactName,
      address: s.address,
      governorate: s.governorate,
      delegation: s.delegation,
      locality: s.locality,
      addressLine: s.addressLine,
      landmark: s.landmark,
      zip: s.zip,
      paymentTerms: s.paymentTerms,
      preferredPaymentMethod: s.preferredPaymentMethod,
      currency: s.currency,
      note: s.note,
      status: s.status,
      lastPurchaseAt: lastPurchase,
      kpis: {
        purchased: base.purchased,
        paid: base.paid,
        owed: base.owed,
        lastPurchaseAt: lastPurchase,
        avgLeadDays: s.avgLeadDays,
      },
    }
  }

  private mapSupplierRow(
    s: {
      id: string
      name: string
      type?: FinanceSupplierType
      activite?: string | null
      governorate?: string | null
      contactName: string | null
      phone: string | null
      phone2?: string | null
      whatsapp?: string | null
      email: string | null
      mf?: string | null
      rib?: string | null
      avgLeadDays: number | null
      status?: FinanceSupplierStatus
      purchases: Array<{
        paidMillimes: number
        date?: Date
        status: FinancePurchaseStatus
        lines: Array<{
          qty: number
          qtyReceived: number
          unitCostMillimes: number
          landedUnitCostMillimes: number | null
          variantId: string
        }>
      }>
      variantLinks?: Array<{ variantId: string }>
      payments?: Array<{ amountMillimes: number }>
    },
    actorRole?: MembershipRole,
  ) {
    let purchased = 0
    let received = 0
    let paid = 0
    const variantIds = new Set<string>()
    let lastPurchaseAt: Date | null = null
    for (const p of s.purchases) {
      if (p.date && (!lastPurchaseAt || p.date > lastPurchaseAt)) lastPurchaseAt = p.date
      for (const l of p.lines) {
        variantIds.add(l.variantId)
        purchased += l.qty * l.unitCostMillimes
        const unit = l.landedUnitCostMillimes ?? l.unitCostMillimes
        received += l.qtyReceived * unit
      }
    }
    // Balance = received/invoiced − payments (same everywhere).
    if (s.payments) {
      paid = s.payments.reduce((acc, p) => acc + p.amountMillimes, 0)
    } else {
      paid = s.purchases.reduce((acc, p) => acc + p.paidMillimes, 0)
    }
    for (const v of s.variantLinks ?? []) variantIds.add(v.variantId)
    const showRib = canSeeFullRib(actorRole)
    return {
      id: s.id,
      name: s.name,
      type: s.type ?? FinanceSupplierType.SOCIETE,
      activite: s.activite ?? null,
      governorate: s.governorate ?? null,
      contactName: s.contactName,
      phone: s.phone,
      phone2: s.phone2 ?? null,
      whatsapp: s.whatsapp ?? null,
      email: s.email,
      mf: s.mf ?? null,
      avgLeadDays: s.avgLeadDays,
      status: s.status ?? FinanceSupplierStatus.ACTIVE,
      productCount: variantIds.size,
      purchased: money(purchased),
      received: money(received),
      paid: money(paid),
      owed: money(purchaseBalanceDueMillimes(received, paid)),
      lastPurchaseAt,
      ribMasked: maskRib(s.rib),
      rib: showRib ? s.rib ?? null : undefined,
    }
  }

  private mapPurchaseSummary(p: {
    id: string
    number: string | null
    status: FinancePurchaseStatus
    date: Date
    paidMillimes: number
    lines: Array<{
      qty: number
      qtyReceived: number
      unitCostMillimes: number
      landedUnitCostMillimes: number | null
    }>
  }) {
    const received = purchaseReceivedValueMillimes({ lines: p.lines })
    return {
      id: p.id,
      number: p.number,
      status: p.status,
      date: p.date,
      received: money(received),
      paid: money(p.paidMillimes),
      owed: money(purchaseBalanceDueMillimes(received, p.paidMillimes)),
    }
  }

  private async assertMfUnique(tenantId: string, mf: string | null, exceptId?: string) {
    if (!mf) return
    const clash = await this.prisma.financeSupplier.findFirst({
      where: {
        tenantId,
        mf,
        deletedAt: null,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true, name: true },
    })
    if (clash) {
      throw new ConflictException(apiMessage('finance.supplier.mfDuplicate'))
    }
  }

  async createSupplier(
    tenantId: string,
    actor: Actor,
    body: {
      type?: string
      name?: string
      raisonSociale?: string
      firstName?: string
      lastName?: string
      nomCommercial?: string
      activite?: string
      mf?: string
      rne?: string
      contactName?: string
      phone?: string
      phone2?: string
      whatsapp?: string
      email?: string
      address?: string
      governorate?: string
      delegation?: string
      locality?: string
      addressLine?: string
      landmark?: string
      zip?: string
      paymentTerms?: string
      preferredPaymentMethod?: string | null
      rib?: string
      currency?: string
      avgLeadDays?: number
      note?: string
    },
  ) {
    const type = parseSupplierType(body.type)
    const mf = normalizeMf(body.mf)
    if (body.mf?.trim() && !isValidMf(body.mf)) {
      throw new BadRequestException(apiMessage('finance.supplier.mfInvalid'))
    }
    await this.assertMfUnique(tenantId, mf)
    const name = resolveSupplierDisplayName({
      type,
      name: body.name,
      raisonSociale: body.raisonSociale,
      firstName: body.firstName,
      lastName: body.lastName,
      nomCommercial: body.nomCommercial,
    })
    if (!name) throw new BadRequestException(apiMessage('finance.supplier.nameRequired'))
    const preferred = parsePreferredPaymentMethod(body.preferredPaymentMethod)
    const addressLine = body.addressLine?.trim() || body.address?.trim() || null
    const row = await this.prisma.financeSupplier.create({
      data: {
        tenantId,
        type,
        name,
        raisonSociale: body.raisonSociale?.trim() || (type === FinanceSupplierType.SOCIETE ? name : null),
        firstName: body.firstName?.trim() || null,
        lastName: body.lastName?.trim() || null,
        nomCommercial: body.nomCommercial?.trim() || null,
        activite: body.activite?.trim() || null,
        mf,
        rne: body.rne?.trim() || null,
        contactName: body.contactName?.trim() || null,
        phone: body.phone?.trim() || null,
        phone2: body.phone2?.trim() || null,
        whatsapp: body.whatsapp?.trim() || null,
        email: body.email?.trim() || null,
        address: addressLine,
        governorate: body.governorate?.trim() || null,
        delegation: body.delegation?.trim() || null,
        locality: body.locality?.trim() || null,
        addressLine,
        landmark: body.landmark?.trim() || null,
        zip: body.zip?.trim() || null,
        paymentTerms: body.paymentTerms?.trim() || null,
        preferredPaymentMethod: preferred === undefined ? null : preferred,
        rib: body.rib?.trim() || null,
        currency: body.currency || 'TND',
        avgLeadDays: body.avgLeadDays ?? null,
        note: body.note?.trim() || null,
        status: FinanceSupplierStatus.ACTIVE,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.supplier.create',
      entityType: 'FinanceSupplier',
      entityId: row.id,
      metadata: { name: row.name, type: row.type },
    })
    return this.getSupplier(tenantId, row.id, actor.role)
  }

  async updateSupplier(
    tenantId: string,
    actor: Actor,
    id: string,
    body: Record<string, unknown>,
  ) {
    const existing = await this.prisma.financeSupplier.findFirst({
      where: { id, tenantId, deletedAt: null },
    })
    if (!existing) throw new NotFoundException()
    const type =
      body.type !== undefined ? parseSupplierType(body.type) : existing.type
    const mf =
      body.mf !== undefined ? normalizeMf(body.mf as string | null) : existing.mf
    if (typeof body.mf === 'string' && body.mf.trim() && !isValidMf(body.mf)) {
      throw new BadRequestException(apiMessage('finance.supplier.mfInvalid'))
    }
    if (mf !== existing.mf) await this.assertMfUnique(tenantId, mf, id)

    const nextIdentity = {
      type,
      name: typeof body.name === 'string' ? body.name : existing.name,
      raisonSociale:
        body.raisonSociale !== undefined
          ? ((body.raisonSociale as string | null) ?? null)
          : existing.raisonSociale,
      firstName:
        body.firstName !== undefined
          ? ((body.firstName as string | null) ?? null)
          : existing.firstName,
      lastName:
        body.lastName !== undefined
          ? ((body.lastName as string | null) ?? null)
          : existing.lastName,
      nomCommercial:
        body.nomCommercial !== undefined
          ? ((body.nomCommercial as string | null) ?? null)
          : existing.nomCommercial,
    }
    const name = resolveSupplierDisplayName(nextIdentity) || existing.name
    const preferred = parsePreferredPaymentMethod(body.preferredPaymentMethod)
    const addressLine =
      body.addressLine !== undefined
        ? String(body.addressLine ?? '').trim() || null
        : body.address !== undefined
          ? String(body.address ?? '').trim() || null
          : undefined

    const data: Prisma.FinanceSupplierUpdateInput = {
      type,
      name,
      ...(body.raisonSociale !== undefined
        ? { raisonSociale: (body.raisonSociale as string | null)?.toString().trim() || null }
        : {}),
      ...(body.firstName !== undefined
        ? { firstName: (body.firstName as string | null)?.toString().trim() || null }
        : {}),
      ...(body.lastName !== undefined
        ? { lastName: (body.lastName as string | null)?.toString().trim() || null }
        : {}),
      ...(body.nomCommercial !== undefined
        ? { nomCommercial: (body.nomCommercial as string | null)?.toString().trim() || null }
        : {}),
      ...(body.activite !== undefined
        ? { activite: (body.activite as string | null)?.toString().trim() || null }
        : {}),
      ...(body.mf !== undefined ? { mf } : {}),
      ...(body.rne !== undefined
        ? { rne: (body.rne as string | null)?.toString().trim() || null }
        : {}),
      ...(body.contactName !== undefined
        ? { contactName: (body.contactName as string | null)?.toString().trim() || null }
        : {}),
      ...(body.phone !== undefined
        ? { phone: (body.phone as string | null)?.toString().trim() || null }
        : {}),
      ...(body.phone2 !== undefined
        ? { phone2: (body.phone2 as string | null)?.toString().trim() || null }
        : {}),
      ...(body.whatsapp !== undefined
        ? { whatsapp: (body.whatsapp as string | null)?.toString().trim() || null }
        : {}),
      ...(body.email !== undefined
        ? { email: (body.email as string | null)?.toString().trim() || null }
        : {}),
      ...(body.governorate !== undefined
        ? { governorate: (body.governorate as string | null)?.toString().trim() || null }
        : {}),
      ...(body.delegation !== undefined
        ? { delegation: (body.delegation as string | null)?.toString().trim() || null }
        : {}),
      ...(body.locality !== undefined
        ? { locality: (body.locality as string | null)?.toString().trim() || null }
        : {}),
      ...(addressLine !== undefined ? { addressLine, address: addressLine } : {}),
      ...(body.landmark !== undefined
        ? { landmark: (body.landmark as string | null)?.toString().trim() || null }
        : {}),
      ...(body.zip !== undefined
        ? { zip: (body.zip as string | null)?.toString().trim() || null }
        : {}),
      ...(body.paymentTerms !== undefined
        ? { paymentTerms: (body.paymentTerms as string | null)?.toString().trim() || null }
        : {}),
      ...(preferred !== undefined ? { preferredPaymentMethod: preferred } : {}),
      ...(body.rib !== undefined
        ? { rib: (body.rib as string | null)?.toString().trim() || null }
        : {}),
      ...(body.currency !== undefined ? { currency: String(body.currency) } : {}),
      ...(body.avgLeadDays !== undefined
        ? { avgLeadDays: body.avgLeadDays === null ? null : Number(body.avgLeadDays) }
        : {}),
      ...(body.note !== undefined
        ? { note: (body.note as string | null)?.toString().trim() || null }
        : {}),
    }

    if (body.rib !== undefined && !canSeeFullRib(actor.role)) {
      throw new ForbiddenException(apiMessage('finance.supplier.ribForbidden'))
    }

    const changed: Record<string, { from: unknown; to: unknown }> = {}
    for (const key of Object.keys(data) as Array<keyof typeof data>) {
      const next = (data as Record<string, unknown>)[key as string]
      const prev = (existing as Record<string, unknown>)[key as string]
      if (JSON.stringify(prev) !== JSON.stringify(next)) {
        changed[key as string] = { from: prev, to: next }
      }
    }

    await this.prisma.financeSupplier.update({ where: { id }, data })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.supplier.update',
      entityType: 'FinanceSupplier',
      entityId: id,
      metadata: { fields: changed } as Prisma.InputJsonValue,
    })
    return this.getSupplier(tenantId, id, actor.role)
  }

  async archiveSupplier(tenantId: string, actor: Actor, id: string) {
    const existing = await this.prisma.financeSupplier.findFirst({
      where: { id, tenantId, deletedAt: null },
    })
    if (!existing) throw new NotFoundException()
    await this.prisma.financeSupplier.update({
      where: { id },
      data: { deletedAt: new Date(), status: FinanceSupplierStatus.ARCHIVED },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.supplier.archive',
      entityType: 'FinanceSupplier',
      entityId: id,
    })
    return { ok: true }
  }

  async revealSupplierRib(tenantId: string, actor: Actor, id: string) {
    if (!canSeeFullRib(actor.role)) {
      throw new ForbiddenException(apiMessage('finance.supplier.ribForbidden'))
    }
    const row = await this.prisma.financeSupplier.findFirst({
      where: { id, tenantId },
      select: { id: true, rib: true, name: true },
    })
    if (!row) throw new NotFoundException()
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.supplier.rib.reveal',
      entityType: 'FinanceSupplier',
      entityId: id,
      metadata: { name: row.name },
    })
    return { rib: row.rib ?? null }
  }

  async listSupplierPurchases(
    tenantId: string,
    supplierId: string,
    page = 1,
    pageSize = 20,
  ) {
    await this.requireSupplier(tenantId, supplierId)
    const skip = Math.max(0, (page - 1) * pageSize)
    const where = { tenantId, supplierId, deletedAt: null }
    const [total, rows] = await Promise.all([
      this.prisma.financePurchase.count({ where }),
      this.prisma.financePurchase.findMany({
        where,
        include: { lines: true },
        orderBy: { date: 'desc' },
        skip,
        take: pageSize,
      }),
    ])
    return {
      total,
      page,
      pageSize,
      items: rows.map((p) => this.mapPurchaseSummary(p)),
    }
  }

  async listSupplierReceipts(
    tenantId: string,
    supplierId: string,
    page = 1,
    pageSize = 20,
  ) {
    await this.requireSupplier(tenantId, supplierId)
    const skip = Math.max(0, (page - 1) * pageSize)
    const where = { tenantId, purchase: { supplierId, deletedAt: null } }
    const [total, rows] = await Promise.all([
      this.prisma.financePurchaseReceipt.count({ where }),
      this.prisma.financePurchaseReceipt.findMany({
        where,
        include: {
          purchase: { select: { id: true, number: true } },
          lines: true,
        },
        orderBy: { receivedAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ])
    return {
      total,
      page,
      pageSize,
      items: rows.map((r) => ({
        id: r.id,
        receivedAt: r.receivedAt,
        note: r.note,
        purchaseId: r.purchase.id,
        purchaseNumber: r.purchase.number,
        qtyReceived: r.lines.reduce((a, l) => a + l.qtyReceived, 0),
      })),
    }
  }

  async listSupplierPaymentsPage(
    tenantId: string,
    supplierId: string,
    page = 1,
    pageSize = 20,
  ) {
    await this.requireSupplier(tenantId, supplierId)
    const skip = Math.max(0, (page - 1) * pageSize)
    const where = { tenantId, supplierId, deletedAt: null }
    const [total, rows] = await Promise.all([
      this.prisma.financeSupplierPayment.count({ where }),
      this.prisma.financeSupplierPayment.findMany({
        where,
        orderBy: { date: 'desc' },
        skip,
        take: pageSize,
      }),
    ])
    return {
      total,
      page,
      pageSize,
      items: rows.map((pay) => ({
        id: pay.id,
        date: pay.date,
        amount: money(pay.amountMillimes),
        paymentMethod: pay.paymentMethod,
        reference: pay.reference,
        note: pay.note,
      })),
    }
  }

  async listSupplierProducts(
    tenantId: string,
    supplierId: string,
    page = 1,
    pageSize = 20,
  ) {
    await this.requireSupplier(tenantId, supplierId)
    const skip = Math.max(0, (page - 1) * pageSize)
    const where = { tenantId, supplierId }
    const [total, links] = await Promise.all([
      this.prisma.financeSupplierVariant.count({ where }),
      this.prisma.financeSupplierVariant.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ])
    const variantIds = links.map((l) => l.variantId)
    const variants = variantIds.length
      ? await this.prisma.variant.findMany({
          where: { id: { in: variantIds }, tenantId },
          select: {
            id: true,
            sku: true,
            title: true,
            product: { select: { title: true } },
          },
        })
      : []
    const byId = new Map(variants.map((v) => [v.id, v]))
    return {
      total,
      page,
      pageSize,
      items: links.map((l) => {
        const v = byId.get(l.variantId)
        return {
          variantId: l.variantId,
          label: v
            ? [v.product.title, v.title].filter(Boolean).join(' · ')
            : l.variantId,
          sku: v?.sku ?? null,
          lastUnitCostMillimes: l.lastUnitCostMillimes,
          lastUnitCost: l.lastUnitCostMillimes != null ? money(l.lastUnitCostMillimes) : null,
          isPreferred: l.isPreferred,
          updatedAt: l.updatedAt,
        }
      }),
    }
  }

  async listSupplierExpenses(
    tenantId: string,
    supplierId: string,
    page = 1,
    pageSize = 20,
  ) {
    await this.requireSupplier(tenantId, supplierId)
    const skip = Math.max(0, (page - 1) * pageSize)
    const where = { tenantId, supplierId, deletedAt: null }
    const [total, rows] = await Promise.all([
      this.prisma.financeExpense.count({ where }),
      this.prisma.financeExpense.findMany({
        where,
        include: { category: { select: { nameFr: true } } },
        orderBy: { date: 'desc' },
        skip,
        take: pageSize,
      }),
    ])
    return {
      total,
      page,
      pageSize,
      items: rows.map((e) => ({
        id: e.id,
        date: e.date,
        category: e.category.nameFr,
        amount: money(e.amountMillimes),
        note: e.note,
        supplierLabel: e.supplier,
      })),
    }
  }

  async listSupplierDocuments(
    tenantId: string,
    supplierId: string,
    page = 1,
    pageSize = 20,
  ) {
    await this.requireSupplier(tenantId, supplierId)
    const skip = Math.max(0, (page - 1) * pageSize)
    const where = { tenantId, supplierId, deletedAt: null }
    const [total, rows] = await Promise.all([
      this.prisma.financeSupplierDocument.count({ where }),
      this.prisma.financeSupplierDocument.findMany({
        where,
        include: { attachment: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ])
    return {
      total,
      page,
      pageSize,
      items: rows.map((d) => ({
        id: d.id,
        kind: d.kind,
        note: d.note,
        createdAt: d.createdAt,
        fileName: d.attachment.fileName,
        mimeType: d.attachment.mimeType,
        sizeBytes: d.attachment.sizeBytes,
        attachmentId: d.attachmentId,
      })),
    }
  }

  async addSupplierDocument(
    tenantId: string,
    actor: Actor,
    supplierId: string,
    body: { kind: string; attachmentId: string; note?: string },
  ) {
    await this.requireSupplier(tenantId, supplierId)
    const kind = (Object.values(FinanceSupplierDocumentKind) as string[]).includes(body.kind)
      ? (body.kind as FinanceSupplierDocumentKind)
      : FinanceSupplierDocumentKind.OTHER
    const att = await this.prisma.financeAttachment.findFirst({
      where: { id: body.attachmentId, tenantId, deletedAt: null },
    })
    if (!att) throw new NotFoundException()
    const row = await this.prisma.financeSupplierDocument.create({
      data: {
        tenantId,
        supplierId,
        kind,
        attachmentId: att.id,
        note: body.note?.trim() || null,
        createdById: actor.userId,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.supplier.document.add',
      entityType: 'FinanceSupplier',
      entityId: supplierId,
      metadata: { documentId: row.id, kind },
    })
    return row
  }

  async listSupplierHistory(
    tenantId: string,
    supplierId: string,
    page = 1,
    pageSize = 30,
  ) {
    await this.requireSupplier(tenantId, supplierId)
    const skip = Math.max(0, (page - 1) * pageSize)
    const where = {
      tenantId,
      OR: [
        { entityType: 'FinanceSupplier', entityId: supplierId },
        {
          action: {
            in: [
              'finance.supplier.create',
              'finance.supplier.update',
              'finance.supplier.archive',
              'finance.supplier.payment',
              'finance.supplier.rib.reveal',
              'finance.supplier.document.add',
              'finance.purchase.create',
              'finance.purchase.receive',
              'finance.purchase.send',
            ],
          },
          metadata: { path: ['supplierId'], equals: supplierId },
        },
      ],
    }
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip,
        take: pageSize,
        select: {
          id: true,
          action: true,
          occurredAt: true,
          actorUserId: true,
          metadata: true,
          summaryKey: true,
          description: true,
        },
      }),
    ])
    return { total, page, pageSize, items: rows }
  }

  private async requireSupplier(tenantId: string, id: string) {
    const s = await this.prisma.financeSupplier.findFirst({
      where: { id, tenantId },
      select: { id: true },
    })
    if (!s) throw new NotFoundException()
    return s
  }

  // ─── Purchase orders ──────────────────────────────────────────────

  async listPurchases(
    tenantId: string,
    filters?: { status?: FinancePurchaseStatus; supplierId?: string },
  ) {
    const rows = await this.prisma.financePurchase.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.supplierId ? { supplierId: filters.supplierId } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true } },
        lines: true,
      },
      orderBy: { date: 'desc' },
    })
    return rows.map((p) => ({
      ...this.mapPurchaseSummary(p),
      supplier: p.supplier,
      expectedAt: p.expectedAt,
      warehouseId: p.warehouseId,
      lineCount: p.lines.length,
      qtyOrdered: p.lines.reduce((s, l) => s + l.qty, 0),
      qtyReceived: p.lines.reduce((s, l) => s + l.qtyReceived, 0),
      total: money(
        p.lines.reduce((s, l) => s + l.qty * l.unitCostMillimes, 0) + this.extraTotal(p),
      ),
    }))
  }

  async getPurchase(tenantId: string, id: string) {
    const p = await this.prisma.financePurchase.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        supplier: true,
        lines: true,
        receipts: { include: { lines: true }, orderBy: { receivedAt: 'desc' } },
      },
    })
    if (!p) throw new NotFoundException()
    const variantIds = p.lines.map((l) => l.variantId)
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: variantIds } },
      include: { product: { select: { title: true } } },
    })
    const byId = new Map(variants.map((v) => [v.id, v]))
    return {
      ...p,
      extraTotalMillimes: this.extraTotal(p),
      lines: p.lines.map((l) => {
        const v = byId.get(l.variantId)
        return {
          ...l,
          productTitle: v?.product.title ?? null,
          variantTitle: v?.title ?? null,
          sku: v?.sku ?? null,
        }
      }),
      summary: this.mapPurchaseSummary(p),
    }
  }

  async createPurchase(
    tenantId: string,
    actor: Actor,
    body: {
      supplierId: string
      warehouseId?: string
      date?: string
      expectedAt?: string
      transportCostMillimes?: number
      customsCostMillimes?: number
      otherCostMillimes?: number
      extraCostMillimes?: number
      allocationMethod?: FinanceCostAllocation
      note?: string
      send?: boolean
      lines: Array<{ variantId: string; qty: number; unitCostMillimes: number }>
    },
  ) {
    if (!body.lines?.length) throw new BadRequestException(apiMessage('finance.linesRequired'))
    const supplier = await this.prisma.financeSupplier.findFirst({
      where: { id: body.supplierId, tenantId, deletedAt: null },
    })
    if (!supplier) throw new BadRequestException(apiMessage('finance.supplierNotFound'))

    const transport = body.transportCostMillimes ?? 0
    const customs = body.customsCostMillimes ?? 0
    const other = body.otherCostMillimes ?? 0
    const extra =
      transport + customs + other > 0
        ? transport + customs + other
        : body.extraCostMillimes ?? 0
    const method = body.allocationMethod ?? FinanceCostAllocation.BY_VALUE
    const landed = this.recomputeLanded(
      body.lines.map((l) => ({ qty: l.qty, unitCostMillimes: l.unitCostMillimes })),
      extra,
      method,
    )
    const number = await this.nextNumber(tenantId)
    const purchase = await this.prisma.financePurchase.create({
      data: {
        tenantId,
        number,
        supplierId: body.supplierId,
        warehouseId: body.warehouseId || null,
        date: body.date ? new Date(body.date) : new Date(),
        expectedAt: body.expectedAt ? new Date(body.expectedAt) : null,
        transportCostMillimes: transport,
        customsCostMillimes: customs,
        otherCostMillimes: other,
        extraCostMillimes: extra,
        allocationMethod: method,
        note: body.note || null,
        createdById: actor.userId,
        status: FinancePurchaseStatus.DRAFT,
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
    for (const line of body.lines) {
      await this.upsertSupplierVariant(tenantId, body.supplierId, line.variantId, line.unitCostMillimes)
    }
    if (body.send) {
      return this.sendPurchase(tenantId, actor, purchase.id)
    }
    return this.getPurchase(tenantId, purchase.id)
  }

  async updatePurchase(
    tenantId: string,
    actor: Actor,
    id: string,
    body: {
      warehouseId?: string | null
      expectedAt?: string | null
      transportCostMillimes?: number
      customsCostMillimes?: number
      otherCostMillimes?: number
      allocationMethod?: FinanceCostAllocation
      note?: string | null
      lines?: Array<{ variantId: string; qty: number; unitCostMillimes: number }>
    },
  ) {
    const purchase = await this.prisma.financePurchase.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { lines: true },
    })
    if (!purchase) throw new NotFoundException()
    if (purchase.status !== FinancePurchaseStatus.DRAFT) {
      throw new BadRequestException(apiMessage('finance.onlyDraftEditable'))
    }
    const transport = body.transportCostMillimes ?? purchase.transportCostMillimes
    const customs = body.customsCostMillimes ?? purchase.customsCostMillimes
    const other = body.otherCostMillimes ?? purchase.otherCostMillimes
    const extra = transport + customs + other
    const method = body.allocationMethod ?? purchase.allocationMethod
    const lines = body.lines ?? purchase.lines.map((l) => ({
      variantId: l.variantId,
      qty: l.qty,
      unitCostMillimes: l.unitCostMillimes,
    }))
    const landed = this.recomputeLanded(
      lines.map((l) => ({ qty: l.qty, unitCostMillimes: l.unitCostMillimes })),
      extra,
      method,
    )
    await this.prisma.$transaction(async (tx) => {
      await tx.financePurchaseLine.deleteMany({ where: { purchaseId: id } })
      await tx.financePurchase.update({
        where: { id },
        data: {
          warehouseId: body.warehouseId !== undefined ? body.warehouseId : purchase.warehouseId,
          expectedAt:
            body.expectedAt !== undefined
              ? body.expectedAt
                ? new Date(body.expectedAt)
                : null
              : purchase.expectedAt,
          transportCostMillimes: transport,
          customsCostMillimes: customs,
          otherCostMillimes: other,
          extraCostMillimes: extra,
          allocationMethod: method,
          note: body.note !== undefined ? body.note : purchase.note,
          lines: {
            create: lines.map((l, i) => ({
              variantId: l.variantId,
              qty: l.qty,
              unitCostMillimes: l.unitCostMillimes,
              landedUnitCostMillimes: landed[i]!,
            })),
          },
        },
      })
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.purchase.update',
      entityType: 'FinancePurchase',
      entityId: id,
    })
    return this.getPurchase(tenantId, id)
  }

  async sendPurchase(tenantId: string, actor: Actor, id: string) {
    const purchase = await this.prisma.financePurchase.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { lines: true },
    })
    if (!purchase) throw new NotFoundException()
    if (purchase.status !== FinancePurchaseStatus.DRAFT) {
      throw new BadRequestException(apiMessage('finance.onlyDraftSendable'))
    }
    if (!purchase.lines.length) throw new BadRequestException(apiMessage('finance.linesRequired'))

    const whId = purchase.warehouseId
    for (const line of purchase.lines) {
      await this.stock.adjustIncomingDelta({
        tenantId,
        variantId: line.variantId,
        warehouseId: whId,
        delta: line.qty,
        reason: storedReason('poSent', { number: purchase.number ?? purchase.id }).reason,
        actorUserId: actor.userId,
      })
    }
    await this.prisma.financePurchase.update({
      where: { id },
      data: { status: FinancePurchaseStatus.SENT, sentAt: new Date() },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.purchase.send',
      entityType: 'FinancePurchase',
      entityId: id,
    })
    return this.getPurchase(tenantId, id)
  }

  async cancelPurchase(tenantId: string, actor: Actor, id: string) {
    const purchase = await this.prisma.financePurchase.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { lines: true },
    })
    if (!purchase) throw new NotFoundException()
    if (
      purchase.status === FinancePurchaseStatus.CLOSED ||
      purchase.status === FinancePurchaseStatus.CANCELLED
    ) {
      throw new BadRequestException(apiMessage('finance.poAlreadyClosed'))
    }
    if (OPEN_INCOMING.has(purchase.status)) {
      for (const line of purchase.lines) {
        const remaining = Math.max(0, line.qty - line.qtyReceived)
        if (remaining > 0) {
          await this.stock.adjustIncomingDelta({
            tenantId,
            variantId: line.variantId,
            warehouseId: purchase.warehouseId,
            delta: -remaining,
            reason: storedReason('poCancelled', { number: purchase.number ?? purchase.id }).reason,
            actorUserId: actor.userId,
          })
        }
      }
    }
    await this.prisma.financePurchase.update({
      where: { id },
      data: { status: FinancePurchaseStatus.CANCELLED, cancelledAt: new Date() },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.purchase.cancel',
      entityType: 'FinancePurchase',
      entityId: id,
    })
    return this.getPurchase(tenantId, id)
  }

  async closePurchase(tenantId: string, actor: Actor, id: string) {
    const purchase = await this.prisma.financePurchase.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { lines: true },
    })
    if (!purchase) throw new NotFoundException()
    if (
      purchase.status !== FinancePurchaseStatus.RECEIVED &&
      purchase.status !== FinancePurchaseStatus.PARTIALLY_RECEIVED
    ) {
      throw new BadRequestException(apiMessage('finance.closeOnlyReceived'))
    }
    // Annule le reliquat Entrant
    for (const line of purchase.lines) {
      const remaining = Math.max(0, line.qty - line.qtyReceived)
      if (remaining > 0 && OPEN_INCOMING.has(purchase.status)) {
        await this.stock.adjustIncomingDelta({
          tenantId,
          variantId: line.variantId,
          warehouseId: purchase.warehouseId,
          delta: -remaining,
          reason: storedReason('poClosed', { number: purchase.number ?? purchase.id }).reason,
          actorUserId: actor.userId,
        })
      }
    }
    await this.prisma.financePurchase.update({
      where: { id },
      data: { status: FinancePurchaseStatus.CLOSED, closedAt: new Date() },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.purchase.close',
      entityType: 'FinancePurchase',
      entityId: id,
    })
    return this.getPurchase(tenantId, id)
  }

  /** Réception partielle ou totale contre un BC. */
  async receivePurchase(
    tenantId: string,
    actor: Actor,
    purchaseId: string,
    body: {
      note?: string
      lines: Array<{
        purchaseLineId: string
        qtyReceived: number
        qtyDamaged?: number
        qtyMissing?: number
        qtyExtra?: number
        note?: string
      }>
    },
  ) {
    const purchase = await this.prisma.financePurchase.findFirst({
      where: { id: purchaseId, tenantId, deletedAt: null },
      include: { lines: true },
    })
    if (!purchase) throw new NotFoundException()
    if (
      purchase.status === FinancePurchaseStatus.DRAFT ||
      purchase.status === FinancePurchaseStatus.CANCELLED ||
      purchase.status === FinancePurchaseStatus.CLOSED
    ) {
      throw new BadRequestException(apiMessage('finance.receiveWrongState'))
    }
    if (!body.lines?.length) throw new BadRequestException(apiMessage('finance.linesRequired'))

    const invSettings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    const toQc = Boolean(invSettings?.inspectOnReceive)
    const lineById = new Map(purchase.lines.map((l) => [l.id, l]))

    const receipt = await this.prisma.financePurchaseReceipt.create({
      data: {
        tenantId,
        purchaseId,
        note: body.note || null,
        createdById: actor.userId,
        lines: {
          create: body.lines.map((l) => ({
            purchaseLineId: l.purchaseLineId,
            qtyReceived: l.qtyReceived,
            qtyDamaged: l.qtyDamaged ?? 0,
            qtyMissing: l.qtyMissing ?? 0,
            qtyExtra: l.qtyExtra ?? 0,
            note: l.note || null,
          })),
        },
      },
      include: { lines: true },
    })

    for (const recv of body.lines) {
      const line = lineById.get(recv.purchaseLineId)
      if (!line) continue
      const goodQty = Math.max(0, recv.qtyReceived)
      const damaged = Math.max(0, recv.qtyDamaged ?? 0)
      const physical = goodQty + damaged
      if (physical <= 0 && !(recv.qtyMissing ?? 0)) continue

      // Sort Entrant pour la qté commandée couverte
      const remainingIncoming = Math.max(0, line.qty - line.qtyReceived)
      const consumeIncoming = Math.min(remainingIncoming, physical)
      if (consumeIncoming > 0) {
        await this.stock.adjustIncomingDelta({
          tenantId,
          variantId: line.variantId,
          warehouseId: purchase.warehouseId,
          delta: -consumeIncoming,
          reason: storedReason('poReceipt', { number: purchase.number ?? purchase.id }).reason,
          actorUserId: actor.userId,
        })
      }

      const landed = line.landedUnitCostMillimes ?? line.unitCostMillimes
      if (goodQty > 0) {
        const variant = await this.prisma.variant.findFirst({
          where: { id: line.variantId, tenantId },
        })
        if (variant) {
          const level = await this.prisma.inventoryLevel.findFirst({
            where: {
              variantId: line.variantId,
              ...(purchase.warehouseId ? { warehouseId: purchase.warehouseId } : {}),
            },
          })
          const oldQty = level?.onHand ?? 0
          const oldCost = dinarsToMillimes(variant.costPrice)
          const newCost = weightedAverageCost({
            oldQty,
            oldCostMillimes: oldCost,
            recvQty: goodQty,
            landedUnitCostMillimes: landed,
          })
          if (toQc) {
            await this.stock.applyOnHandDelta({
              tenantId,
              variantId: line.variantId,
              warehouseId: purchase.warehouseId,
              delta: goodQty,
              type: 'RECEIVE',
              reason: storedReason('poReceipt', { number: purchase.number ?? purchase.id }).reason,
              actorUserId: actor.userId,
            })
            await this.stock.moveBucketStock({
              tenantId,
              variantId: line.variantId,
              warehouseId: purchase.warehouseId,
              fromBucket: 'DISPONIBLE',
              toBucket: 'QC',
              qty: goodQty,
              actorUserId: actor.userId,
              reason: storedReason('poInspection', { number: purchase.number ?? purchase.id }).reason,
            })
          } else {
            await this.stock.applyOnHandDelta({
              tenantId,
              variantId: line.variantId,
              warehouseId: purchase.warehouseId,
              delta: goodQty,
              type: 'RECEIVE',
              reason: storedReason('poReceipt', { number: purchase.number ?? purchase.id }).reason,
              actorUserId: actor.userId,
            })
          }
          await this.prisma.variant.update({
            where: { id: line.variantId },
            data: { costPrice: new Prisma.Decimal(newCost / 1000) },
          })
          await this.upsertSupplierVariant(
            tenantId,
            purchase.supplierId,
            line.variantId,
            line.unitCostMillimes,
          )
        }
      }
      if (damaged > 0) {
        await this.stock.applyOnHandDelta({
          tenantId,
          variantId: line.variantId,
          warehouseId: purchase.warehouseId,
          delta: damaged,
          type: 'RECEIVE',
          reason: storedReason('poDamagedReceipt', { number: purchase.number ?? purchase.id }).reason,
          actorUserId: actor.userId,
        })
        await this.stock.moveBucketStock({
          tenantId,
          variantId: line.variantId,
          warehouseId: purchase.warehouseId,
          fromBucket: 'DISPONIBLE',
          toBucket: 'ENDOMMAGE',
          qty: damaged,
          actorUserId: actor.userId,
          reason: storedReason('poDamagedOnReceipt', { number: purchase.number ?? purchase.id }).reason,
        })
      }

      await this.prisma.financePurchaseLine.update({
        where: { id: line.id },
        data: { qtyReceived: line.qtyReceived + goodQty + damaged },
      })
    }

    const refreshed = await this.prisma.financePurchase.findFirstOrThrow({
      where: { id: purchaseId },
      include: { lines: true },
    })
    const allReceived = refreshed.lines.every((l) => l.qtyReceived >= l.qty)
    const anyReceived = refreshed.lines.some((l) => l.qtyReceived > 0)
    const status = allReceived
      ? FinancePurchaseStatus.RECEIVED
      : anyReceived
        ? FinancePurchaseStatus.PARTIALLY_RECEIVED
        : refreshed.status
    await this.prisma.financePurchase.update({
      where: { id: purchaseId },
      data: {
        status,
        receivedAt: allReceived ? new Date() : refreshed.receivedAt,
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.purchase.receive',
      entityType: 'FinancePurchase',
      entityId: purchaseId,
      metadata: { receiptId: receipt.id, status },
    })
    return this.getPurchase(tenantId, purchaseId)
  }

  /** Compat : réception intégrale d’un BC (ancien endpoint). */
  async receivePurchaseFull(tenantId: string, actor: Actor, purchaseId: string) {
    const purchase = await this.prisma.financePurchase.findFirst({
      where: { id: purchaseId, tenantId, deletedAt: null },
      include: { lines: true },
    })
    if (!purchase) throw new NotFoundException()
    if (purchase.status === FinancePurchaseStatus.DRAFT) {
      await this.sendPurchase(tenantId, actor, purchaseId)
    }
    return this.receivePurchase(tenantId, actor, purchaseId, {
      lines: purchase.lines.map((l) => ({
        purchaseLineId: l.id,
        qtyReceived: Math.max(0, l.qty - l.qtyReceived),
      })),
    })
  }

  async listReceipts(tenantId: string) {
    const rows = await this.prisma.financePurchaseReceipt.findMany({
      where: { tenantId },
      include: {
        purchase: { include: { supplier: { select: { id: true, name: true } }, lines: true } },
        lines: true,
      },
      orderBy: { receivedAt: 'desc' },
      take: 200,
    })
    return rows.map((r) => ({
      id: r.id,
      receivedAt: r.receivedAt,
      note: r.note,
      purchaseId: r.purchaseId,
      purchaseNumber: r.purchase.number,
      supplier: r.purchase.supplier,
      qtyReceived: r.lines.reduce((s, l) => s + l.qtyReceived, 0),
      discrepancies: r.lines.filter(
        (l) => l.qtyDamaged > 0 || l.qtyMissing > 0 || l.qtyExtra > 0,
      ).length,
    }))
  }

  async reorderSuggestions(tenantId: string) {
    const settings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    const defaultReorder = settings?.defaultReorderPoint ?? 0
    const levels = await this.prisma.inventoryLevel.findMany({
      where: {
        variant: { tenantId, inventoryTracked: true, requiresShipping: true, isBundle: false },
        ...NOT_HELD_LEVEL,
      },
      include: {
        variant: {
          include: { product: { select: { title: true, status: true } } },
        },
      },
    })
    const since = new Date()
    since.setDate(since.getDate() - 30)
    const shipped = await this.prisma.inventoryMovement.groupBy({
      by: ['variantId'],
      where: {
        AND: [
          excludeOpeningOffsetMovementsWhere(),
          {
            tenantId,
            type: 'SHIP',
            createdAt: { gte: since },
          },
        ],
      },
      _sum: { qty: true },
    })
    const velocity = new Map(
      shipped.map((s) => [s.variantId, Math.abs(s._sum.qty ?? 0) / 30]),
    )
    const links = await this.prisma.financeSupplierVariant.findMany({
      where: { tenantId, isPreferred: true },
      include: { supplier: { select: { id: true, name: true, deletedAt: true } } },
    })
    const preferred = new Map(
      links
        .filter((l) => !l.supplier.deletedAt)
        .map((l) => [l.variantId, l]),
    )

    const suggestions: Array<{
      variantId: string
      productTitle: string
      variantTitle: string
      sku: string | null
      available: number
      reorderPoint: number
      dailyVelocity: number
      suggestedQty: number
      supplierId: string | null
      supplierName: string | null
      unitCostMillimes: number | null
    }> = []

    const byVariant = new Map<string, typeof levels>()
    for (const lvl of levels) {
      const list = byVariant.get(lvl.variantId) ?? []
      list.push(lvl)
      byVariant.set(lvl.variantId, list)
    }

    for (const [variantId, lvls] of byVariant) {
      const v = lvls[0]!.variant
      if (v.product.status === 'ARCHIVED') continue
      // Legacy imports may still flag gift cards as shippable.
      if (isGiftCardProduct('', `${v.product.title} ${v.title}`)) continue
      const available = lvls.reduce(
        (s, l) =>
          s +
          Math.max(
            0,
            l.onHand - l.reserved - l.qualityControl - l.damaged - l.safetyStock,
          ),
        0,
      )
      const reorderPoint = Math.max(
        ...lvls.map((l) => l.reorderPoint || defaultReorder),
        defaultReorder,
      )
      const vel = velocity.get(variantId) ?? 0
      const daysCover = vel > 0 ? available / vel : Infinity
      const below = available <= reorderPoint
      const stockOutSoon = vel > 0 && daysCover < 7
      if (!below && !stockOutSoon) continue
      const target = Math.max(reorderPoint * 2, Math.ceil(vel * 14))
      const suggestedQty = Math.max(1, target - available)
      const pref = preferred.get(variantId)
      suggestions.push({
        variantId,
        productTitle: v.product.title,
        variantTitle: v.title,
        sku: v.sku,
        available,
        reorderPoint,
        dailyVelocity: Math.round(vel * 100) / 100,
        suggestedQty,
        supplierId: pref?.supplierId ?? null,
        supplierName: pref?.supplier.name ?? null,
        unitCostMillimes:
          pref?.lastUnitCostMillimes ??
          (v.costPrice != null ? dinarsToMillimes(v.costPrice) : null),
      })
    }
    return suggestions.sort((a, b) => a.available - b.available)
  }

  private async upsertSupplierVariant(
    tenantId: string,
    supplierId: string,
    variantId: string,
    unitCostMillimes: number,
  ) {
    await this.prisma.financeSupplierVariant.upsert({
      where: {
        tenantId_variantId_supplierId: { tenantId, variantId, supplierId },
      },
      create: {
        tenantId,
        supplierId,
        variantId,
        isPreferred: true,
        lastUnitCostMillimes: unitCostMillimes,
      },
      update: { lastUnitCostMillimes: unitCostMillimes, isPreferred: true },
    })
  }

  async renderPurchasePdf(tenantId: string, id: string): Promise<Buffer> {
    const purchase = await this.getPurchase(tenantId, id)
    const company = await this.prisma.tenantCompany.findUnique({ where: { tenantId } })
    const PDFDocument = (await import('pdfkit')).default
    const doc = new PDFDocument({ size: 'A4', margin: 40 })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })

    const title = company?.legalName || company?.tradeName || 'After Lead'
    doc.fontSize(16).font('Helvetica-Bold').text(title)
    if (company?.address) doc.fontSize(9).font('Helvetica').text(company.address)
    if (company?.phone) doc.fontSize(9).text(company.phone)
    doc.moveDown()
    doc.fontSize(14).font('Helvetica-Bold').text(`Bon de commande ${purchase.number ?? ''}`)
    doc.fontSize(10).font('Helvetica')
    doc.text(`Fournisseur : ${purchase.supplier.name}`)
    if (purchase.supplier.phone) doc.text(`Tél. : ${purchase.supplier.phone}`)
    doc.text(`Date : ${new Date(purchase.date).toLocaleDateString('fr-TN')}`)
    if (purchase.expectedAt) {
      doc.text(`Livraison prévue : ${new Date(purchase.expectedAt).toLocaleDateString('fr-TN')}`)
    }
    doc.moveDown()
    doc.font('Helvetica-Bold').text('Désignation', 40, doc.y, { continued: true, width: 220 })
    doc.text('Qté', 260, doc.y, { continued: true, width: 50 })
    doc.text('P.U.', 320, doc.y, { continued: true, width: 80 })
    doc.text('Total', 420, doc.y)
    doc.font('Helvetica')
    let total = 0
    for (const line of purchase.lines) {
      const label = [line.productTitle, line.variantTitle, line.sku].filter(Boolean).join(' — ')
      const lineTotal = line.qty * line.unitCostMillimes
      total += lineTotal
      const y = doc.y
      doc.text(label || line.variantId, 40, y, { width: 210 })
      doc.text(String(line.qty), 260, y, { width: 50 })
      doc.text(moneyAmountText(line.unitCostMillimes / 1000), 320, y, { width: 80 })
      doc.text(moneyAmountText(lineTotal / 1000), 420, y)
    }
    doc.moveDown()
    const extra = this.extraTotal(purchase)
    if (extra > 0) {
      doc.text(`Frais annexes : ${moneyText(extra / 1000)}`)
      total += extra
    }
    doc.font('Helvetica-Bold').text(`Total : ${moneyText(total / 1000)}`)
    if (purchase.note) {
      doc.moveDown()
      doc.font('Helvetica').text(`Note : ${purchase.note}`)
    }
    doc.end()
    return done
  }

  // ─── Payables / payments ──────────────────────────────────────────

  async listPayables(tenantId: string) {
    const suppliers = await this.listSuppliers(tenantId)
    const now = new Date()
    const purchases = await this.prisma.financePurchase.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: {
          in: [
            FinancePurchaseStatus.PARTIALLY_RECEIVED,
            FinancePurchaseStatus.RECEIVED,
            FinancePurchaseStatus.CLOSED,
          ],
        },
      },
      include: { lines: true, supplier: { select: { id: true, name: true } } },
    })
    const aging = { '0-7': 0, '8-15': 0, '16-30': 0, '30+': 0 }
    for (const p of purchases) {
      const received = purchaseReceivedValueMillimes({ lines: p.lines })
      const due = purchaseBalanceDueMillimes(received, p.paidMillimes)
      if (due <= 0) continue
      const anchor = p.receivedAt ?? p.date
      const days = Math.floor((now.getTime() - anchor.getTime()) / 86_400_000)
      const bucket = days <= 7 ? '0-7' : days <= 15 ? '8-15' : days <= 30 ? '16-30' : '30+'
      aging[bucket] += due
    }
    return {
      suppliers: suppliers.filter((s) => s.owed.amountMillimes > 0 || s.received.amountMillimes > 0),
      aging: {
        '0-7': money(aging['0-7']),
        '8-15': money(aging['8-15']),
        '16-30': money(aging['16-30']),
        '30+': money(aging['30+']),
      },
      purchases: purchases.map((p) => ({
        ...this.mapPurchaseSummary(p),
        supplierId: p.supplierId,
      })),
    }
  }

  async createPayment(
    tenantId: string,
    actor: Actor,
    body: {
      supplierId: string
      date: string
      amountMillimes: number
      paymentMethod?: FinancePaymentMethod
      reference?: string
      note?: string
      attachmentId?: string
      allocations?: Array<{ purchaseId: string; amountMillimes: number }>
    },
  ) {
    if (!body.amountMillimes || body.amountMillimes <= 0) {
      throw new BadRequestException(apiMessage('finance.invalidAmount'))
    }
    const supplier = await this.prisma.financeSupplier.findFirst({
      where: { id: body.supplierId, tenantId, deletedAt: null },
    })
    if (!supplier) throw new BadRequestException(apiMessage('finance.supplierNotFound'))

    const payment = await this.prisma.financeSupplierPayment.create({
      data: {
        tenantId,
        supplierId: body.supplierId,
        date: new Date(body.date),
        amountMillimes: body.amountMillimes,
        paymentMethod: body.paymentMethod ?? FinancePaymentMethod.BANK_TRANSFER,
        reference: body.reference || null,
        note: body.note || null,
        attachmentId: body.attachmentId || null,
        createdById: actor.userId,
        allocations: body.allocations?.length
          ? {
              create: body.allocations.map((a) => ({
                purchaseId: a.purchaseId,
                amountMillimes: a.amountMillimes,
              })),
            }
          : undefined,
      },
      include: { allocations: true },
    })

    if (body.allocations?.length) {
      for (const a of body.allocations) {
        await this.prisma.financePurchase.update({
          where: { id: a.purchaseId },
          data: { paidMillimes: { increment: a.amountMillimes } },
        })
      }
    } else {
      // FIFO sur les BC dus du fournisseur
      const open = await this.prisma.financePurchase.findMany({
        where: {
          tenantId,
          supplierId: body.supplierId,
          deletedAt: null,
          status: {
            in: [
              FinancePurchaseStatus.PARTIALLY_RECEIVED,
              FinancePurchaseStatus.RECEIVED,
              FinancePurchaseStatus.CLOSED,
            ],
          },
        },
        include: { lines: true },
        orderBy: { date: 'asc' },
      })
      let left = body.amountMillimes
      for (const p of open) {
        if (left <= 0) break
        const received = purchaseReceivedValueMillimes({ lines: p.lines })
        const due = purchaseBalanceDueMillimes(received, p.paidMillimes)
        if (due <= 0) continue
        const apply = Math.min(due, left)
        await this.prisma.financeSupplierPaymentAllocation.create({
          data: { paymentId: payment.id, purchaseId: p.id, amountMillimes: apply },
        })
        await this.prisma.financePurchase.update({
          where: { id: p.id },
          data: { paidMillimes: { increment: apply } },
        })
        left -= apply
      }
    }

    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.supplier.payment',
      entityType: 'FinanceSupplierPayment',
      entityId: payment.id,
    })
    return payment
  }

  async listPayments(tenantId: string, supplierId?: string) {
    return this.prisma.financeSupplierPayment.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(supplierId ? { supplierId } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true } },
        allocations: true,
      },
      orderBy: { date: 'desc' },
      take: 200,
    })
  }
}
