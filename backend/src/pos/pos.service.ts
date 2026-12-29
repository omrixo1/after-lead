import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  MembershipRole,
  OrderStatus,
  Prisma,
  type PosRegister,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { readDocumentLocale, type DocumentLocale } from '../tenant/document-locale'
import { OrderTransitionService } from '../orders/order-transition.service'
import { phoneNormalizedOf } from '../orders/phone-normalized'
import { StockService } from '../inventory/stock.service'
import {
  ensureCommerceDefaults,
  ensureDefaultWarehouseRow,
  ensureSystemPosChannel,
} from '../tenant/tenant-seed'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { computeChangeDue, computePosDiscount, roundMoney, type PosDiscountKind } from './pos-math'
import { kitsPossibleForComponents } from '../inventory/kit-availability'
import { loadComponentAvailableMap } from '../inventory/kit-component-stock'
import { NOT_HELD_LEVEL } from '../inventory/stock-position'

export type PosPaymentMethod = 'CASH' | 'OTHER'

export type PosSaleLineInput = {
  title: string
  quantity: number
  unitPrice: number
  variantId?: string | null
  variantTitle?: string | null
  sku?: string | null
  imageUrl?: string | null
  /** Article personnalisé (hors stock). */
  custom?: boolean
}

export type FinalizePosSaleInput = {
  deviceKey: string
  lines: PosSaleLineInput[]
  customerName?: string
  customerPhone?: string
  discountKind?: PosDiscountKind | null
  discountValue?: number | null
  paymentMethod: PosPaymentMethod
  otherNote?: string | null
  cashReceived?: number | null
  /** Permissions effectives (hors admin). */
  canEditPrice?: boolean
  canDiscount?: boolean
}

type Actor = {
  userId: string
  role: MembershipRole | null | undefined
}

