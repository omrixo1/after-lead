import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  FinanceCostAllocation,
  FinancePaymentMethod,
  FinancePurchaseStatus,
  MembershipRole,
  Prisma,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { StockService } from '../inventory/stock.service'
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

  async listSuppliers(tenantId: string) {
    const suppliers = await this.prisma.financeSupplier.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        purchases: {
          where: { deletedAt: null, status: { not: FinancePurchaseStatus.CANCELLED } },
          include: { lines: true },
        },
        variantLinks: { where: { isPreferred: true } },
        payments: { where: { deletedAt: null } },
      },
      orderBy: { name: 'asc' },
    })
    return suppliers.map((s) => this.mapSupplierRow(s))
  }

  async getSupplier(tenantId: string, id: string) {
    const s = await this.prisma.financeSupplier.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        purchases: {
          where: { deletedAt: null },
          include: { lines: true },
          orderBy: { date: 'desc' },
          take: 50,
        },
        payments: {
          where: { deletedAt: null },
          orderBy: { date: 'desc' },
          take: 50,
        },
        variantLinks: true,
      },
    })
    if (!s) throw new NotFoundException()
    return {
      ...this.mapSupplierRow(s),
      address: s.address,
      paymentTerms: s.paymentTerms,
      currency: s.currency,
      note: s.note,
      contactName: s.contactName,
      purchases: s.purchases.map((p) => this.mapPurchaseSummary(p)),
      payments: s.payments.map((pay) => ({
        id: pay.id,
        date: pay.date,
        amount: money(pay.amountMillimes),
        paymentMethod: pay.paymentMethod,
        reference: pay.reference,
        note: pay.note,
      })),
      products: s.variantLinks.map((v) => ({
        variantId: v.variantId,
        lastUnitCostMillimes: v.lastUnitCostMillimes,
        isPreferred: v.isPreferred,
      })),
    }
  }

  private mapSupplierRow(s: {
    id: string
    name: string
    contactName: string | null
    phone: string | null
    email: string | null
    avgLeadDays: number | null
    purchases: Array<{
      paidMillimes: number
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
  }) {
    let purchased = 0
    let received = 0
    let paid = 0
    const variantIds = new Set<string>()
    for (const p of s.purchases) {
      paid += p.paidMillimes
      for (const l of p.lines) {
        variantIds.add(l.variantId)
        purchased += l.qty * l.unitCostMillimes
        const unit = l.landedUnitCostMillimes ?? l.unitCostMillimes
        received += l.qtyReceived * unit
      }
    }
    if (s.payments) {
      paid = s.payments.reduce((acc, p) => acc + p.amountMillimes, 0)
    }
    for (const v of s.variantLinks ?? []) variantIds.add(v.variantId)
    return {
      id: s.id,
      name: s.name,
      contactName: s.contactName,
      phone: s.phone,
      email: s.email,
      avgLeadDays: s.avgLeadDays,
      productCount: variantIds.size,
      purchased: money(purchased),
      received: money(received),
      paid: money(paid),
      owed: money(purchaseBalanceDueMillimes(received, paid)),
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

  async createSupplier(
    tenantId: string,
    actor: Actor,
    body: {
      name: string
      contactName?: string
      phone?: string
      email?: string
      address?: string
      paymentTerms?: string
      currency?: string
      avgLeadDays?: number
      note?: string
    },
  ) {
    const row = await this.prisma.financeSupplier.create({
      data: {
        tenantId,
        name: body.name.trim(),
        contactName: body.contactName?.trim() || null,
        phone: body.phone || null,
        email: body.email || null,
        address: body.address || null,
        paymentTerms: body.paymentTerms || null,
        currency: body.currency || 'TND',
        avgLeadDays: body.avgLeadDays ?? null,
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

  async updateSupplier(
    tenantId: string,
    actor: Actor,
    id: string,
    body: Partial<{
      name: string
      contactName: string | null
      phone: string | null
      email: string | null
      address: string | null
      paymentTerms: string | null
      currency: string
      avgLeadDays: number | null
      note: string | null
    }>,
  ) {
    const existing = await this.prisma.financeSupplier.findFirst({
      where: { id, tenantId, deletedAt: null },
    })
    if (!existing) throw new NotFoundException()
    const row = await this.prisma.financeSupplier.update({
      where: { id },
      data: {
        ...(body.name != null ? { name: body.name.trim() } : {}),
        ...(body.contactName !== undefined ? { contactName: body.contactName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.paymentTerms !== undefined ? { paymentTerms: body.paymentTerms } : {}),
        ...(body.currency !== undefined ? { currency: body.currency } : {}),
        ...(body.avgLeadDays !== undefined ? { avgLeadDays: body.avgLeadDays } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
      },
    })
    await auditFinanceWrite(this.prisma, {
      tenantId,
      actorUserId: actor.userId,
      action: 'finance.supplier.update',
      entityType: 'FinanceSupplier',
      entityId: id,
    })
    return row
  }

  async archiveSupplier(tenantId: string, actor: Actor, id: string) {
    const existing = await this.prisma.financeSupplier.findFirst({
      where: { id, tenantId, deletedAt: null },
    })
    if (!existing) throw new NotFoundException()
    await this.prisma.financeSupplier.update({
      where: { id },
      data: { deletedAt: new Date() },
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
        tenantId,
        type: 'SHIP',
        createdAt: { gte: since },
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
      purchases: purchases.map((p) => this.mapPurchaseSummary(p)),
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
