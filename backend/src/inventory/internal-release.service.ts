import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  InternalReleaseBeneficiaryType,
  InternalReleaseHandoverMode,
  InternalReleaseKind,
  InternalReleaseReturnCondition,
  InternalReleaseStatus,
  Prisma,
} from '@prisma/client'
import { storedReason } from '@afterlead/shared'

import { apiMessage } from '../common/api-text'
import { dinarsToMillimes } from '../finance/money'
import { PrismaService } from '../prisma/prisma.service'
import { InternalReleaseStorageService } from './internal-release-storage.service'
import { StockService } from './stock.service'
import { WarehouseService } from './warehouse.service'

const BENEFICIARY = new Set(Object.values(InternalReleaseBeneficiaryType))
const HANDOVER = new Set(Object.values(InternalReleaseHandoverMode))
const KIND = new Set(Object.values(InternalReleaseKind))
const OPEN_LOAN: InternalReleaseStatus[] = ['HANDED_OVER', 'SIGNED', 'OVERDUE']
const UNSIGNED: InternalReleaseStatus[] = ['HANDED_OVER', 'OVERDUE']

export type InternalReleaseLineInput = { variantId: string; quantity: number }

export type InternalReleaseWrite = {
  beneficiaryType?: string
  beneficiaryName?: string
  beneficiaryPhone?: string
  organisation?: string | null
  requestedByUserId?: string | null
  reason?: string
  campaign?: string | null
  handoverMode?: string
  kind?: string
  returnDueAt?: string | null
  note?: string | null
  warehouseId?: string | null
  carrierAccountId?: string | null
  shippingGov?: string | null
  shippingCity?: string | null
  shippingAddress?: string | null
  deliveryCost?: number | null
  lines?: InternalReleaseLineInput[]
  submit?: boolean
}