@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
    private readonly stock: StockService,
  ) {}

  private isAdmin(role: MembershipRole | null | undefined) {
    return role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN
  }

  async ensurePosChannel(tenantId: string) {
    const { boutique, posChannel } = await ensureCommerceDefaults(this.prisma, tenantId)
    return { boutique, posChannel }
  }

  async getRegister(tenantId: string, deviceKey: string): Promise<PosRegister & {
    boutiqueName: string
    warehouseName: string
    channelId: string
    channelName: string
    documentLocale: DocumentLocale
  }> {
    const key = cleanDeviceKey(deviceKey)
    const { boutique, posChannel } = await this.ensurePosChannel(tenantId)
    const warehouse = await ensureDefaultWarehouseRow(this.prisma, tenantId)

    let row = await this.prisma.posRegister.findUnique({
      where: { tenantId_deviceKey: { tenantId, deviceKey: key } },
    })
    if (!row) {
      row = await this.prisma.posRegister.create({
        data: {
          tenantId,
          deviceKey: key,
          boutiqueId: boutique.id,
          warehouseId: warehouse.id,
          printReceipt: true,
          allowSellWithoutStock: false,
          defaultCustomerName: 'Client de passage',
        },
      })
    }

    const [boutiqueRow, warehouseRow, documentLocale] = await Promise.all([
      this.prisma.boutique.findFirst({ where: { id: row.boutiqueId, tenantId }, select: { name: true } }),
      this.prisma.warehouse.findFirst({ where: { id: row.warehouseId, tenantId }, select: { name: true } }),
      readDocumentLocale(this.prisma, tenantId),
    ])

    return {
      ...row,
      boutiqueName: boutiqueRow?.name ?? boutique.name,
      warehouseName: warehouseRow?.name ?? warehouse.name,
      channelId: posChannel.id,
      channelName: posChannel.name,
      documentLocale,
    }
  }

  async patchRegister(
    tenantId: string,
    deviceKey: string,
    body: {
      name?: string | null
      boutiqueId?: string
      warehouseId?: string
      completionStageId?: string | null
      printReceipt?: boolean
      allowSellWithoutStock?: boolean
      defaultCustomerName?: string
    },
    actor: Actor,
  ) {
    if (!this.isAdmin(actor.role)) {
      // pos.settings vérifié par le guard ; admin bypass déjà.
    }
    const current = await this.getRegister(tenantId, deviceKey)
    const data: Prisma.PosRegisterUpdateInput = {}

    if (body.name !== undefined) data.name = body.name?.trim() || null
    if (typeof body.printReceipt === 'boolean') data.printReceipt = body.printReceipt
    if (typeof body.allowSellWithoutStock === 'boolean') {
      data.allowSellWithoutStock = body.allowSellWithoutStock
    }
    if (body.defaultCustomerName !== undefined) {
      const n = body.defaultCustomerName.trim() || 'Client de passage'
      data.defaultCustomerName = n
    }
    if (body.boutiqueId) {
      const b = await this.prisma.boutique.findFirst({
        where: { id: body.boutiqueId, tenantId },
      })
      if (!b) throw new BadRequestException(apiMessage('pos.shopNotFound'))
      data.boutique = { connect: { id: b.id } }
      // Garder le canal POS sur la même boutique.
      await this.prisma.salesChannel.updateMany({
        where: { tenantId, integration: 'pos', archivedAt: null },
        data: { boutiqueId: b.id },
      })
    }
    if (body.warehouseId) {
      const w = await this.prisma.warehouse.findFirst({
        where: { id: body.warehouseId, tenantId, archivedAt: null, active: true },
      })
      if (!w) throw new BadRequestException(apiMessage('wms.locationNotFound'))
      data.warehouse = { connect: { id: w.id } }
    }
    if (body.completionStageId !== undefined) {
      if (body.completionStageId === null || body.completionStageId === '') {
        data.completionStage = { disconnect: true }
      } else {
        const stage = await this.prisma.orderStage.findFirst({
          where: {
            id: body.completionStageId,
            tenantId,
            enabled: true,
            globalStatus: OrderStatus.DELIVERED,
          },
        })
        if (!stage) throw new BadRequestException(apiMessage('pos.invalidEndStage'))
        data.completionStage = { connect: { id: stage.id } }
      }
    }

    await this.prisma.posRegister.update({ where: { id: current.id }, data })
    return this.getRegister(tenantId, deviceKey)
  }

  async catalog(
    tenantId: string,
    opts: { q?: string; categoryId?: string; warehouseId: string; limit?: number },
  ) {
    const limit = Math.min(100, Math.max(1, opts.limit ?? 48))
    const q = opts.q?.trim() ?? ''
    const warehouseId = opts.warehouseId

    const variants = await this.prisma.variant.findMany({
      where: {
        tenantId,
        product: {
          status: 'ACTIVE',
          ...(opts.categoryId ? { categoryId: opts.categoryId } : {}),
        },
        ...(q
          ? {
              OR: [
                { sku: { equals: q, mode: 'insensitive' } },
                { barcode: { equals: q, mode: 'insensitive' } },
                { title: { contains: q, mode: 'insensitive' } },
                { product: { title: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      take: limit,
      orderBy: [{ product: { title: 'asc' } }, { title: 'asc' }],
      select: {
        id: true,
        title: true,
        sku: true,
        barcode: true,
        price: true,
        imageUrl: true,
        requiresShipping: true,
        isBundle: true,
        isQuantityOffer: true,
        product: {
          select: {
            id: true,
            title: true,
            imageUrl: true,
            sellWithoutStock: true,
            categoryId: true,
          },
        },
        levels: {
          where: { warehouseId, ...NOT_HELD_LEVEL },
          select: { onHand: true, reserved: true },
        },
        bundleComponents: {
          select: { componentVariantId: true, qty: true },
        },
      },
    })

    const kitComponentIds = variants.flatMap((v) =>
      v.isBundle && !v.isQuantityOffer ? v.bundleComponents.map((c) => c.componentVariantId) : [],
    )
    const kitFree = await loadComponentAvailableMap(this.prisma, {
      tenantId,
      variantIds: kitComponentIds,
      warehouseId,
    })

    return {
      items: variants.map((v) => {
        const isKit = Boolean(v.isBundle && !v.isQuantityOffer && v.bundleComponents.length > 0)
        let available: number
        if (isKit) {
          available = kitsPossibleForComponents(
            v.bundleComponents.map((c) => ({
              variantId: c.componentVariantId,
              qty: c.qty,
            })),
            kitFree,
          ).kitsPossible
        } else {
          const onHand = v.levels.reduce((n, l) => n + Number(l.onHand), 0)
          const reserved = v.levels.reduce((n, l) => n + Number(l.reserved), 0)
          available = onHand - reserved
        }
        return {
          variantId: v.id,
          productId: v.product.id,
          name: v.product.title,
          variantTitle: v.title || null,
          sku: v.sku,
          barcode: v.barcode,
          price: Number(v.price ?? 0),
          imageUrl: v.imageUrl || v.product.imageUrl || null,
          available,
          sellWithoutStock: v.product.sellWithoutStock,
          requiresShipping: v.requiresShipping !== false,
          stockBadge: available <= 0 ? 'out' : available <= 3 ? 'low' : 'ok',
          categoryId: v.product.categoryId,
          isBundle: isKit || undefined,
        }
      }),
    }
  }

  async categories(tenantId: string) {
    const rows = await this.prisma.productCategory.findMany({
      where: { tenantId, archivedAt: null },
      orderBy: [{ name: 'asc' }],
      select: { id: true, name: true },
    })
    return { items: rows }
  }

  async searchCustomers(tenantId: string, q: string) {
    const phone = q.replace(/\D/g, '')
    if (phone.length < 4) return { items: [] as Array<{ name: string; phone: string }> }
    const rows = await this.prisma.order.findMany({
      where: {
        tenantId,
        customerPhone: { contains: phone },
      },
      distinct: ['customerPhone'],
      take: 12,
      orderBy: { createdAt: 'desc' },
      select: { customerName: true, customerPhone: true },
    })
    return {
      items: rows.map((r) => ({ name: r.customerName, phone: r.customerPhone })),
    }
  }

  async finalizeSale(tenantId: string, actor: Actor, input: FinalizePosSaleInput) {
    const register = await this.getRegister(tenantId, input.deviceKey)
    const { posChannel } = await this.ensurePosChannel(tenantId)

    if (!Array.isArray(input.lines) || input.lines.length === 0) {
      throw new BadRequestException(apiMessage('pos.emptyCart'))
    }
    if (input.paymentMethod !== 'CASH' && input.paymentMethod !== 'OTHER') {
      throw new BadRequestException(apiMessage('pos.invalidPaymentMethod'))
    }
    if (input.paymentMethod === 'OTHER' && !input.otherNote?.trim()) {
      throw new BadRequestException(apiMessage('pos.specifyOtherPayment'))
    }

    const canDiscount = this.isAdmin(actor.role) || Boolean(input.canDiscount)
    const canEditPrice = this.isAdmin(actor.role) || Boolean(input.canEditPrice)

    const lines: StoredOrderLine[] = []
    let subtotal = 0

    for (const raw of input.lines) {
      const quantity = Math.max(1, Math.trunc(Number(raw.quantity) || 1))
      let unitPrice = Number(raw.unitPrice)
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new BadRequestException(apiMessage('pos.invalidUnitPrice'))
      }

      if (raw.custom || !raw.variantId) {
        const title = String(raw.title || 'Article personnalisé').trim()
        if (!title) throw new BadRequestException(apiMessage('pos.itemNameRequired'))
        lines.push({
          title,
          quantity,
          unitPrice,
          mappingStatus: 'CUSTOM',
          lineType: 'CUSTOM',
          requiresShipping: false,
        })
        subtotal += quantity * unitPrice
        continue
      }

      const variant = await this.prisma.variant.findFirst({
        where: { id: raw.variantId, tenantId },
        select: {
          id: true,
          sku: true,
          title: true,
          price: true,
          imageUrl: true,
          requiresShipping: true,
          product: {
            select: {
              title: true,
              imageUrl: true,
              sellWithoutStock: true,
            },
          },
          levels: {
            where: { warehouseId: register.warehouseId, ...NOT_HELD_LEVEL },
            select: { onHand: true, reserved: true },
          },
        },
      })
      if (!variant) throw new BadRequestException(apiMessage('pos.variantNotFound', { id: raw.variantId }))

      const catalogPrice = Number(variant.price ?? 0)
      if (!canEditPrice && roundMoney(unitPrice) !== roundMoney(catalogPrice)) {
        throw new ForbiddenException(apiMessage('pos.priceEditForbidden'))
      }

      const available =
        variant.levels.reduce((n, l) => n + Number(l.onHand), 0) -
        variant.levels.reduce((n, l) => n + Number(l.reserved), 0)
      const allowOos = register.allowSellWithoutStock || variant.product.sellWithoutStock
      if (available < quantity && !allowOos) {
        throw new BadRequestException(
          `Stock insuffisant : ${variant.product.title}${variant.title ? ` — ${variant.title}` : ''}`,
        )
      }

      const catalogTitle =
        variant.product.title + (variant.title ? ` — ${variant.title}` : '')
      lines.push({
        title: catalogTitle,
        variantTitle: variant.title || undefined,
        quantity,
        unitPrice,
        sku: variant.sku ?? undefined,
        variantId: variant.id,
        mappingStatus: 'MAPPED',
        lineType: 'PRODUCT',
        requiresShipping: variant.requiresShipping,
        imageUrl: variant.imageUrl || variant.product.imageUrl || undefined,
      })
      subtotal += quantity * unitPrice
    }

    if (input.discountKind && !canDiscount) {
      throw new ForbiddenException(apiMessage('pos.discountForbidden'))
    }
    const { discountAmount, total } = computePosDiscount(
      subtotal,
      input.discountKind,
      input.discountValue,
    )

    const cashReceived =
      input.paymentMethod === 'CASH' ? Number(input.cashReceived ?? total) : null
    if (input.paymentMethod === 'CASH') {
      if (cashReceived == null || !Number.isFinite(cashReceived) || cashReceived < total) {
        throw new BadRequestException(apiMessage('pos.amountReceivedShort'))
      }
    }
    const changeDue = computeChangeDue(total, cashReceived)

    const customerName =
      input.customerName?.trim() || register.defaultCustomerName || 'Client de passage'
    const customerPhone = normalizePosPhone(input.customerPhone) || '00000000'

    const saleNumber = await this.nextSaleNumber(tenantId)

    const orderId = await this.prisma.$transaction(async (tx) => {
      const pendingStage = await tx.orderStage.findFirst({
        where: { tenantId, globalStatus: OrderStatus.PENDING, enabled: true },
        orderBy: [{ isDefault: 'desc' }, { position: 'asc' }],
        select: { id: true },
      })

      const created = await tx.order.create({
        data: {
          tenantId,
          connectionId: null,
          salesChannelId: posChannel.id,
          boutiqueId: register.boutiqueId,
          warehouseId: register.warehouseId,
          source: 'pos',
          externalId: saleNumber,
          externalNumber: saleNumber,
          status: OrderStatus.PENDING,
          stageId: pendingStage?.id ?? null,
          currency: 'TND',
          total: new Prisma.Decimal(total),
          shippingFee: new Prisma.Decimal(0),
          isCod: true,
          paymentMethod: input.paymentMethod,
          customerName,
          customerPhone,
          phoneNormalized: phoneNormalizedOf(customerPhone),
          shippingCity: 'Comptoir',
          shippingAddress: 'Point de vente',
          lines: lines as unknown as Prisma.InputJsonValue,
          assignedUserId: actor.userId,
          raw: {
            pos: {
              deviceKey: register.deviceKey,
              registerId: register.id,
              discountKind: input.discountKind ?? null,
              discountValue: input.discountValue ?? null,
              discountAmount,
              subtotal: roundMoney(subtotal),
              paymentMethod: input.paymentMethod,
              otherNote: input.otherNote?.trim() || null,
              cashReceived,
              changeDue,
              saleNumber,
            },
          } as Prisma.InputJsonValue,
        },
        select: { id: true },
      })

      await tx.orderStatusHistory.create({
        data: {
          orderId: created.id,
          fromStatus: null,
          toStatus: OrderStatus.PENDING,
          actorUserId: actor.userId,
          ...storedReason('posSale'),
          reasonParams: { changeSource: 'pos' },
        },
      })

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: actor.userId,
          action: 'POS_SALE_CREATED',
          description: `Vente ${saleNumber}`,
          entityType: 'Order',
          entityId: created.id,
          metadata: {
            saleNumber,
            total,
            paymentMethod: input.paymentMethod,
            deviceKey: register.deviceKey,
          },
        },
      })

      return created.id
    })

    const baseCtx = {
      tenantId,
      actorUserId: actor.userId,
      actorRole: (actor.role as 'OWNER' | 'TENANT_ADMIN' | 'AGENT' | 'COURIER' | 'PREPARATEUR' | null) ?? null,
      source: 'pos' as const,
      silent: true,
    }

    // PENDING → CONFIRMED (réserve) → STORE_PICKUP → DELIVERED (SHIP) → PAID
    await this.transitions.transition(orderId, OrderStatus.CONFIRMED, baseCtx)
    await this.transitions.transition(orderId, OrderStatus.STORE_PICKUP, baseCtx)
    await this.transitions.transition(orderId, OrderStatus.DELIVERED, {
      ...baseCtx,
      targetStageId: register.completionStageId,
    })
    await this.transitions.transition(orderId, OrderStatus.PAID, {
      ...baseCtx,
      silent: false,
      codCollection: { amount: total, reference: saleNumber },
    })

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        actorUserId: actor.userId,
        action: 'POS_SALE_PAID',
        description: `Encaissement reçu ${saleNumber}`,
        entityType: 'Order',
        entityId: orderId,
        metadata: {
          saleNumber,
          total,
          paymentMethod: input.paymentMethod,
          source: 'pos',
        },
      },
    })

    const order = await this.prisma.order.findFirstOrThrow({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        externalNumber: true,
        status: true,
        total: true,
        paymentMethod: true,
        customerName: true,
        customerPhone: true,
        lines: true,
        raw: true,
        createdAt: true,
        assignedUserId: true,
      },
    })

    return this.toSaleRow(order)
  }

  async listSales(
    tenantId: string,
    opts: {
      deviceKey?: string
      sellerId?: string
      today?: boolean
      from?: string
      to?: string
      limit?: number
      cursor?: string
    },
  ) {
    const limit = Math.min(100, Math.max(1, opts.limit ?? 50))
    const where: Prisma.OrderWhereInput = {
      tenantId,
      source: 'pos',
    }
    if (opts.sellerId) where.assignedUserId = opts.sellerId
    if (opts.today) {
      const start = startOfLocalDay()
      where.createdAt = { gte: start }
    } else if (opts.from || opts.to) {
      where.createdAt = {}
      if (opts.from) where.createdAt.gte = new Date(opts.from)
      if (opts.to) where.createdAt.lte = new Date(opts.to)
    }
    if (opts.deviceKey) {
      where.raw = {
        path: ['pos', 'deviceKey'],
        equals: cleanDeviceKey(opts.deviceKey),
      }
    }

    const rows = await this.prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        externalNumber: true,
        status: true,
        total: true,
        paymentMethod: true,
        customerName: true,
        customerPhone: true,
        lines: true,
        raw: true,
        createdAt: true,
        assignedUserId: true,
        boutiqueId: true,
        warehouseId: true,
      },
    })

    const sellerIds = [
      ...new Set(rows.map((r) => r.assignedUserId).filter((id): id is string => Boolean(id))),
    ]
    const sellers =
      sellerIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: sellerIds } },
            select: { id: true, fullName: true, email: true },
          })
        : []
    const sellerMap = new Map(sellers.map((s) => [s.id, s.fullName || s.email || null]))

    const hasMore = rows.length > limit
    const slice = hasMore ? rows.slice(0, limit) : rows
    const items = slice.map((r) => ({
      ...this.toSaleRow(r),
      sellerName: r.assignedUserId ? sellerMap.get(r.assignedUserId) ?? null : null,
    }))
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    }
  }

  async getSale(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, source: 'pos' },
      select: {
        id: true,
        externalNumber: true,
        status: true,
        total: true,
        paymentMethod: true,
        customerName: true,
        customerPhone: true,
        lines: true,
        raw: true,
        createdAt: true,
        assignedUserId: true,
        boutiqueId: true,
        warehouseId: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('pos.saleNotFound'))
    const [seller, boutique, warehouse] = await Promise.all([
      order.assignedUserId
        ? this.prisma.user.findUnique({
            where: { id: order.assignedUserId },
            select: { fullName: true, email: true },
          })
        : null,
      order.boutiqueId
        ? this.prisma.boutique.findUnique({
            where: { id: order.boutiqueId },
            select: { name: true },
          })
        : null,
      order.warehouseId
        ? this.prisma.warehouse.findUnique({
            where: { id: order.warehouseId },
            select: { name: true },
          })
        : null,
    ])
    return {
      ...this.toSaleRow(order),
      sellerName: seller?.fullName || seller?.email || null,
      boutiqueName: boutique?.name ?? null,
      warehouseName: warehouse?.name ?? null,
    }
  }

  async cancelSale(tenantId: string, orderId: string, actor: Actor, canCancel: boolean) {
    if (!this.isAdmin(actor.role) && !canCancel) {
      throw new ForbiddenException(apiMessage('pos.cancelManagerOnly'))
    }
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, source: 'pos' },
      select: {
        id: true,
        status: true,
        lines: true,
        warehouseId: true,
        externalNumber: true,
        cancelled: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('pos.saleNotFound'))
    if (order.cancelled || order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException(apiMessage('pos.saleAlreadyCancelled'))
    }

    await this.transitions.transition(orderId, OrderStatus.CANCELLED, {
      tenantId,
      actorUserId: actor.userId,
      actorRole: (actor.role as 'OWNER' | 'TENANT_ADMIN' | 'AGENT' | 'COURIER' | 'PREPARATEUR' | null) ?? null,
      source: 'undo',
      reason: storedReason('posCancel').reason,
    })

    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    for (const line of lines) {
      if (!line.variantId || line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') continue
      await this.stock.returnLine({
        tenantId,
        orderId,
        variantId: line.variantId,
        qty: line.quantity,
        mode: 'RETURN_IN',
        actorUserId: actor.userId,
        warehouseId: order.warehouseId,
      })
    }

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        actorUserId: actor.userId,
        action: 'POS_SALE_CANCELLED',
        description: `Annulation vente ${order.externalNumber ?? orderId}`,
        entityType: 'Order',
        entityId: orderId,
      },
    })

    return this.getSale(tenantId, orderId)
  }

  async closeSummary(
    tenantId: string,
    opts: { deviceKey: string; sessionDate?: string },
  ) {
    const deviceKey = cleanDeviceKey(opts.deviceKey)
    const day = opts.sessionDate ? new Date(opts.sessionDate) : startOfLocalDay()
    const start = new Date(day)
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)

    const sales = await this.prisma.order.findMany({
      where: {
        tenantId,
        source: 'pos',
        createdAt: { gte: start, lt: end },
        status: { not: OrderStatus.CANCELLED },
        cancelled: false,
        raw: { path: ['pos', 'deviceKey'], equals: deviceKey },
      },
      select: { total: true, paymentMethod: true, raw: true },
    })

    let cashExpected = 0
    let otherExpected = 0
    for (const s of sales) {
      const total = Number(s.total)
      if (s.paymentMethod === 'CASH') cashExpected += total
      else otherExpected += total
    }

    const existing = await this.prisma.posCashClose.findUnique({
      where: {
        tenantId_deviceKey_sessionDate: {
          tenantId,
          deviceKey,
          sessionDate: start,
        },
      },
    })

    return {
      sessionDate: start.toISOString().slice(0, 10),
      deviceKey,
      salesCount: sales.length,
      cashExpected: roundMoney(cashExpected),
      otherExpected: roundMoney(otherExpected),
      close: existing
        ? {
            id: existing.id,
            cashCounted: Number(existing.cashCounted),
            difference: Number(existing.difference),
            notes: existing.notes,
            closedAt: existing.createdAt.toISOString(),
          }
        : null,
    }
  }

  async submitClose(
    tenantId: string,
    actor: Actor,
    body: {
      deviceKey: string
      sessionDate?: string
      cashCounted: number
      notes?: string | null
    },
  ) {
    const summary = await this.closeSummary(tenantId, {
      deviceKey: body.deviceKey,
      sessionDate: body.sessionDate,
    })
    const cashCounted = Number(body.cashCounted)
    if (!Number.isFinite(cashCounted) || cashCounted < 0) {
      throw new BadRequestException(apiMessage('pos.invalidCountedAmount'))
    }
    const difference = roundMoney(cashCounted - summary.cashExpected)
    const sessionDate = new Date(summary.sessionDate)

    const row = await this.prisma.posCashClose.upsert({
      where: {
        tenantId_deviceKey_sessionDate: {
          tenantId,
          deviceKey: summary.deviceKey,
          sessionDate,
        },
      },
      create: {
        tenantId,
        deviceKey: summary.deviceKey,
        sessionDate,
        salesCount: summary.salesCount,
        cashExpected: new Prisma.Decimal(summary.cashExpected),
        cashCounted: new Prisma.Decimal(cashCounted),
        difference: new Prisma.Decimal(difference),
        otherExpected: new Prisma.Decimal(summary.otherExpected),
        notes: body.notes?.trim() || null,
        closedByUserId: actor.userId,
      },
      update: {
        salesCount: summary.salesCount,
        cashExpected: new Prisma.Decimal(summary.cashExpected),
        cashCounted: new Prisma.Decimal(cashCounted),
        difference: new Prisma.Decimal(difference),
        otherExpected: new Prisma.Decimal(summary.otherExpected),
        notes: body.notes?.trim() || null,
        closedByUserId: actor.userId,
      },
    })

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        actorUserId: actor.userId,
        action: 'POS_CASH_CLOSE',
        description: `Clôture caisse ${summary.sessionDate}`,
        entityType: 'PosCashClose',
        entityId: row.id,
        metadata: {
          cashExpected: summary.cashExpected,
          cashCounted,
          difference,
        },
      },
    })

    return this.closeSummary(tenantId, {
      deviceKey: body.deviceKey,
      sessionDate: summary.sessionDate,
    })
  }

  private async nextSaleNumber(tenantId: string): Promise<string> {
    const day = new Date()
    const y = day.getFullYear()
    const m = String(day.getMonth() + 1).padStart(2, '0')
    const d = String(day.getDate()).padStart(2, '0')
    const prefix = `POS-${y}${m}${d}-`
    const count = await this.prisma.order.count({
      where: {
        tenantId,
        source: 'pos',
        externalNumber: { startsWith: prefix },
      },
    })
    return `${prefix}${String(count + 1).padStart(4, '0')}`
  }

  private toSaleRow(order: {
    id: string
    externalNumber: string | null
    status: OrderStatus
    total: Prisma.Decimal | number
    paymentMethod: string | null
    customerName: string
    customerPhone: string
    lines: unknown
    raw: unknown
    createdAt: Date
    assignedUserId: string | null
  }) {
    const raw = (order.raw && typeof order.raw === 'object' ? order.raw : {}) as {
      pos?: Record<string, unknown>
    }
    const pos = raw.pos ?? {}
    return {
      id: order.id,
      number: order.externalNumber,
      status: order.status,
      total: Number(order.total),
      paymentMethod: order.paymentMethod,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      lines: order.lines,
      createdAt: order.createdAt.toISOString(),
      sellerId: order.assignedUserId,
      discountAmount: Number(pos.discountAmount ?? 0),
      subtotal: Number(pos.subtotal ?? order.total),
      cashReceived: pos.cashReceived != null ? Number(pos.cashReceived) : null,
      changeDue: pos.changeDue != null ? Number(pos.changeDue) : null,
      otherNote: (pos.otherNote as string | null) ?? null,
      deviceKey: (pos.deviceKey as string | null) ?? null,
    }
  }
}

function cleanDeviceKey(raw: string): string {
  const key = String(raw || '').trim().slice(0, 64)
  if (!key) throw new BadRequestException(apiMessage('common.required', { field: 'deviceKey' }))
  return key
}

function normalizePosPhone(raw?: string | null): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 8) return null
  return digits.slice(-8)
}

function startOfLocalDay(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}
