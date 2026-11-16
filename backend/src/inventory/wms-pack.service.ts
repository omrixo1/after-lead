import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common'
import { AuditSource, OrderStatus, PackVerificationStatus, Prisma } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { displayProductTitle } from '../confirmation/confirmation.types'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { buildPackQueue } from './wms-pack-queue'
import { WmsPrepackService } from './wms-prepack.service'
import { WmsService } from './wms.service'

export const PACK_MISSING_REASONS = ['RUPTURE', 'DAMAGED', 'NOT_FOUND'] as const
export type PackMissingReason = (typeof PACK_MISSING_REASONS)[number]

/**
 * Colisage (pack verification) : scanner chaque article avant
 * PACKING → READY_TO_SHIP quand `wmsPackVerify` est actif.
 */
@Injectable()
export class WmsPackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly wms: WmsService,
    @Optional() private readonly activity?: ActivityLogService,
    @Optional()
    @Inject(forwardRef(() => OrderTransitionService))
    private readonly transitions?: OrderTransitionService,
    @Optional() private readonly prepack?: WmsPrepackService,
  ) {}

  /** PARCEL_ONLY never links packing to an order — refuse pack-station APIs. */
  private async assertOrderPackAllowed(tenantId: string) {
    const s = await this.inventorySettings.getSettings(tenantId)
    if (s.reservationMode === 'PARCEL_ONLY') {
      throw new BadRequestException(apiMessage('wms.packDisabledInParcelMode'))
    }
  }

  /** Orders « En préparation » waiting at the pack station, with pick progress and picker. */
  async listQueue(tenantId: string, opts?: { warehouseId?: string | { in: string[] } }) {
    await this.assertOrderPackAllowed(tenantId)
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        status: OrderStatus.PACKING,
        cancelled: false,
        ...(opts?.warehouseId ? { warehouseId: opts.warehouseId } : {}),
      },
      orderBy: { updatedAt: 'asc' },
      take: 300,
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        updatedAt: true,
        lines: true,
        warehouse: { select: { id: true, name: true } },
        carrierAccount: { select: { id: true, name: true } },
      },
    })
    if (orders.length === 0) return { items: [] }
    const orderIds = orders.map((o) => o.id)
    const [tasks, sessions, parcels] = await Promise.all([
      this.prisma.pickTask.findMany({
        where: { tenantId, orderId: { in: orderIds } },
        orderBy: { createdAt: 'desc' },
        select: { orderId: true, status: true, assignedUserId: true },
      }),
      this.prisma.packVerification.findMany({
        where: { tenantId, orderId: { in: orderIds } },
        select: { orderId: true, status: true },
      }),
      this.prepack
        ? this.prepack.availabilityForOrders(
            tenantId,
            orders.map((o) => ({ id: o.id, lines: o.lines, warehouseId: o.warehouse?.id ?? null })),
          )
        : Promise.resolve(new Map()),
    ])
    const userIds = [...new Set(tasks.map((t) => t.assignedUserId).filter((id): id is string => !!id))]
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, email: true },
        })
      : []
    const names = new Map(users.map((u) => [u.id, u.fullName?.trim() || u.email || u.id.slice(0, 8)]))
    return { items: buildPackQueue(orders, tasks, sessions, names, parcels) }
  }

  async assertPackAllowed(tenantId: string, orderId: string) {
    const s = await this.inventorySettings.getSettings(tenantId)
    if (!s.wmsEnabled || !s.wmsPackVerify) return
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
    })
    if (!v || v.status !== PackVerificationStatus.PASSED) {
      throw new BadRequestException(
        apiMessage('wms.packCheckRequired'),
      )
    }
  }

  /**
   * Idempotent: returns the open session; a concurrent second call (double effect, two
   * stations) gets the session the first one created instead of a unique violation.
   */
  async startOrGet(tenantId: string, orderId: string, actorUserId?: string) {
    await this.assertOrderPackAllowed(tenantId)
    const findSession = () =>
      this.prisma.packVerification.findUnique({
        where: { tenantId_orderId: { tenantId, orderId } },
        include: { lines: true },
      })
    const [s, order, existing] = await Promise.all([
      this.inventorySettings.getSettings(tenantId),
      this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        select: { id: true, status: true, lines: true },
      }),
      findSession(),
    ])
    if (!s.wmsEnabled) {
      throw new BadRequestException(apiMessage('wms.enableForPackCheck'))
    }
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (
      order.status !== OrderStatus.PACKING &&
      order.status !== OrderStatus.READY_TO_SHIP &&
      order.status !== OrderStatus.CONFIRMED
    ) {
      throw new BadRequestException(apiMessage('wms.statusNotPackable', { orderStatus: order.status }))
    }

    if (existing && existing.status !== PackVerificationStatus.CANCELLED) {
      return this.enrich(existing)
    }

    const lines = (Array.isArray(order.lines) ? order.lines : []) as Array<{
      variantId?: string | null
      quantity?: number
    }>
    const demand = new Map<string, number>()
    for (const l of lines) {
      if (!l.variantId || !l.quantity) continue
      demand.set(l.variantId, (demand.get(l.variantId) ?? 0) + l.quantity)
    }
    if (!demand.size) throw new BadRequestException(apiMessage('wms.noPhysicalLine'))

    const lineData = [...demand.entries()].map(([variantId, qtyExpected]) => ({ variantId, qtyExpected }))
    try {
      const row = existing
        ? await this.prisma.packVerification.update({
            where: { id: existing.id },
            data: {
              status: PackVerificationStatus.OPEN,
              completedAt: null,
              actorUserId: actorUserId ?? null,
              lines: { deleteMany: {}, create: lineData },
            },
            include: { lines: true },
          })
        : await this.prisma.packVerification.create({
            data: {
              tenantId,
              orderId,
              status: PackVerificationStatus.OPEN,
              actorUserId: actorUserId ?? null,
              lines: { create: lineData },
            },
            include: { lines: true },
          })
      return this.enrich(row)
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err
      const winner = await findSession()
      if (!winner) throw err
      return this.enrich(winner)
    }
  }

  async get(tenantId: string, orderId: string) {
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
      include: { lines: true },
    })
    if (!v) throw new NotFoundException(apiMessage('wms.packCheckNotFound'))
    return this.enrich(v)
  }

  /**
   * Scan article : retour structuré (wrong item → code WRONG_ITEM pour UI rouge + son).
   */
  async scan(
    tenantId: string,
    orderId: string,
    raw: string,
    actorUserId?: string,
  ) {
    const v = await this.startOrGet(tenantId, orderId, actorUserId)
    if (v.status === PackVerificationStatus.PASSED) {
      return { ok: false as const, code: 'ALREADY_PASSED' as const, ...apiMessage('pack.alreadyPassed'), pack: v }
    }
    if (v.status === PackVerificationStatus.FAILED) {
      return {
        ok: false as const,
        code: 'FAILED' as const,
        ...apiMessage('pack.failed'),
        pack: v,
      }
    }
    const parcel = this.prepack ? await this.prepack.useForOrder(tenantId, orderId, raw, actorUserId) : null
    if (parcel) {
      if (!parcel.ok) return { ok: false as const, code: parcel.code, ...parcel.message, pack: v }
      // Multi-parcel bag: keep scanning until every reserved allocation is USED
      if (parcel.remainingReserved > 0) {
        return {
          ok: true as const,
          code: 'PREPACK_PARTIAL' as const,
          ...apiMessage('pack.prepackPartial', {
            code: parcel.code,
            used: String(parcel.usedCount),
            total: String(parcel.totalAllocations),
          }),
          pack: v,
          remainingReserved: parcel.remainingReserved,
        }
      }
      const pack = await this.passWithParcel(tenantId, orderId, v.id, parcel.code, actorUserId)
      return { ok: true as const, code: 'PREPACK' as const, ...apiMessage('pack.prepackUsed', { code: parcel.code }), pack }
    }
    const variant = await this.wms.resolveBarcode(tenantId, raw)
    if (!variant) {
      return {
        ok: false as const,
        code: 'UNKNOWN_BARCODE' as const,
        ...apiMessage('pack.unknownBarcode'),
        pack: v,
      }
    }
    const line = v.lines.find((l) => l.variantId === variant.id)
    if (!line) {
      const product = variant.productId
        ? await this.prisma.product.findUnique({ where: { id: variant.productId }, select: { title: true } })
        : null
      const item = displayProductTitle(product?.title, variant.title) || variant.sku || variant.barcode || variant.id
      return {
        ok: false as const,
        code: 'WRONG_ITEM' as const,
        ...apiMessage('pack.wrongItem', { item }),
        variant: { id: variant.id, title: variant.title, sku: variant.sku, barcode: variant.barcode },
        pack: v,
      }
    }
    if (line.qtyScanned >= line.qtyExpected) {
      return {
        ok: false as const,
        code: 'ALREADY_COMPLETE' as const,
        ...apiMessage('pack.alreadyComplete'),
        pack: v,
      }
    }
    await this.prisma.packVerificationLine.update({
      where: { id: line.id },
      data: { qtyScanned: line.qtyScanned + 1, missingReason: null },
    })
    if (actorUserId) {
      await this.prisma.packVerification.update({
        where: { id: v.id },
        data: { actorUserId },
      })
    }
    const pack = await this.get(tenantId, orderId)
    return { ok: true as const, code: 'OK' as const, ...apiMessage('pack.ok'), pack }
  }

  /**
   * +1 without a scan (variant with no SKU / barcode, unreadable label). Caller holds
   * wms.pack.manual_confirm; each confirmation is written to the order's history.
   */
  async manualConfirm(tenantId: string, orderId: string, lineId: string, actorUserId?: string) {
    const [v, order] = await Promise.all([
      this.prisma.packVerification.findUnique({
        where: { tenantId_orderId: { tenantId, orderId } },
        include: { lines: true },
      }),
      this.prisma.order.findFirst({ where: { id: orderId, tenantId }, select: { externalNumber: true } }),
    ])
    if (!v) throw new NotFoundException(apiMessage('wms.packCheckNotFound'))
    if (v.status === PackVerificationStatus.PASSED) {
      throw new BadRequestException(apiMessage('pack.alreadyPassed'))
    }
    const line = v.lines.find((l) => l.id === lineId)
    if (!line) throw new NotFoundException(apiMessage('wms.lineNotFound'))
    if (line.qtyScanned >= line.qtyExpected) {
      throw new BadRequestException(apiMessage('wms.lineAlreadyComplete'))
    }
    const [, variant] = await Promise.all([
      this.prisma.packVerificationLine.update({
        where: { id: line.id },
        data: { qtyScanned: { increment: 1 }, missingReason: null },
      }),
      this.prisma.variant.findUnique({
        where: { id: line.variantId },
        select: { title: true, sku: true, product: { select: { title: true } } },
      }),
    ])
    const item = displayProductTitle(variant?.product?.title, variant?.title) || variant?.sku || line.variantId
    await this.activity?.append(this.prisma, {
      tenantId,
      actorUserId: actorUserId ?? undefined,
      action: 'wms.pack.manual_confirm',
      entityType: 'Order',
      entityId: orderId,
      entityRef: order?.externalNumber ?? null,
      summaryParams: { item, qty: 1 },
      description: `Colisage : ${item} confirmé sans scan`,
      source: AuditSource.WEB,
      metadata: { module: 'wms', lineId: line.id, variantId: line.variantId, packId: v.id },
    })
    return this.get(tenantId, orderId)
  }

  /** Déclare un manquant avec motif structuré (bloque la clôture sinon). */
  async markMissing(
    tenantId: string,
    orderId: string,
    args: { lineId: string; reason: PackMissingReason },
  ) {
    await this.assertOrderPackAllowed(tenantId)
    if (!PACK_MISSING_REASONS.includes(args.reason)) {
      throw new BadRequestException(apiMessage('wms.invalidMissingReason'))
    }
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
      include: { lines: true },
    })
    if (!v) throw new NotFoundException(apiMessage('wms.packCheckNotFound'))
    const line = v.lines.find((l) => l.id === args.lineId)
    if (!line) throw new NotFoundException(apiMessage('wms.lineNotFound'))
    if (line.qtyScanned >= line.qtyExpected) {
      throw new BadRequestException(apiMessage('wms.lineAlreadyComplete'))
    }
    await this.prisma.packVerificationLine.update({
      where: { id: line.id },
      data: { missingReason: args.reason },
    })
    return this.get(tenantId, orderId)
  }

  /**
   * Clôture : PASSED si chaque ligne est complète OU a un missingReason.
   * Sans motif sur un manquant → bloqué (BAD_REQUEST).
   */
  async complete(tenantId: string, orderId: string, actorUserId?: string) {
    await this.assertOrderPackAllowed(tenantId)
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
      include: { lines: true },
    })
    if (!v) throw new NotFoundException(apiMessage('wms.packCheckNotFound'))
    if (v.status === PackVerificationStatus.PASSED) {
      await this.markReadyToShip(tenantId, orderId, actorUserId ?? v.actorUserId)
      return this.enrich(v)
    }

    const unresolved = v.lines.filter(
      (l) => l.qtyScanned < l.qtyExpected && !l.missingReason,
    )
    if (unresolved.length) {
      throw new BadRequestException({
        ...apiMessage('wms.missingReasonRequired'),
        code: 'MISSING_REASON_REQUIRED',
        lineIds: unresolved.map((l) => l.id),
      })
    }

    const over = v.lines.some((l) => l.qtyScanned > l.qtyExpected)
    const status = over ? PackVerificationStatus.FAILED : PackVerificationStatus.PASSED

    const updated = await this.prisma.packVerification.update({
      where: { id: v.id },
      data: {
        status,
        completedAt: new Date(),
        actorUserId: actorUserId ?? v.actorUserId,
      },
      include: { lines: true },
    })
    if (this.activity) {
      await this.activity.append(this.prisma, {
        tenantId,
        actorUserId: actorUserId ?? v.actorUserId ?? undefined,
        action: 'wms.pack.complete',
        entityType: 'PackVerification',
        entityId: v.id,
        description: `Pack ${status}`,
        source: AuditSource.WEB,
        metadata: { module: 'wms', orderId },
      })
    }
    if (status === PackVerificationStatus.PASSED) {
      await this.markReadyToShip(tenantId, orderId, actorUserId ?? v.actorUserId)
    }
    return this.enrich(updated)
  }

  /** A ready parcel covers the whole order: every line counts as scanned, packing passes. */
  private async passWithParcel(
    tenantId: string,
    orderId: string,
    verificationId: string,
    code: string,
    actorUserId?: string,
  ) {
    await this.prisma.$executeRaw`
      UPDATE "PackVerificationLine" SET "qtyScanned" = "qtyExpected", "missingReason" = NULL
      WHERE "verificationId" = ${verificationId}
    `
    const updated = await this.prisma.packVerification.update({
      where: { id: verificationId },
      data: {
        status: PackVerificationStatus.PASSED,
        completedAt: new Date(),
        ...(actorUserId ? { actorUserId } : {}),
      },
      include: { lines: true },
    })
    await this.activity?.append(this.prisma, {
      tenantId,
      actorUserId: actorUserId ?? undefined,
      action: 'wms.pack.complete',
      entityType: 'PackVerification',
      entityId: verificationId,
      description: `Pack PASSED (colis prêt ${code})`,
      source: AuditSource.WEB,
      metadata: { module: 'wms', orderId, prepack: code },
    })
    await this.markReadyToShip(tenantId, orderId, actorUserId ?? updated.actorUserId)
    return this.enrich(updated)
  }

  /** Classic pack station only: PACKING → READY_TO_SHIP. PARCEL_ONLY never reaches here. */
  private async markReadyToShip(tenantId: string, orderId: string, actorUserId?: string | null) {
    if (!this.transitions) return
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { status: true },
    })
    if (order?.status !== OrderStatus.PACKING) return
    await this.transitions.transition(orderId, OrderStatus.READY_TO_SHIP, {
      tenantId,
      actorUserId: actorUserId ?? null,
      reason: storedReason('packVerified').reason,
      source: 'scan',
    })
  }

  async reset(tenantId: string, orderId: string) {
    await this.assertOrderPackAllowed(tenantId)
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
      include: { lines: true },
    })
    if (!v) throw new NotFoundException(apiMessage('wms.packCheckNotFound'))
    await this.prisma.packVerificationLine.updateMany({
      where: { verificationId: v.id },
      data: { qtyScanned: 0, missingReason: null },
    })
    const updated = await this.prisma.packVerification.update({
      where: { id: v.id },
      data: {
        status: PackVerificationStatus.OPEN,
        completedAt: null,
      },
      include: { lines: true },
    })
    return this.enrich(updated)
  }

  private async enrich(
    v: {
      id: string
      tenantId: string
      orderId: string
      status: PackVerificationStatus
      actorUserId: string | null
      createdAt: Date
      updatedAt: Date
      completedAt: Date | null
      lines: Array<{
        id: string
        variantId: string
        qtyExpected: number
        qtyScanned: number
        missingReason?: string | null
      }>
    },
  ) {
    const [variants, order] = await Promise.all([
      this.prisma.variant.findMany({
        where: { id: { in: v.lines.map((l) => l.variantId) } },
        select: {
          id: true,
          title: true,
          sku: true,
          barcode: true,
          imageUrl: true,
          product: { select: { title: true, imageUrl: true } },
        },
      }),
      this.prisma.order.findFirst({
        where: { id: v.orderId, tenantId: v.tenantId },
        select: { id: true, externalNumber: true, customerName: true },
      }),
    ])
    const map = new Map(
      variants.map(({ product, ...x }) => [
        x.id,
        {
          ...x,
          productTitle: product?.title ?? null,
          imageUrl: x.imageUrl ?? product?.imageUrl ?? null,
        },
      ]),
    )
    const allDone = v.lines.every(
      (l) => l.qtyScanned >= l.qtyExpected || Boolean(l.missingReason),
    )
    return {
      ...v,
      order,
      allDone,
      lines: v.lines.map((l) => ({
        ...l,
        variant: map.get(l.variantId) ?? null,
      })),
    }
  }
}