@Injectable()
export class InternalReleaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly warehouses: WarehouseService,
    private readonly storage: InternalReleaseStorageService,
  ) {}

  async list(
    tenantId: string,
    query: { status?: string; unsigned?: string; unsignedOverdue?: string; q?: string },
  ) {
    await this.markOverdue(tenantId)
    const where: Prisma.InternalReleaseWhereInput = { tenantId }
    if (query.status && query.status !== 'all') {
      where.status = query.status as InternalReleaseStatus
    }
    if (query.unsigned === '1' || query.unsignedOverdue === '1') {
      where.status = { in: UNSIGNED }
      where.signedAt = null
      where.documentStorageKey = null
    }
    if (query.unsignedOverdue === '1') {
      where.handedOverAt = { lte: new Date(Date.now() - 48 * 3600_000) }
    }
    const q = String(query.q ?? '').trim()
    if (q) {
      where.OR = [
        { number: { contains: q, mode: 'insensitive' } },
        { beneficiaryName: { contains: q, mode: 'insensitive' } },
        { organisation: { contains: q, mode: 'insensitive' } },
        { campaign: { contains: q, mode: 'insensitive' } },
        { reason: { contains: q, mode: 'insensitive' } },
      ]
    }
    const rows = await this.prisma.internalRelease.findMany({
      where,
      include: { lines: { orderBy: { sortOrder: 'asc' } }, warehouse: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    return { items: rows.map((row) => this.serialize(row)) }
  }

  async get(tenantId: string, id: string) {
    await this.markOverdue(tenantId)
    const row = await this.load(tenantId, id)
    return this.serialize(row)
  }

  async members(tenantId: string) {
    const rows = await this.prisma.membership.findMany({
      where: { tenantId, disabledAt: null },
      select: { userId: true, user: { select: { fullName: true, email: true } } },
      orderBy: { createdAt: 'asc' },
    })
    return {
      items: rows.map((row) => ({
        userId: row.userId,
        name: row.user.fullName || row.user.email || row.userId,
      })),
    }
  }

  async create(tenantId: string, actorUserId: string, body: InternalReleaseWrite) {
    const data = await this.normalize(tenantId, actorUserId, body, true)
    const created = await this.prisma.$transaction(async (tx) => {
      const settings = await tx.tenantInventorySettings.upsert({
        where: { tenantId },
        create: { tenantId, internalReleaseSeq: 1 },
        update: { internalReleaseSeq: { increment: 1 } },
      })
      const seq = settings.internalReleaseSeq
      const number = `BS-${String(seq).padStart(4, '0')}`
      return tx.internalRelease.create({
        data: {
          tenantId,
          seq,
          number,
          status: body.submit ? InternalReleaseStatus.PENDING_APPROVAL : InternalReleaseStatus.DRAFT,
          ...data.header,
          lines: { create: data.lines },
        },
        include: { lines: { orderBy: { sortOrder: 'asc' } }, warehouse: { select: { id: true, name: true } } },
      })
    })
    return this.serialize(created)
  }

  async update(tenantId: string, id: string, actorUserId: string, body: InternalReleaseWrite) {
    const row = await this.load(tenantId, id)
    if (row.status !== InternalReleaseStatus.DRAFT) {
      throw new BadRequestException(apiMessage('internalRelease.badStatus'))
    }
    const data = await this.normalize(tenantId, actorUserId, body, false)
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.internalReleaseLine.deleteMany({ where: { releaseId: id, tenantId } })
      return tx.internalRelease.update({
        where: { id },
        data: {
          ...data.header,
          ...(body.submit ? { status: InternalReleaseStatus.PENDING_APPROVAL } : {}),
          lines: { create: data.lines },
        },
        include: { lines: { orderBy: { sortOrder: 'asc' } }, warehouse: { select: { id: true, name: true } } },
      })
    })
    return this.serialize(updated)
  }

  async submit(tenantId: string, id: string) {
    const row = await this.load(tenantId, id)
    if (row.status !== InternalReleaseStatus.DRAFT) {
      throw new BadRequestException(apiMessage('internalRelease.badStatus'))
    }
    const updated = await this.prisma.internalRelease.update({
      where: { id },
      data: { status: InternalReleaseStatus.PENDING_APPROVAL },
      include: { lines: { orderBy: { sortOrder: 'asc' } }, warehouse: { select: { id: true, name: true } } },
    })
    return this.serialize(updated)
  }

  async approve(tenantId: string, id: string, actorUserId: string) {
    const row = await this.load(tenantId, id)
    if (row.status !== InternalReleaseStatus.PENDING_APPROVAL && row.status !== InternalReleaseStatus.DRAFT) {
      throw new BadRequestException(apiMessage('internalRelease.badStatus'))
    }
    if (row.requestedByUserId === actorUserId) {
      throw new ForbiddenException(apiMessage('internalRelease.selfApprove'))
    }
    const reason = storedReason('internalReleaseReserve', { reason: row.reason }).reason
    await this.prisma.$transaction(async (tx) => {
      const reserved = await this.stock.reserveInternalRelease({
        tenantId,
        releaseId: id,
        warehouseId: row.warehouseId,
        lines: row.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, title: l.title })),
        reason,
        actorUserId,
        tx,
      })
      if (!reserved.ok) throw new BadRequestException(apiMessage('internalRelease.stockShort'))
      await tx.internalRelease.update({
        where: { id },
        data: {
          status: InternalReleaseStatus.APPROVED,
          approvedByUserId: actorUserId,
          approvedAt: new Date(),
          reservedAt: new Date(),
        },
      })
    })
    return this.get(tenantId, id)
  }

  async handover(tenantId: string, id: string, actorUserId: string) {
    const row = await this.load(tenantId, id)
    if (row.status !== InternalReleaseStatus.APPROVED || row.handoverMode !== InternalReleaseHandoverMode.PICKUP) {
      throw new BadRequestException(apiMessage('internalRelease.badStatus'))
    }
    await this.stockOut(tenantId, row, actorUserId, false)
    return this.get(tenantId, id)
  }

  async ship(tenantId: string, id: string, actorUserId: string, trackingNumber?: string | null) {
    const row = await this.load(tenantId, id)
    if (row.status !== InternalReleaseStatus.APPROVED || row.handoverMode !== InternalReleaseHandoverMode.CARRIER) {
      throw new BadRequestException(apiMessage('internalRelease.badStatus'))
    }
    await this.stockOut(tenantId, row, actorUserId, true, trackingNumber)
    return this.get(tenantId, id)
  }

  async sign(
    tenantId: string,
    id: string,
    actorUserId: string,
    body: { signerName?: string; mimeType?: string; contentBase64?: string },
  ) {
    const row = await this.load(tenantId, id)
    this.assertHanded(row.status)
    const signerName = String(body.signerName ?? '').trim()
    if (!signerName) throw new BadRequestException(apiMessage('internalRelease.signRequired'))
    const file = this.storage.put(tenantId, {
      mimeType: body.mimeType || 'image/png',
      contentBase64: body.contentBase64,
      fileName: 'signature.png',
    })
    await this.prisma.internalRelease.update({
      where: { id },
      data: {
        signerName,
        signedAt: new Date(),
        signatureStorageKey: file.key,
        signatureMime: file.mimeType,
        status: InternalReleaseStatus.SIGNED,
      },
    })
    void actorUserId
    return this.get(tenantId, id)
  }

  async attachDocument(
    tenantId: string,
    id: string,
    actorUserId: string,
    body: { fileName?: string; mimeType?: string; contentBase64?: string },
  ) {
    const row = await this.load(tenantId, id)
    this.assertHanded(row.status)
    const file = this.storage.put(tenantId, body)
    await this.prisma.internalRelease.update({
      where: { id },
      data: {
        documentStorageKey: file.key,
        documentFileName: file.fileName,
        documentMime: file.mimeType,
        documentUploadedAt: new Date(),
        documentUploadedByUserId: actorUserId,
        signedAt: row.signedAt ?? new Date(),
        status: row.status === InternalReleaseStatus.RETURNED ? row.status : InternalReleaseStatus.SIGNED,
      },
    })
    return this.get(tenantId, id)
  }

  async cancel(tenantId: string, id: string, actorUserId: string) {
    const row = await this.load(tenantId, id)
    if (
      row.status !== InternalReleaseStatus.DRAFT &&
      row.status !== InternalReleaseStatus.PENDING_APPROVAL &&
      row.status !== InternalReleaseStatus.APPROVED
    ) {
      throw new BadRequestException(apiMessage('internalRelease.badStatus'))
    }
    await this.prisma.$transaction(async (tx) => {
      if (row.status === InternalReleaseStatus.APPROVED) {
        await this.stock.releaseInternalRelease({
          tenantId,
          releaseId: id,
          warehouseId: row.warehouseId,
          lines: row.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, title: l.title })),
          reason: storedReason('internalRelease', { reason: row.reason }).reason,
          actorUserId,
          tx,
        })
      }
      await tx.internalRelease.update({
        where: { id },
        data: {
          status: InternalReleaseStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledByUserId: actorUserId,
        },
      })
    })
    return this.get(tenantId, id)
  }

  async returnLoan(
    tenantId: string,
    id: string,
    actorUserId: string,
    condition: string,
  ) {
    const row = await this.load(tenantId, id)
    if (row.kind !== InternalReleaseKind.LOAN || !OPEN_LOAN.includes(row.status)) {
      throw new BadRequestException(apiMessage('internalRelease.badStatus'))
    }
    const cond =
      condition === InternalReleaseReturnCondition.DAMAGED
        ? InternalReleaseReturnCondition.DAMAGED
        : InternalReleaseReturnCondition.RESTOCK
    await this.prisma.$transaction(async (tx) => {
      await this.stock.returnInternalRelease({
        tenantId,
        releaseId: id,
        warehouseId: row.warehouseId,
        lines: row.lines.map((l) => ({
          variantId: l.variantId,
          quantity: l.quantity,
          title: l.title,
          unitCost: l.unitCost == null ? null : Number(l.unitCost),
        })),
        condition: cond,
        reason: storedReason('internalReturn', { reason: row.reason }).reason,
        actorUserId,
        tx,
      })
      if (cond === InternalReleaseReturnCondition.RESTOCK && row.expenseId) {
        await tx.financeExpense.updateMany({
          where: { id: row.expenseId, tenantId, deletedAt: null },
          data: { deletedAt: new Date() },
        })
      }
      await tx.internalRelease.update({
        where: { id },
        data: {
          status: InternalReleaseStatus.RETURNED,
          returnedAt: new Date(),
          returnCondition: cond,
        },
      })
    })
    return this.get(tenantId, id)
  }

  async pdf(tenantId: string, id: string): Promise<Buffer> {
    const row = await this.load(tenantId, id)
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
    doc.moveDown(0.4)
    doc.fontSize(14).text(`Bon de sortie ${row.number}`)
    doc.fontSize(10).font('Helvetica')
    doc.text(`Date : ${row.createdAt.toLocaleDateString('fr-TN')}`)
    doc.text(`Entrepôt : ${row.warehouse.name}`)
    doc.text(`Bénéficiaire : ${row.beneficiaryName} · ${row.beneficiaryPhone}`)
    if (row.organisation) doc.text(`Organisation : ${row.organisation}`)
    doc.text(`Motif : ${row.reason}${row.campaign ? ` · ${row.campaign}` : ''}`)
    doc.text(`Type : ${row.kind === InternalReleaseKind.LOAN ? 'Prêt' : 'Don'}`)
    if (row.kind === InternalReleaseKind.LOAN && row.returnDueAt) {
      doc.text(`Retour prévu : ${row.returnDueAt.toLocaleDateString('fr-TN')}`)
    }
    doc.moveDown()
    doc.font('Helvetica-Bold').text('Produits')
    doc.font('Helvetica')
    for (const line of row.lines) {
      doc.text(`${line.title}${line.sku ? ` (${line.sku})` : ''}  × ${line.quantity}`)
    }
    doc.moveDown(2)
    const y = doc.y
    doc.text('Bénéficiaire', 40, y)
    doc.text('Remis par', 320, y)
    doc.moveDown(3)
    doc.text('Signature', 40, doc.y)
    doc.text('Signature', 320, y + 48)
    doc.end()
    return done
  }

  fileStream(tenantId: string, id: string, kind: 'signature' | 'document') {
    return this.load(tenantId, id).then((row) => {
      const key = kind === 'signature' ? row.signatureStorageKey : row.documentStorageKey
      const mime = kind === 'signature' ? row.signatureMime : row.documentMime
      if (!key) throw new NotFoundException(apiMessage('internalRelease.notFound'))
      return { stream: this.storage.open(key), mime: mime || 'application/octet-stream' }
    })
  }

  private async stockOut(
    tenantId: string,
    row: Awaited<ReturnType<InternalReleaseService['load']>>,
    actorUserId: string,
    shipped: boolean,
    trackingNumber?: string | null,
  ) {
    const reason = storedReason('internalRelease', { reason: row.reason }).reason
    await this.prisma.$transaction(async (tx) => {
      const { cogs } = await this.stock.shipInternalRelease({
        tenantId,
        releaseId: row.id,
        warehouseId: row.warehouseId,
        lines: row.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, title: l.title })),
        reason,
        actorUserId,
        tx,
      })
      const expenseId = await this.bookExpense(tx, tenantId, row, cogs, actorUserId)
      const now = new Date()
      await tx.internalRelease.update({
        where: { id: row.id },
        data: {
          status: InternalReleaseStatus.HANDED_OVER,
          handedOverByUserId: actorUserId,
          handedOverAt: now,
          stockOutAt: now,
          shippedAt: shipped ? now : null,
          trackingNumber: trackingNumber?.trim() || row.trackingNumber,
          cogsAmount: cogs,
          expenseId,
        },
      })
    })
  }

  private async bookExpense(
    tx: Prisma.TransactionClient,
    tenantId: string,
    row: { id: string; number: string; reason: string; deliveryCost: Prisma.Decimal },
    cogs: number,
    actorUserId: string,
  ) {
    await tx.tenantFinanceSettings.upsert({
      where: { tenantId },
      create: { tenantId },
      update: {},
    })
    let category = await tx.financeExpenseCategory.findFirst({
      where: { tenantId, key: 'marketing_samples', deletedAt: null },
    })
    if (!category) {
      category = await tx.financeExpenseCategory.create({
        data: {
          tenantId,
          key: 'marketing_samples',
          nameFr: 'Marketing / échantillons',
          nameEn: 'Marketing / samples',
          nameAr: 'تسويق / عينات',
          sortOrder: 15,
          isSystem: true,
        },
      })
    }
    const amount = dinarsToMillimes(cogs) + dinarsToMillimes(row.deliveryCost)
    const expense = await tx.financeExpense.create({
      data: {
        tenantId,
        date: new Date(),
        categoryId: category.id,
        amountMillimes: amount,
        note: `${row.number} · ${row.reason}`,
        createdById: actorUserId,
        internalReleaseId: row.id,
      },
    })
    return expense.id
  }

  private async normalize(tenantId: string, actorUserId: string, body: InternalReleaseWrite, creating: boolean) {
    const beneficiaryType = String(body.beneficiaryType ?? '').toUpperCase()
    const handoverMode = String(body.handoverMode ?? '').toUpperCase()
    const kind = String(body.kind ?? '').toUpperCase()
    const beneficiaryName = String(body.beneficiaryName ?? '').trim()
    const beneficiaryPhone = String(body.beneficiaryPhone ?? '').trim()
    const reason = String(body.reason ?? '').trim()
    const linesIn = Array.isArray(body.lines) ? body.lines : []
    if (
      !BENEFICIARY.has(beneficiaryType as InternalReleaseBeneficiaryType) ||
      !HANDOVER.has(handoverMode as InternalReleaseHandoverMode) ||
      !KIND.has(kind as InternalReleaseKind) ||
      !beneficiaryName ||
      !beneficiaryPhone ||
      !reason ||
      !linesIn.length
    ) {
      throw new BadRequestException(apiMessage('internalRelease.invalid'))
    }
    if (kind === InternalReleaseKind.LOAN && !body.returnDueAt) {
      throw new BadRequestException(apiMessage('internalRelease.loanDueRequired'))
    }
    if (handoverMode === InternalReleaseHandoverMode.CARRIER) {
      if (!String(body.shippingGov ?? '').trim() || !String(body.shippingCity ?? '').trim() || !String(body.shippingAddress ?? '').trim()) {
        throw new BadRequestException(apiMessage('internalRelease.carrierAddress'))
      }
    }
    const fallbackWarehouse = await this.warehouses.getDefaultWarehouse(tenantId)
    const warehouseId = String(body.warehouseId ?? '').trim() || fallbackWarehouse?.id || ''
    const warehouse = warehouseId
      ? await this.prisma.warehouse.findFirst({ where: { id: warehouseId, tenantId } })
      : null
    if (!warehouse) throw new BadRequestException(apiMessage('internalRelease.invalid'))

    const variantIds = [...new Set(linesIn.map((l) => String(l.variantId)))]
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: variantIds } },
      include: { bundleComponents: true, product: { select: { title: true } } },
    })
    const byId = new Map(variants.map((v) => [v.id, v]))
    const lines = linesIn.map((line, index) => {
      const variant = byId.get(String(line.variantId))
      const quantity = Math.trunc(Number(line.quantity) || 0)
      if (!variant || quantity <= 0) throw new BadRequestException(apiMessage('internalRelease.invalid'))
      const components = variant.isBundle
        ? variant.bundleComponents.map((c) => ({ variantId: c.componentVariantId, quantity: c.qty * quantity }))
        : null
      return {
        tenantId,
        variantId: variant.id,
        quantity,
        title: variant.title || variant.product.title,
        sku: variant.sku,
        isBundle: variant.isBundle,
        components: components ?? undefined,
        unitCost: variant.costPrice,
        sortOrder: index,
      }
    })

    let deliveryCost = Number(body.deliveryCost ?? 0)
    if (handoverMode === InternalReleaseHandoverMode.CARRIER && !(deliveryCost > 0)) {
      if (body.carrierAccountId) {
        const carrier = await this.prisma.carrierAccount.findFirst({
          where: { id: body.carrierAccountId, tenantId },
          select: { defaultDeliveryFee: true },
        })
        deliveryCost = Number(carrier?.defaultDeliveryFee ?? 7)
      } else {
        deliveryCost = 7
      }
    }
    if (handoverMode === InternalReleaseHandoverMode.PICKUP) deliveryCost = 0

    const requestedByUserId = String(body.requestedByUserId ?? '').trim() || actorUserId
    void creating
    return {
      header: {
        beneficiaryType: beneficiaryType as InternalReleaseBeneficiaryType,
        beneficiaryName,
        beneficiaryPhone,
        organisation: String(body.organisation ?? '').trim() || null,
        requestedByUserId,
        reason,
        campaign: String(body.campaign ?? '').trim() || null,
        handoverMode: handoverMode as InternalReleaseHandoverMode,
        kind: kind as InternalReleaseKind,
        returnDueAt: kind === InternalReleaseKind.LOAN && body.returnDueAt ? new Date(body.returnDueAt) : null,
        note: String(body.note ?? '').trim() || null,
        warehouseId,
        carrierAccountId: handoverMode === InternalReleaseHandoverMode.CARRIER ? body.carrierAccountId || null : null,
        shippingGov: handoverMode === InternalReleaseHandoverMode.CARRIER ? String(body.shippingGov).trim() : null,
        shippingCity: handoverMode === InternalReleaseHandoverMode.CARRIER ? String(body.shippingCity).trim() : null,
        shippingAddress: handoverMode === InternalReleaseHandoverMode.CARRIER ? String(body.shippingAddress).trim() : null,
        deliveryCost,
      },
      lines,
    }
  }

  private async load(tenantId: string, id: string) {
    const row = await this.prisma.internalRelease.findFirst({
      where: { id, tenantId },
      include: { lines: { orderBy: { sortOrder: 'asc' } }, warehouse: { select: { id: true, name: true } } },
    })
    if (!row) throw new NotFoundException(apiMessage('internalRelease.notFound'))
    return row
  }

  private async markOverdue(tenantId: string) {
    await this.prisma.internalRelease.updateMany({
      where: {
        tenantId,
        kind: InternalReleaseKind.LOAN,
        status: { in: [InternalReleaseStatus.HANDED_OVER, InternalReleaseStatus.SIGNED] },
        returnDueAt: { lt: new Date() },
      },
      data: { status: InternalReleaseStatus.OVERDUE },
    })
  }

  private assertHanded(status: InternalReleaseStatus) {
    if (
      status !== InternalReleaseStatus.HANDED_OVER &&
      status !== InternalReleaseStatus.SIGNED &&
      status !== InternalReleaseStatus.OVERDUE
    ) {
      throw new BadRequestException(apiMessage('internalRelease.badStatus'))
    }
  }

  private serialize(row: {
    id: string
    number: string
    status: InternalReleaseStatus
    beneficiaryType: InternalReleaseBeneficiaryType
    beneficiaryName: string
    beneficiaryPhone: string
    organisation: string | null
    requestedByUserId: string
    reason: string
    campaign: string | null
    handoverMode: InternalReleaseHandoverMode
    kind: InternalReleaseKind
    returnDueAt: Date | null
    note: string | null
    warehouseId: string
    warehouse: { id: string; name: string }
    carrierAccountId: string | null
    shippingGov: string | null
    shippingCity: string | null
    shippingAddress: string | null
    deliveryCost: Prisma.Decimal
    approvedByUserId: string | null
    approvedAt: Date | null
    handedOverAt: Date | null
    stockOutAt: Date | null
    shippedAt: Date | null
    trackingNumber: string | null
    signerName: string | null
    signedAt: Date | null
    signatureStorageKey: string | null
    documentStorageKey: string | null
    documentFileName: string | null
    returnedAt: Date | null
    returnCondition: InternalReleaseReturnCondition | null
    cancelledAt: Date | null
    cogsAmount: Prisma.Decimal | null
    expenseId: string | null
    createdAt: Date
    lines: Array<{
      id: string
      variantId: string
      quantity: number
      title: string
      sku: string | null
      isBundle: boolean
      unitCost: Prisma.Decimal | null
    }>
  }) {
    const unsigned =
      (row.status === InternalReleaseStatus.HANDED_OVER || row.status === InternalReleaseStatus.OVERDUE) &&
      !row.signedAt &&
      !row.documentStorageKey
    return {
      ...row,
      deliveryCost: Number(row.deliveryCost),
      cogsAmount: row.cogsAmount == null ? null : Number(row.cogsAmount),
      unsigned,
      lines: row.lines.map((l) => ({ ...l, unitCost: l.unitCost == null ? null : Number(l.unitCost) })),
    }
  }
}

