import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import {
  MembershipRole,
  OrderStatus,
  Prisma,
  ShipmentLotStatus,
} from '@prisma/client'

import { NotificationsService } from '../apps/core/notifications.service'
import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { ScanTokenService } from '../scan/scan-token.service'
import { readDocumentLocale } from '../tenant/document-locale'
import { OrderTransitionService } from '../orders/order-transition.service'
import { orderCod, sumCod } from './cod-amount'
import { LabelPdfService } from './label-pdf.service'
import { ShippingSettingsService } from './shipping-settings.service'

const FINAL_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.RETURNED,
  OrderStatus.CANCELLED,
  OrderStatus.LOST,
]

export type LotListFilters = {
  status?: ShipmentLotStatus
  carrierAccountId?: string | null
  warehouseId?: string | null
  q?: string
}

@Injectable()
export class ShipmentLotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: ShippingSettingsService,
    private readonly scanTokens: ScanTokenService,
    private readonly transitions: OrderTransitionService,
    private readonly labels: LabelPdfService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private async audit(
    tenantId: string,
    actorUserId: string | null | undefined,
    action: string,
    entityId: string,
    metadata?: Record<string, unknown>,
  ) {
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        actorUserId: actorUserId ?? null,
        action,
        entityType: 'ShipmentLot',
        entityId,
        description: action,
        metadata: (metadata ?? {}) as Prisma.InputJsonValue,
      },
    })
  }

  private dayKey(d = new Date()): string {
    const y = String(d.getFullYear()).slice(-2)
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}${m}${day}`
  }

  async nextRef(tenantId: string, now = new Date()): Promise<string> {
    const prefix = `LOT-${this.dayKey(now)}-`
    const last = await this.prisma.shipmentLot.findFirst({
      where: { tenantId, ref: { startsWith: prefix } },
      orderBy: { ref: 'desc' },
      select: { ref: true },
    })
    let n = 1
    if (last?.ref) {
      const tail = last.ref.slice(prefix.length)
      const parsed = Number.parseInt(tail, 10)
      if (Number.isFinite(parsed)) n = parsed + 1
    }
    return `${prefix}${String(n).padStart(2, '0')}`
  }

  private async settingsOrDefaults(tenantId: string) {
    const s = await this.settings.getSettings(tenantId)
    const limited = s.lotsCapacityLimited !== false
    return {
      enabled: s.lotsEnabled,
      capacityLimited: limited,
      /** null = illimité (réglage OFF). */
      capacity: limited
        ? Math.max(1, Math.min(500, s.lotsDefaultCapacity || 30))
        : null,
      groupByGov: s.lotsGroupByGovernorate,
      autoPrint: s.lotsAutoPrintOnClose,
      verifyRequiredOnPickup: s.lotsVerifyRequiredOnPickup,
      allowManualAttachForAgents: s.lotsAllowManualAttachForAgents === true,
    }
  }

  /** OWNER / TENANT_ADMIN toujours ; AGENT seulement si réglage ON. */
  private assertCanManualAttach(
    role: MembershipRole | null | undefined,
    allowAgents: boolean,
  ) {
    if (role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN) return
    if (role === MembershipRole.AGENT && allowAgents) return
    throw new ForbiddenException(
      apiMessage('shipping.lotNoScanAdminOnly'),
    )
  }

  /** Capacité nulle / ≤0 = illimité. */
  private isAtCapacity(orderCount: number, capacity: number | null | undefined) {
    if (capacity == null || capacity <= 0) return false
    return orderCount >= capacity
  }

  private normalizeCapacityInput(
    input: number | null | undefined,
    fallback: number | null,
  ): number | null {
    if (input === null) return null
    if (input === undefined) return fallback
    if (!Number.isFinite(input) || input < 1) {
      throw new BadRequestException(apiMessage('shipping.lotCapacityInvalid'))
    }
    return Math.max(1, Math.min(500, Math.floor(input)))
  }

  private throwCapacityReached(
    lot: { id: string; ref: string; capacity: number | null },
    orderCount: number,
  ): never {
    throw new BadRequestException({
      code: 'LOT_CAPACITY',
      ...apiMessage('shipping.lotCapacityReached', {
        orderCount,
        capacity: lot.capacity ?? 0,
      }),
      lotId: lot.id,
      lotRef: lot.ref,
    })
  }

  async assertLotsEnabled(tenantId: string) {
    const s = await this.settingsOrDefaults(tenantId)
    if (!s.enabled) {
      throw new BadRequestException(apiMessage('shipping.lotsDisabled'))
    }
    return s
  }

  private lotInclude = {
    carrierAccount: { select: { id: true, name: true, carrierKey: true } },
    warehouse: { select: { id: true, name: true } },
    _count: { select: { orders: true } },
  } as const

  private toView(
    lot: {
      id: string
      ref: string
      status: ShipmentLotStatus
      carrierAccountId: string | null
      warehouseId: string | null
      capacity: number | null
      boxCount: number
      governorate: string | null
      createdById: string | null
      closedAt: Date | null
      handedOverAt: Date | null
      cancelledAt: Date | null
      doneAt: Date | null
      contentsVerifiedAt?: Date | null
      labelNeedsReprintAt?: Date | null
      manifestId: string | null
      note: string | null
      createdAt: Date
      updatedAt: Date
      carrierAccount?: { id: string; name: string; carrierKey: string } | null
      warehouse?: { id: string; name: string } | null
      _count?: { orders: number }
      orders?: Array<{
        id: string
        externalNumber: string | null
        customerName: string
        shippingGov: string | null
        total: Prisma.Decimal | number
        shippingFee?: Prisma.Decimal | number
        currency: string
        status: OrderStatus
        lotBoxIndex: number | null
        lotRemovalRequiredAt?: Date | null
        lotRemovalReason?: string | null
      }>
    },
    extras?: {
      totalCod?: number
      createdByName?: string | null
      flaggedCount?: number
      timeline?: Array<{
        action: string
        at: string
        actorUserId: string | null
        metadata?: Record<string, unknown> | null
      }>
    },
  ) {
    const orderCount = lot._count?.orders ?? lot.orders?.length ?? 0
    const totalCod =
      extras?.totalCod ??
      (lot.orders
        ? sumCod(lot.orders)
        : undefined)
    const flaggedCount =
      extras?.flaggedCount ??
      lot.orders?.filter((o) => o.lotRemovalRequiredAt).length ??
      0
    return {
      id: lot.id,
      ref: lot.ref,
      status: lot.status,
      carrierAccountId: lot.carrierAccountId,
      carrierName: lot.carrierAccount?.name ?? (lot.carrierAccountId ? null : 'Sans transporteur'),
      carrierKey: lot.carrierAccount?.carrierKey ?? null,
      warehouseId: lot.warehouseId,
      warehouseName: lot.warehouse?.name ?? null,
      capacity: lot.capacity,
      boxCount: lot.boxCount,
      governorate: lot.governorate,
      orderCount,
      totalCod: totalCod ?? null,
      createdById: lot.createdById,
      createdByName: extras?.createdByName ?? null,
      closedAt: lot.closedAt?.toISOString() ?? null,
      handedOverAt: lot.handedOverAt?.toISOString() ?? null,
      cancelledAt: lot.cancelledAt?.toISOString() ?? null,
      doneAt: lot.doneAt?.toISOString() ?? null,
      contentsVerifiedAt: lot.contentsVerifiedAt?.toISOString() ?? null,
      labelNeedsReprintAt: lot.labelNeedsReprintAt?.toISOString() ?? null,
      flaggedCount,
      manifestId: lot.manifestId,
      note: lot.note,
      createdAt: lot.createdAt.toISOString(),
      updatedAt: lot.updatedAt.toISOString(),
      timeline: extras?.timeline ?? undefined,
      orders: lot.orders?.map((o) => ({
        id: o.id,
        ref: o.externalNumber,
        customerName: o.customerName,
        shippingGov: o.shippingGov,
        total: orderCod(o).total,
        currency: o.currency,
        status: o.status,
        lotBoxIndex: o.lotBoxIndex,
        lotRemovalRequiredAt: o.lotRemovalRequiredAt?.toISOString() ?? null,
        lotRemovalReason: o.lotRemovalReason ?? null,
      })),
    }
  }

  async list(tenantId: string, filters: LotListFilters = {}) {
    const where: Prisma.ShipmentLotWhereInput = { tenantId }
    if (filters.status) where.status = filters.status
    if (filters.carrierAccountId !== undefined) {
      where.carrierAccountId = filters.carrierAccountId
    }
    if (filters.warehouseId) where.warehouseId = filters.warehouseId
    if (filters.q?.trim()) {
      const q = filters.q.trim()
      where.OR = [
        { ref: { contains: q, mode: 'insensitive' } },
        { note: { contains: q, mode: 'insensitive' } },
      ]
    }
    const rows = await this.prisma.shipmentLot.findMany({
      where,
      include: this.lotInclude,
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    const withCod = await Promise.all(
      rows.map(async (lot) => {
        const [codRows, flaggedCount] = await Promise.all([
          this.prisma.order.findMany({
            where: { lotId: lot.id },
            select: { total: true, shippingFee: true },
          }),
          this.prisma.order.count({
            where: { lotId: lot.id, lotRemovalRequiredAt: { not: null } },
          }),
        ])
        return this.toView(lot, {
          totalCod: sumCod(codRows),
          flaggedCount,
        })
      }),
    )
    return withCod
  }

  async get(tenantId: string, idOrRef: string) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: {
        tenantId,
        OR: [{ id: idOrRef }, { ref: idOrRef }],
      },
      include: {
        ...this.lotInclude,
        orders: {
          select: {
            id: true,
            externalNumber: true,
            customerName: true,
            shippingGov: true,
            total: true,
            shippingFee: true,
            currency: true,
            status: true,
            lotBoxIndex: true,
            lotRemovalRequiredAt: true,
            lotRemovalReason: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    let createdByName: string | null = null
    if (lot.createdById) {
      const u = await this.prisma.user.findUnique({
        where: { id: lot.createdById },
        select: { fullName: true, email: true },
      })
      createdByName = u?.fullName?.trim() || u?.email || null
    }
    const audits = await this.prisma.auditLog.findMany({
      where: { tenantId, entityType: 'ShipmentLot', entityId: lot.id },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: {
        action: true,
        createdAt: true,
        actorUserId: true,
        metadata: true,
      },
    })
    const timeline = audits.map((a) => ({
      action: a.action,
      at: a.createdAt.toISOString(),
      actorUserId: a.actorUserId ?? null,
      metadata: (a.metadata as Record<string, unknown> | null) ?? null,
    }))
    return this.toView(lot, { createdByName, timeline })
  }

  /**
   * Marque une commande à retirer du carton (annulée / sortie de Prêt à expédier)
   * tant que le lot est OPEN ou CLOSED.
   */
  async flagOrderForRemoval(
    tenantId: string,
    orderId: string,
    reason: 'CANCELLED' | 'LEFT_READY_TO_SHIP',
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        lotId: true,
        externalNumber: true,
        lotRemovalRequiredAt: true,
        lot: { select: { id: true, ref: true, status: true, createdById: true } },
      },
    })
    if (!order?.lotId || !order.lot) return null
    if (
      order.lot.status !== ShipmentLotStatus.OPEN &&
      order.lot.status !== ShipmentLotStatus.CLOSED
    ) {
      return null
    }
    if (order.lotRemovalRequiredAt) return order.lot.id

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        lotRemovalRequiredAt: new Date(),
        lotRemovalReason: reason,
      },
    })
    await this.audit(tenantId, null, 'lot.flag_removal', order.lot.id, {
      orderId: order.id,
      ref: order.externalNumber,
      reason,
    })

    const ref = order.externalNumber || order.id.slice(0, 8)
    const title = `Retirer le colis ${ref} du carton`
    const body = `Lot ${order.lot.ref} — ${
      reason === 'CANCELLED' ? 'commande annulée' : 'sortie de Prêt à expédier'
    }. Scannez le colis pour le détacher puis réimprimez l’étiquette.`
    if (order.lot.createdById && this.notifications) {
      await this.notifications
        .notifyUser(order.lot.createdById, 'app', {
          type: 'lot.removal_required',
          title,
          body,
          href: `/app/orders/lots?lot=${encodeURIComponent(order.lot.id)}`,
          meta: { lotId: order.lot.id, orderId: order.id, reason },
        })
        .catch(() => undefined)
    }
    return order.lot.id
  }

  /**
   * Retrait physique du carton (OPEN ou CLOSED si flaggé).
   * `scannedOrderId` doit correspondre, ou `manualConfirmReason` pour un forçage manuel.
   */
  async resolveCartonRemoval(
    tenantId: string,
    actorUserId: string,
    lotId: string,
    orderId: string,
    opts: { scannedOrderId?: string | null; manualConfirmReason?: string | null },
  ) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    if (
      lot.status !== ShipmentLotStatus.OPEN &&
      lot.status !== ShipmentLotStatus.CLOSED
    ) {
      throw new BadRequestException(apiMessage('shipping.lotRemoveWrongStatus'))
    }

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, lotId: lot.id },
      select: {
        id: true,
        externalNumber: true,
        lotRemovalRequiredAt: true,
        status: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('shipping.orderNotInLot'))

    const flagged = Boolean(order.lotRemovalRequiredAt)
    if (lot.status === ShipmentLotStatus.CLOSED && !flagged) {
      throw new BadRequestException(
        apiMessage('shipping.closedLotFlaggedOnly'),
      )
    }
    if (lot.status === ShipmentLotStatus.OPEN && !flagged) {
      // Retrait classique OPEN sans flag → même endpoint, scan non requis
    } else {
      const scanned = opts.scannedOrderId?.trim()
      const manual = opts.manualConfirmReason?.trim()
      if (scanned) {
        if (scanned !== order.id && scanned !== (order.externalNumber || '')) {
          throw new BadRequestException(
            apiMessage('shipping.scanParcel', { ref: order.externalNumber || order.id.slice(0, 8) }),
          )
        }
      } else if (!manual) {
        throw new BadRequestException(
          apiMessage('shipping.scanOrConfirm'),
        )
      }
    }

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        lotId: null,
        lotBoxIndex: null,
        lotRemovalRequiredAt: null,
        lotRemovalReason: null,
      },
    })
    await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: { labelNeedsReprintAt: new Date(), contentsVerifiedAt: null },
    })
    if (lot.manifestId) {
      await this.prisma.shippingManifestItem.deleteMany({
        where: { manifestId: lot.manifestId, orderId: order.id },
      })
    }
    await this.audit(tenantId, actorUserId, 'lot.carton_remove', lot.id, {
      orderId: order.id,
      ref: order.externalNumber,
      manual: Boolean(opts.manualConfirmReason?.trim()),
      reason: opts.manualConfirmReason?.trim() || null,
    })
    return this.get(tenantId, lot.id)
  }

  async assertNoFlaggedOrders(tenantId: string, lotId: string) {
    const flagged = await this.prisma.order.findMany({
      where: { tenantId, lotId, lotRemovalRequiredAt: { not: null } },
      select: { id: true, externalNumber: true },
      take: 10,
    })
    if (flagged.length === 0) return
    const refs = flagged.map((o) => o.externalNumber || o.id.slice(0, 8)).join(', ')
    throw new BadRequestException(
      apiMessage('shipping.removeFromBoxFirst', { refs }),
    )
  }

  async getOpenCurrent(tenantId: string, opts?: {
    carrierAccountId?: string | null
    warehouseId?: string | null
  }) {
    const where: Prisma.ShipmentLotWhereInput = {
      tenantId,
      status: ShipmentLotStatus.OPEN,
    }
    if (opts?.carrierAccountId !== undefined) {
      where.carrierAccountId = opts.carrierAccountId
    }
    if (opts?.warehouseId !== undefined) {
      where.warehouseId = opts.warehouseId
    }
    const lot = await this.prisma.shipmentLot.findFirst({
      where,
      include: this.lotInclude,
      orderBy: { createdAt: 'desc' },
    })
    if (!lot) return null
    const codRows = await this.prisma.order.findMany({
      where: { lotId: lot.id },
      select: { total: true, shippingFee: true },
    })
    return this.toView(lot, { totalCod: sumCod(codRows) })
  }

  async create(
    tenantId: string,
    actorUserId: string,
    input: {
      carrierAccountId?: string | null
      warehouseId?: string | null
      /** Override : nombre 1–500, ou null pour illimité. Omit = réglage tenant. */
      capacity?: number | null
      governorate?: string | null
      note?: string | null
      boxCount?: number
    },
  ) {
    const s = await this.assertLotsEnabled(tenantId)
    if (input.carrierAccountId) {
      const acc = await this.prisma.carrierAccount.findFirst({
        where: { id: input.carrierAccountId, tenantId, active: true },
      })
      if (!acc) throw new NotFoundException(apiMessage('shipping.carrierAccountNotFound'))
    }
    if (input.warehouseId) {
      const wh = await this.prisma.warehouse.findFirst({
        where: { id: input.warehouseId, tenantId, active: true },
      })
      if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    }
    const capacity = this.normalizeCapacityInput(input.capacity, s.capacity)
    const ref = await this.nextRef(tenantId)
    const lot = await this.prisma.shipmentLot.create({
      data: {
        tenantId,
        ref,
        carrierAccountId: input.carrierAccountId ?? null,
        warehouseId: input.warehouseId ?? null,
        capacity,
        boxCount: Math.max(1, input.boxCount ?? 1),
        governorate: input.governorate ?? null,
        note: input.note ?? null,
        createdById: actorUserId,
      },
      include: this.lotInclude,
    })
    await this.scanTokens.issueForLot(tenantId, lot.id)
    await this.audit(tenantId, actorUserId, 'lot.create', lot.id, { ref, capacity })
    return this.toView(lot, { totalCod: 0 })
  }

  /**
   * Première scan valide → ouvre un lot pour carrier+warehouse de la commande.
   * Scan d’un autre carrier/warehouse → erreur claire.
   */
  async ensureOpenForOrder(
    tenantId: string,
    actorUserId: string,
    orderId: string,
    preferredLotId?: string | null,
  ) {
    const s = await this.assertLotsEnabled(tenantId)
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        cancelled: true,
        carrierAccountId: true,
        warehouseId: true,
        shippingGov: true,
        lotId: true,
        carrier: true,
        carrierAccount: { select: { name: true } },
      },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (order.cancelled) throw new BadRequestException(apiMessage('shipping.orderCancelled'))
    if (order.status !== OrderStatus.PACKING && order.status !== OrderStatus.READY_TO_SHIP) {
      throw new BadRequestException(apiMessage('shipping.mustBePackingOrReady'))
    }

    if (preferredLotId) {
      const preferred = await this.prisma.shipmentLot.findFirst({
        where: { id: preferredLotId, tenantId, status: ShipmentLotStatus.OPEN },
        include: { ...this.lotInclude, _count: { select: { orders: true } } },
      })
      if (!preferred) throw new NotFoundException(apiMessage('shipping.openLotNotFound'))
      this.assertOrderMatchesLot(order, preferred, s.groupByGov)
      if (this.isAtCapacity(preferred._count.orders, preferred.capacity)) {
        this.throwCapacityReached(preferred, preferred._count.orders)
      }
      return this.toView(preferred)
    }

    const open = await this.prisma.shipmentLot.findFirst({
      where: {
        tenantId,
        status: ShipmentLotStatus.OPEN,
        carrierAccountId: order.carrierAccountId,
        warehouseId: order.warehouseId,
        ...(s.groupByGov
          ? { governorate: order.shippingGov ?? null }
          : {}),
      },
      include: { ...this.lotInclude, _count: { select: { orders: true } } },
      orderBy: { createdAt: 'desc' },
    })

    if (open) {
      if (this.isAtCapacity(open._count.orders, open.capacity)) {
        this.throwCapacityReached(open, open._count.orders)
      }
      return this.toView(open)
    }

    // Un autre lot OPEN existe pour un autre carrier/warehouse → message mismatch
    // si l’UI tente d’attacher sans preferredLotId après avoir un lot « en cours » différent.
    return this.create(tenantId, actorUserId, {
      carrierAccountId: order.carrierAccountId,
      warehouseId: order.warehouseId,
      governorate: s.groupByGov ? order.shippingGov : null,
      capacity: s.capacity,
    })
  }

  private assertOrderMatchesLot(
    order: {
      carrierAccountId: string | null
      warehouseId: string | null
      shippingGov: string | null
      carrier: string | null
      carrierAccount: { name: string } | null
    },
    lot: {
      carrierAccountId: string | null
      warehouseId: string | null
      governorate: string | null
      carrierAccount?: { name: string } | null
    },
    groupByGov: boolean,
  ) {
    const orderCarrier = order.carrierAccountId
    const lotCarrier = lot.carrierAccountId
    if (orderCarrier !== lotCarrier) {
      const name =
        order.carrierAccount?.name ||
        order.carrier ||
        'Sans transporteur'
      throw new BadRequestException(
        apiMessage('shipping.parcelOtherCarrier', { name }),
      )
    }
    if ((order.warehouseId ?? null) !== (lot.warehouseId ?? null)) {
      throw new BadRequestException(
        apiMessage('shipping.parcelOtherWarehouse'),
      )
    }
    if (groupByGov) {
      const og = (order.shippingGov ?? '').trim().toLowerCase()
      const lg = (lot.governorate ?? '').trim().toLowerCase()
      if (og !== lg) {
        throw new BadRequestException(
          apiMessage('shipping.parcelOtherGov', { gov: order.shippingGov || 'un autre gouvernorat' }),
        )
      }
    }
  }

  async attachOrders(
    tenantId: string,
    actorUserId: string,
    lotId: string,
    orderIds: string[],
    opts?: {
      markReady?: boolean
      /** Ajout hors scan physique (barre bulk / dialog). */
      manual?: boolean
      actorRole?: MembershipRole | null
    },
  ) {
    const s = await this.assertLotsEnabled(tenantId)
    const manual = opts?.manual === true
    if (manual) {
      const full = await this.settingsOrDefaults(tenantId)
      this.assertCanManualAttach(opts?.actorRole, full.allowManualAttachForAgents)
    }
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      include: { _count: { select: { orders: true } }, carrierAccount: true },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    if (lot.status !== ShipmentLotStatus.OPEN) {
      throw new BadRequestException(apiMessage('shipping.lotNoLongerOpen'))
    }

    const unique = [...new Set(orderIds)]
    if (
      lot.capacity != null &&
      lot.capacity > 0 &&
      lot._count.orders + unique.length > lot.capacity
    ) {
      this.throwCapacityReached(lot, lot._count.orders)
    }

    const orders = await this.prisma.order.findMany({
      where: { tenantId, id: { in: unique } },
      select: {
        id: true,
        status: true,
        cancelled: true,
        carrierAccountId: true,
        warehouseId: true,
        shippingGov: true,
        lotId: true,
        carrier: true,
        carrierAccount: { select: { name: true } },
      },
    })
    if (orders.length !== unique.length) {
      throw new NotFoundException(apiMessage('shipping.ordersNotFound'))
    }

    for (const order of orders) {
      if (order.cancelled) throw new BadRequestException(apiMessage('shipping.orderIdCancelled', { orderId: order.id }))
      if (order.lotId && order.lotId !== lot.id) {
        throw new BadRequestException(apiMessage('shipping.orderInOtherLot'))
      }
      if (
        order.status !== OrderStatus.PACKING &&
        order.status !== OrderStatus.READY_TO_SHIP
      ) {
        throw new BadRequestException(
          apiMessage('shipping.mustBePackingOrReady'),
        )
      }
      this.assertOrderMatchesLot(order, lot, s.groupByGov)
    }

    await this.prisma.order.updateMany({
      where: { id: { in: unique }, tenantId },
      data: { lotId: lot.id, lotBoxIndex: 1 },
    })
    await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: { contentsVerifiedAt: null },
    })

    if (opts?.markReady) {
      for (const order of orders) {
        if (order.status === OrderStatus.PACKING) {
          await this.transitions.transition(order.id, OrderStatus.READY_TO_SHIP, {
            tenantId,
            actorUserId,
            reason: manual
              ? storedReason('lotNoScan', { ref: lot.ref }).reason
              : storedReason('lot', { ref: lot.ref }).reason,
            source: manual ? 'shipping' : 'scan',
          })
        }
      }
    }

    await this.audit(tenantId, actorUserId, 'lot.attach', lot.id, {
      orderIds: unique,
      markReady: !!opts?.markReady,
      sansScan: manual,
      manual,
    })
    return this.get(tenantId, lot.id)
  }

  async removeOrders(
    tenantId: string,
    actorUserId: string,
    lotId: string,
    orderIds: string[],
  ) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    if (lot.status !== ShipmentLotStatus.OPEN) {
      throw new BadRequestException(
        apiMessage('shipping.closedLotUseRemove'),
      )
    }
    const unique = [...new Set(orderIds)]
    const flagged = await this.prisma.order.count({
      where: {
        tenantId,
        lotId,
        id: { in: unique },
        lotRemovalRequiredAt: { not: null },
      },
    })
    if (flagged > 0) {
      throw new BadRequestException(
        apiMessage('shipping.flaggedUseRemove'),
      )
    }
    await this.prisma.order.updateMany({
      where: { tenantId, lotId, id: { in: unique } },
      data: { lotId: null, lotBoxIndex: null },
    })
    await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: { contentsVerifiedAt: null },
    })
    await this.audit(tenantId, actorUserId, 'lot.remove', lot.id, { orderIds: unique })
    return this.get(tenantId, lot.id)
  }

  async close(
    tenantId: string,
    actorUserId: string,
    lotId: string,
    opts?: { boxCount?: number },
  ) {
    const s = await this.settingsOrDefaults(tenantId)
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      include: { _count: { select: { orders: true } } },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    if (lot.status !== ShipmentLotStatus.OPEN) {
      throw new BadRequestException(apiMessage('shipping.lotNotOpen'))
    }
    if (lot._count.orders < 1) {
      throw new BadRequestException(apiMessage('shipping.cannotCloseEmptyLot'))
    }
    const updated = await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: {
        status: ShipmentLotStatus.CLOSED,
        closedAt: new Date(),
        boxCount: opts?.boxCount != null ? Math.max(1, opts.boxCount) : undefined,
      },
      include: this.lotInclude,
    })
    await this.scanTokens.ensureLotForPrint(tenantId, lot.id)
    await this.audit(tenantId, actorUserId, 'lot.close', lot.id, { ref: lot.ref })
    const view = this.toView(updated)
    return { lot: view, autoPrint: s.autoPrint }
  }

  async cancel(tenantId: string, actorUserId: string, lotId: string) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    if (
      lot.status === ShipmentLotStatus.HANDED_OVER ||
      lot.status === ShipmentLotStatus.DONE
    ) {
      throw new BadRequestException(apiMessage('shipping.lotAlreadyHandedOver'))
    }
    if (lot.status === ShipmentLotStatus.CANCELLED) {
      return this.get(tenantId, lot.id)
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.order.updateMany({
        where: { lotId: lot.id, tenantId },
        data: { lotId: null, lotBoxIndex: null },
      })
      await tx.shipmentLot.update({
        where: { id: lot.id },
        data: {
          status: ShipmentLotStatus.CANCELLED,
          cancelledAt: new Date(),
        },
      })
    })
    await this.scanTokens.revokeAllForLot(tenantId, lot.id)
    await this.audit(tenantId, actorUserId, 'lot.cancel', lot.id, { ref: lot.ref })
    return this.get(tenantId, lot.id)
  }

  async markHandedOver(
    tenantId: string,
    actorUserId: string,
    lotId: string,
    manifestId?: string | null,
  ) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      include: { orders: { select: { id: true, status: true } } },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    if (lot.status !== ShipmentLotStatus.CLOSED && lot.status !== ShipmentLotStatus.OPEN) {
      throw new BadRequestException(apiMessage('shipping.lotInvalidHandoverStatus'))
    }
    await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: {
        status: ShipmentLotStatus.HANDED_OVER,
        handedOverAt: new Date(),
        closedAt: lot.closedAt ?? new Date(),
        manifestId: manifestId ?? lot.manifestId,
      },
    })
    for (const order of lot.orders) {
      if (order.status === OrderStatus.READY_TO_SHIP || order.status === OrderStatus.PACKING) {
        await this.transitions.transition(order.id, OrderStatus.SHIPPED, {
          tenantId,
          actorUserId,
          reason: storedReason('lotHandedOver', { ref: lot.ref }).reason,
          source: 'shipping',
        })
      }
    }
    await this.audit(tenantId, actorUserId, 'lot.handed_over', lot.id, {
      manifestId: manifestId ?? null,
    })
    await this.maybeMarkDone(tenantId, lot.id)
    return this.get(tenantId, lot.id)
  }

  async maybeMarkDone(tenantId: string, lotId: string) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      include: { orders: { select: { status: true } } },
    })
    if (!lot) return
    if (lot.status !== ShipmentLotStatus.HANDED_OVER) return
    if (lot.orders.length === 0) return
    const allFinal = lot.orders.every((o) => FINAL_ORDER_STATUSES.includes(o.status))
    if (!allFinal) return
    await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: { status: ShipmentLotStatus.DONE, doneAt: new Date() },
    })
    await this.audit(tenantId, null, 'lot.done', lot.id, {})
  }

  /**
   * Vérifier le contenu d’un lot (scan colis).
   * Si `detachMissing` : les manquants sont détachés du lot, restent READY_TO_SHIP,
   * retirés du manifeste lié, avec alerte `shipmentLastError`.
   */
  async verifyContents(
    tenantId: string,
    lotId: string,
    scannedOrderIds: string[],
    opts?: {
      detachMissing?: boolean
      actorUserId?: string | null
      manifestId?: string | null
    },
  ) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      include: {
        orders: {
          select: { id: true, externalNumber: true, customerName: true },
        },
      },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    const expected = new Set(lot.orders.map((o) => o.id))
    const scanned = new Set(scannedOrderIds)
    const missing = lot.orders.filter((o) => !scanned.has(o.id))
    const extraIds = [...scanned].filter((id) => !expected.has(id))
    const extraOrders =
      extraIds.length > 0
        ? await this.prisma.order.findMany({
            where: { tenantId, id: { in: extraIds } },
            select: { id: true, externalNumber: true, customerName: true },
          })
        : []

    const alert = `Manquant au contrôle lot ${lot.ref}`
    let detached: Array<{ id: string; ref: string | null; customerName: string }> = []

    if (opts?.detachMissing && missing.length > 0) {
      const missingIds = missing.map((o) => o.id)
      await this.prisma.$transaction(async (tx) => {
        await tx.order.updateMany({
          where: { tenantId, id: { in: missingIds }, lotId: lot.id },
          data: {
            lotId: null,
            lotBoxIndex: null,
            shipmentLastError: alert,
          },
        })
        const manifestId = opts.manifestId ?? lot.manifestId
        if (manifestId) {
          await tx.shippingManifestItem.deleteMany({
            where: { manifestId, orderId: { in: missingIds } },
          })
        }
      })
      detached = missing.map((o) => ({
        id: o.id,
        ref: o.externalNumber,
        customerName: o.customerName,
      }))
      await this.audit(tenantId, opts.actorUserId, 'lot.verify_detach', lot.id, {
        missingIds,
        alert,
      })
    }

    await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: { contentsVerifiedAt: new Date() },
    })
    await this.audit(tenantId, opts?.actorUserId, 'lot.verify', lot.id, {
      scannedCount: scanned.size,
      missingCount: missing.length,
      extraCount: extraOrders.length,
      detachedCount: detached.length,
    })

    return {
      lotId: lot.id,
      ref: lot.ref,
      expectedCount: lot.orders.length,
      scannedCount: scanned.size,
      complete: missing.length === 0 && extraOrders.length === 0,
      missing: missing.map((o) => ({
        id: o.id,
        ref: o.externalNumber,
        customerName: o.customerName,
      })),
      extra: extraOrders.map((o) => ({
        id: o.id,
        ref: o.externalNumber,
        customerName: o.customerName,
      })),
      detached,
      alert: detached.length ? alert : null,
    }
  }

  async printLabelData(tenantId: string, lotId: string, actorUserId?: string | null) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      include: {
        carrierAccount: { select: { name: true, carrierKey: true } },
        warehouse: { select: { name: true } },
        orders: {
          select: {
            id: true,
            externalNumber: true,
            customerName: true,
            shippingGov: true,
            total: true,
            shippingFee: true,
            currency: true,
            lotBoxIndex: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    const token = await this.scanTokens.ensureLotForPrint(tenantId, lot.id)
    await this.audit(tenantId, actorUserId ?? null, 'lot.reprint', lot.id, {
      ref: lot.ref,
      parcels: lot.orders.length,
    })
    if (lot.labelNeedsReprintAt) {
      await this.prisma.shipmentLot.update({
        where: { id: lot.id },
        data: { labelNeedsReprintAt: null },
      })
    }
    const totalCod = sumCod(lot.orders)
    const currency = lot.orders[0]?.currency ?? 'TND'
    const boxCount = Math.max(1, lot.boxCount)
    const orderRows = lot.orders.map((o) => ({
      ref: o.externalNumber || o.id.slice(0, 8),
      customerName: o.customerName,
      shippingGov: o.shippingGov,
      total: orderCod(o).total,
    }))
    // Continuation labels if > 20 orders; multi-box → Carton k/N
    const PAGE_SIZE = 20
    const pages: Array<{
      boxIndex: number
      boxCount: number
      continuation: number
      continuationTotal: number
      orders: typeof orderRows
    }> = []
    for (let box = 1; box <= boxCount; box++) {
      const chunks: (typeof orderRows)[] = []
      if (boxCount === 1) {
        for (let i = 0; i < orderRows.length; i += PAGE_SIZE) {
          chunks.push(orderRows.slice(i, i + PAGE_SIZE))
        }
        if (chunks.length === 0) chunks.push([])
      } else {
        // Répartition simple des commandes par carton
        const perBox = Math.ceil(orderRows.length / boxCount)
        const slice = orderRows.slice((box - 1) * perBox, box * perBox)
        for (let i = 0; i < Math.max(1, slice.length); i += PAGE_SIZE) {
          chunks.push(slice.slice(i, i + PAGE_SIZE))
        }
        if (chunks.length === 0) chunks.push([])
      }
      chunks.forEach((chunk, idx) => {
        pages.push({
          boxIndex: box,
          boxCount,
          continuation: idx + 1,
          continuationTotal: chunks.length,
          orders: chunk,
        })
      })
    }
    const qrSvg = await this.labels.toSvg('qrcode', token.url, {
      scale: 4,
      widthMm: 32,
    })
    return {
      type: 'lot_label' as const,
      lotId: lot.id,
      ref: lot.ref,
      status: lot.status,
      carrierName: lot.carrierAccount?.name ?? 'Sans transporteur',
      warehouseName: lot.warehouse?.name ?? null,
      dateLabel: new Date().toLocaleDateString('fr-TN'),
      parcelsCount: lot.orders.length,
      totalCod,
      currency,
      qrUrl: token.url,
      qrSvg,
      pages,
      hasCarrier: Boolean(lot.carrierAccount?.name),
      documentLocale: await readDocumentLocale(this.prisma, tenantId),
    }
  }

  async orderIdsInLot(tenantId: string, lotId: string): Promise<string[]> {
    const rows = await this.prisma.order.findMany({
      where: { tenantId, lotId },
      select: { id: true },
    })
    return rows.map((r) => r.id)
  }
}
