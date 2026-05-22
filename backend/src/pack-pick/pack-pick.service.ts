import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  forwardRef,
} from '@nestjs/common'
import { HrTaskEventType, Prisma } from '@prisma/client'
import type { ChannelType, FulfillmentType, PackPickOrder, PackStatus } from '@prisma/client'

import { findDefaultWarehouseId, levelAvailable } from '../inventory/inventory-level.helper'
import { InventoryService } from '../inventory/inventory.service'
import { HrEarningsService } from '../hr-earnings/hr-earnings.service'
import { OrderLifecycleService } from '../shopify/order-lifecycle.service'
import { PrismaService } from '../prisma/prisma.service'
import { extractOrderLines } from '../channels/order-line-refs'

import type {
  AssignDriverDto,
  CancelPackPickOrderDto,
  HandToCarrierDto,
  MarkDeliveredDto,
  MarkPackedDto,
  ScheduleDeliveryDto,
} from './dto/update-pack-pick-order.dto'
import type { PackPickView } from './dto/list-pack-pick-orders.dto'

const CHANNEL_TYPES: ReadonlySet<string> = new Set<ChannelType>([
  'SHOPIFY',
  'WOOCOMMERCE',
  'TIKTOK_SHOP',
  'INSTAGRAM',
  'FACEBOOK_SHOP',
  'MANUAL',
  'API',
])

function asChannelType(raw: string | undefined | null): ChannelType | null {
  const s = raw?.trim().toUpperCase() ?? ''
  return CHANNEL_TYPES.has(s) ? (s as ChannelType) : null
}

/** Ligne COD (champs sélectionnés) pour jointure liste pack-pick. */
type PackPickCodDbRow = {
  shopDomain: string
  orderId: string
  status: string
  deliveryType: string | null
  internalDeliveryStatus: string | null
  scheduledDeliveryAt: Date | null
  deliveryAvailableFrom: string | null
  deliveryAvailableTo: string | null
  deliveryAvailableNote: string | null
  customerName: string | null
  customerPhone: string | null
  secondaryPhone: string | null
  notes: string | null
  callAttempts: number
  confirmedAt: Date | null
}

/** Champs COD exposés à la file livraison (agent). */
export type PackPickCodConfirmationLite = {
  orderId: string
  shopDomain: string
  status: string
  deliveryType: string | null
  internalDeliveryStatus: string | null
  scheduledDeliveryAt: string | null
  deliveryAvailableFrom: string | null
  deliveryAvailableTo: string | null
  deliveryAvailableNote: string | null
  customerName: string | null
  customerPhone: string | null
  secondaryPhone: string | null
  notes: string | null
  callAttempts: number
  confirmedAt: string | null
}

const PACK_PICK_ORDER_INCLUDE = {
  warehouse: { select: { id: true, name: true } },
  universalOrder: {
    select: {
      id: true,
      tenantId: true,
      sourceOrderId: true,
      sourceOrderNumber: true,
      customerName: true,
      customerPhone: true,
      shippingAddress: true,
      lineItems: true,
      totalPrice: true,
      currency: true,
      status: true,
      firstSeenAt: true,
      channelIntegration: {
        select: {
          id: true,
          name: true,
          shopDomain: true,
          type: true,
        },
      },
    },
  },
} satisfies Prisma.PackPickOrderInclude

export type PackPickRow = Prisma.PackPickOrderGetPayload<{ include: typeof PACK_PICK_ORDER_INCLUDE }>

@Injectable()
export class PackPickService {
  private readonly logger = new Logger(PackPickService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly hrEarnings: HrEarningsService,
    private readonly inventory: InventoryService,
    @Inject(forwardRef(() => OrderLifecycleService))
    private readonly lifecycle: OrderLifecycleService,
  ) {}

  async ensureForConfirmedOrder(orderId: string, tenantId: string | null): Promise<void> {
    const order = await this.prisma.universalOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        tenantId: true,
        status: true,
        warehouseId: true,
        executionFulfillmentType: true,
        fulfillmentConfig: { select: { type: true } },
      },
    })
    if (!order || order.status !== 'CONFIRMED') return

    const effectiveTenantId = tenantId ?? order.tenantId
    const executionType = order.executionFulfillmentType ?? order.fulfillmentConfig?.type ?? null
    if (
      !effectiveTenantId ||
      executionType === 'FULFILLMENT_CENTER' ||
      (executionType !== 'LIVRAISON_INTERNE' && executionType !== 'LIVRAISON_EXTERNE')
    ) {
      return
    }

    await this.prisma.packPickOrder.upsert({
      where: { universalOrderId: order.id },
      create: {
        tenantId: effectiveTenantId,
        universalOrderId: order.id,
        fulfillmentType: executionType,
        warehouseId: order.warehouseId,
      },
      update: {
        ...(order.warehouseId ? { warehouseId: order.warehouseId } : {}),
      },
    })
  }

  /**
   * Commande passée OPEN → SHIPPED via ingest canal (sans confirmation COD) :
   * ligne pack-pick rétroactive déjà livrée / expédiée.
   */
  async ensureRetroactiveDeliveredForIngestShipped(
    orderId: string,
    tenantId: string | null,
  ): Promise<void> {
    const existing = await this.prisma.packPickOrder.findUnique({
      where: { universalOrderId: orderId },
      select: { id: true },
    })
    if (existing) return

    const order = await this.prisma.universalOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        tenantId: true,
        status: true,
        warehouseId: true,
        executionFulfillmentType: true,
        fulfillmentConfig: { select: { type: true } },
      },
    })
    if (!order || order.status !== 'SHIPPED') return

    const executionType =
      order.executionFulfillmentType ?? order.fulfillmentConfig?.type ?? null
    if (
      !executionType ||
      executionType === 'FULFILLMENT_CENTER' ||
      (executionType !== 'LIVRAISON_INTERNE' && executionType !== 'LIVRAISON_EXTERNE')
    ) {
      return
    }

    const effectiveTenantId = tenantId ?? order.tenantId
    if (!effectiveTenantId) return

    const now = new Date()
    await this.prisma.packPickOrder.create({
      data: {
        tenantId: effectiveTenantId,
        universalOrderId: order.id,
        fulfillmentType: executionType,
        warehouseId: order.warehouseId,
        status: 'DELIVERED',
        deliveredAt: now,
        packedAt: now,
        deliveryNotes:
          'Rétroactif : expédition détectée côté canal sans passage par confirmation COD.',
      },
    })
  }

  async preparationWarehouseOptions(tenantId: string, packPickOrderId: string) {
    const row = await this.getOwned(tenantId, packPickOrderId)
    return this.computePreparationWarehouseOptionsForRow(row)
  }

  private async computePreparationWarehouseOptionsForRow(row: PackPickRow) {
    const tenantId = row.tenantId
    const u = row.universalOrder
    const channelType = asChannelType(u.channelIntegration.type)
    if (!channelType) return { options: [] as Array<{ warehouseId: string; name: string; sufficient: boolean }> }

    let rawPayload: unknown = null
    const lineItemsOnly = extractOrderLines({
      rawPayload: null,
      lineItems: u.lineItems,
      channelIntegration: u.channelIntegration,
    })
    if (lineItemsOnly.length === 0) {
      const extra = await this.prisma.universalOrder.findUnique({
        where: { id: u.id },
        select: { rawPayload: true },
      })
      rawPayload = extra?.rawPayload ?? null
    }
    const merged = extractOrderLines({
      rawPayload,
      lineItems: u.lineItems,
      channelIntegration: u.channelIntegration,
    })
    const linesResolved: { inventoryItemId: string; quantity: number }[] = []
    for (const line of merged) {
      const lineChannelType = line.channelType ?? channelType
      if (!lineChannelType) continue
      const mapping = await this.prisma.channelProductMapping.findUnique({
        where: {
          tenantId_channelType_sourceVariantId: {
            tenantId,
            channelType: lineChannelType,
            sourceVariantId: line.sourceVariantId,
          },
        },
      })
      if (!mapping?.isActive) continue
      linesResolved.push({ inventoryItemId: mapping.inventoryItemId, quantity: line.quantity })
    }
    if (linesResolved.length === 0) return { options: [] }

    const levelsActive = await this.inventory.inventoryLevelsActive(this.prisma)
    const warehouses = await this.prisma.warehouse.findMany({
      where: { tenantId },
      orderBy: [{ name: 'asc' }],
      select: { id: true, name: true },
    })

    if (!levelsActive) {
      let sufficient = true
      for (const ln of linesResolved) {
        const item = await this.prisma.inventoryItem.findFirst({
          where: { id: ln.inventoryItemId, tenantId },
          select: { quantityInternal: true, quantityReserved: true },
        })
        const avail = Math.max(0, (item?.quantityInternal ?? 0) - (item?.quantityReserved ?? 0))
        if (avail < ln.quantity) sufficient = false
      }
      const defaultWh = await findDefaultWarehouseId(this.prisma, tenantId)
      if (!defaultWh) return { options: [] }
      const whRow = warehouses.find((w) => w.id === defaultWh)
      const name = whRow?.name?.trim() || defaultWh
      return {
        options: [{ warehouseId: defaultWh, name, sufficient }],
      }
    }

    const itemIds = [...new Set(linesResolved.map((l) => l.inventoryItemId))]
    const allLevels = await this.prisma.inventoryLevel.findMany({
      where: { tenantId, inventoryItemId: { in: itemIds } },
      select: {
        warehouseId: true,
        inventoryItemId: true,
        quantityInternal: true,
        quantityReserved: true,
      },
    })
    const availByWarehouse = new Map<string, Map<string, number>>()
    for (const l of allLevels) {
      const av = levelAvailable(l)
      if (!availByWarehouse.has(l.warehouseId)) availByWarehouse.set(l.warehouseId, new Map())
      availByWarehouse.get(l.warehouseId)!.set(l.inventoryItemId, av)
    }

    const options: Array<{ warehouseId: string; name: string; sufficient: boolean }> = []
    for (const w of warehouses) {
      const perItem = availByWarehouse.get(w.id)
      let hasAny = false
      let sufficient = true
      for (const ln of linesResolved) {
        const av = perItem?.get(ln.inventoryItemId) ?? 0
        if (av > 0) hasAny = true
        if (av < ln.quantity) sufficient = false
      }
      if (!hasAny) continue
      options.push({
        warehouseId: w.id,
        name: w.name.trim() || w.id,
        sufficient,
      })
    }
    return { options }
  }

  async setPreparationWarehouse(tenantId: string, packPickOrderId: string, warehouseIdRaw: string) {
    const warehouseId = warehouseIdRaw.trim()
    if (!warehouseId) throw new BadRequestException('warehouseId requis.')

    const row = await this.getOwned(tenantId, packPickOrderId)
    const opts = await this.computePreparationWarehouseOptionsForRow(row)
    const allowed = opts.options.some((o) => o.warehouseId === warehouseId)
    if (!allowed) throw new BadRequestException('Entrepôt invalide ou sans stock pour cette commande.')

    await this.prisma.$transaction([
      this.prisma.packPickOrder.update({
        where: { id: row.id, tenantId },
        data: { warehouseId },
      }),
      this.prisma.universalOrder.update({
        where: { id: row.universalOrderId },
        data: { warehouseId },
      }),
    ])

    const updated = await this.prisma.packPickOrder.findFirst({
      where: { id: row.id, tenantId },
      include: this.packPickOrderInclude(),
    })
    if (!updated) throw new NotFoundException('Commande Pack & Pick introuvable.')
    const codMap = await this.codMapForRow(updated as PackPickRow)
    return this.serialize(updated as PackPickRow, codMap)
  }

  private buildListWhere(
    tenantId: string,
    view: PackPickView,
    opts?: {
      assignedDriverId?: string
      fulfillmentType?: FulfillmentType
      shopDomain?: string
    },
  ): Prisma.PackPickOrderWhereInput {
    const statuses = this.statusesForView(view)
    const shop = opts?.shopDomain?.trim()
    return {
      tenantId,
      status: { in: statuses },
      ...(opts?.fulfillmentType ? { fulfillmentType: opts.fulfillmentType } : {}),
      ...(opts?.assignedDriverId ? { assignedDriverId: opts.assignedDriverId } : {}),
      ...(shop
        ? {
            universalOrder: {
              channelIntegration: {
                shopDomain: { equals: shop, mode: 'insensitive' },
              },
            },
          }
        : {}),
    }
  }

  async countByView(
    tenantId: string,
    opts?: {
      shopDomain?: string
      fulfillmentType?: FulfillmentType
      assignedDriverId?: string
    },
  ): Promise<Record<PackPickView, number>> {
    const views: PackPickView[] = ['to-pack', 'ready', 'in-progress', 'completed', 'all']
    const entries = await Promise.all(
      views.map(async (view) => {
        const total = await this.prisma.packPickOrder.count({
          where: this.buildListWhere(tenantId, view, opts),
        })
        return [view, total] as const
      }),
    )
    return Object.fromEntries(entries) as Record<PackPickView, number>
  }

  async list(
    tenantId: string,
    view: PackPickView = 'to-pack',
    opts?: {
      assignedDriverId?: string
      fulfillmentType?: FulfillmentType
      shopDomain?: string
      limit?: number
      cursor?: string
    },
  ) {
    try {
      const limit = Math.min(200, Math.max(1, opts?.limit ?? 50))
      const where = this.buildListWhere(tenantId, view, opts)
      const cursorId = opts?.cursor?.trim()
      const [total, rows] = await Promise.all([
        this.prisma.packPickOrder.count({ where }),
        this.prisma.packPickOrder.findMany({
          where,
          take: limit,
          ...(cursorId
            ? {
                skip: 1,
                cursor: { id: cursorId },
              }
            : {}),
          orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
          include: this.packPickOrderInclude(),
        }),
      ])
      const codMap = await this.loadCodConfirmationsForRows(rows as PackPickRow[])
      const data = rows.map((row) => this.serialize(row as PackPickRow, codMap))
      const last = rows[rows.length - 1]
      const hasMore = rows.length === limit
      return {
        data,
        total,
        nextCursor: hasMore && last ? last.id : null,
        hasMore,
      }
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        this.logger.error(`packPick.list ${e.code}: ${e.message}`)
        throw new HttpException(
          `Erreur base de données (${e.code}). Appliquez les migrations Prisma ou vérifiez que la table PackPickOrder est à jour.`,
          HttpStatus.INTERNAL_SERVER_ERROR,
        )
      }
      if (e instanceof Prisma.PrismaClientValidationError) {
        this.logger.error(`packPick.list Prisma validation: ${e.message}`)
        throw new HttpException(
          'Erreur Prisma : schéma client et base SQL sont incohérents — régénérez le client et appliquez les migrations.',
          HttpStatus.INTERNAL_SERVER_ERROR,
        )
      }
      throw e
    }
  }

  private async loadCodConfirmationsForRows(rows: PackPickRow[]): Promise<Map<string, PackPickCodDbRow>> {
    const or: Prisma.CodOrderConfirmationWhereInput[] = []
    for (const row of rows) {
      const channelId = row.universalOrder.channelIntegration.id?.trim()
      const sd = row.universalOrder.channelIntegration.shopDomain?.trim()
      const oid = row.universalOrder.sourceOrderId?.trim()
      if (!oid) continue
      const tenantId = row.tenantId?.trim()
      if (channelId && tenantId) {
        or.push({
          tenantId,
          orderId: oid,
          OR: [{ channelIntegrationId: channelId }, ...(sd ? [{ shopDomain: sd }] : [])],
        })
      } else if (sd && tenantId) {
        or.push({ tenantId, shopDomain: sd, orderId: oid })
      }
    }
    if (or.length === 0) return new Map<string, PackPickCodDbRow>()
    const confs = await this.prisma.codOrderConfirmation.findMany({
      where: { OR: or },
      select: {
        shopDomain: true,
        orderId: true,
        status: true,
        deliveryType: true,
        internalDeliveryStatus: true,
        scheduledDeliveryAt: true,
        deliveryAvailableFrom: true,
        deliveryAvailableTo: true,
        deliveryAvailableNote: true,
        customerName: true,
        customerPhone: true,
        secondaryPhone: true,
        notes: true,
        callAttempts: true,
        confirmedAt: true,
      },
    })
    const m = new Map<string, PackPickCodDbRow>()
    for (const c of confs) {
      m.set(`${c.shopDomain}::${c.orderId}`, c as PackPickCodDbRow)
    }
    return m
  }

  async markPacked(tenantId: string, id: string, user: { sub: string; email: string }, dto: MarkPackedDto) {
    const row = await this.getOwned(tenantId, id)
    this.expectStatus(row, ['PENDING_PACK'])
    const nextStatus = row.fulfillmentType === 'LIVRAISON_EXTERNE' ? 'READY_FOR_PICKUP' : 'PACKED'
    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: {
        status: nextStatus,
        packedAt: new Date(),
        packedById: user.sub,
        packedByName: user.email,
        packingNotes: dto.packingNotes?.trim() || null,
      },
      include: this.packPickOrderInclude(),
    })
    await this.hrEarnings.recordOrderEvent({
      tenantId,
      eventType: HrTaskEventType.ORDER_PACKED,
      universalOrderId: row.universalOrderId,
      actorUserId: user.sub,
    })
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  async assignDriver(tenantId: string, id: string, dto: AssignDriverDto) {
    const row = await this.getOwned(tenantId, id)
    this.expectFulfillmentType(row, 'LIVRAISON_INTERNE')
    this.expectStatus(row, ['PACKED'])
    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: {
        status: 'ASSIGNED',
        assignedDriverId: dto.assignedDriverId?.trim() || null,
        assignedDriverName: dto.assignedDriverName.trim(),
        assignedAt: new Date(),
      },
      include: this.packPickOrderInclude(),
    })
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  private async codMapForRow(row: PackPickRow) {
    return this.loadCodConfirmationsForRows([row])
  }

  async markOutForDelivery(tenantId: string, id: string) {
    const row = await this.getOwned(tenantId, id)
    this.expectFulfillmentType(row, 'LIVRAISON_INTERNE')
    this.expectStatus(row, ['PENDING_PACK', 'PACKED', 'ASSIGNED', 'OUT_FOR_DELIVERY'])
    const now = new Date()
    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: {
        status: 'OUT_FOR_DELIVERY',
        pickedUpAt: row.pickedUpAt ?? now,
        scheduledDeliveryAt: null,
        deliveryNotes: null,
        ...(row.status === 'PENDING_PACK'
          ? {
              packedAt: row.packedAt ?? now,
              packedById: row.packedById,
              packedByName: row.packedByName ?? 'Livraison',
            }
          : {}),
      },
      include: this.packPickOrderInclude(),
    })
    await this.syncCodInternalStatus(updated as PackPickRow, 'out_for_delivery', null, null)
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  async markDelivered(tenantId: string, id: string, dto: MarkDeliveredDto) {
    const row = await this.getOwned(tenantId, id)
    this.expectFulfillmentType(row, 'LIVRAISON_INTERNE')
    this.expectStatus(row, ['OUT_FOR_DELIVERY'])
    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: {
        status: 'DELIVERED',
        deliveredAt: new Date(),
        deliverySignature: dto.deliverySignature?.trim() || null,
        scheduledDeliveryAt: null,
        deliveryNotes: dto.deliveryNotes?.trim() || null,
      },
      include: this.packPickOrderInclude(),
    })
    await this.syncCodInternalStatus(updated as PackPickRow, 'delivered', dto.deliveryNotes, null)
    await this.lifecycle.safeOnOrderStatusChange(row.universalOrderId, 'ORDER_SHIPPED', tenantId)
    await this.hrEarnings.recordOrderEvent({
      tenantId,
      eventType: HrTaskEventType.ORDER_DELIVERED,
      universalOrderId: row.universalOrderId,
      actorUserId: row.assignedDriverId,
    })
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  async scheduleDelivery(tenantId: string, id: string, dto: ScheduleDeliveryDto) {
    const row = await this.getOwned(tenantId, id)
    this.expectFulfillmentType(row, 'LIVRAISON_INTERNE')
    this.expectStatus(row, ['PENDING_PACK', 'PACKED', 'ASSIGNED', 'OUT_FOR_DELIVERY'])
    const scheduledDeliveryAt = new Date(dto.scheduledDeliveryAt)
    if (Number.isNaN(scheduledDeliveryAt.getTime())) {
      throw new BadRequestException('Date ou heure de livraison planifiée invalide.')
    }
    const now = new Date()
    const notes = dto.deliveryNotes?.trim() || 'Livraison planifiée'
    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: {
        status: 'OUT_FOR_DELIVERY',
        pickedUpAt: row.pickedUpAt ?? now,
        scheduledDeliveryAt,
        deliveryNotes: notes,
        ...(row.status === 'PENDING_PACK' && !row.packedAt
          ? {
              packedAt: now,
              packedById: row.packedById,
              packedByName: row.packedByName ?? 'Livraison',
            }
          : {}),
      },
      include: this.packPickOrderInclude(),
    })
    await this.syncCodInternalStatus(updated as PackPickRow, 'scheduled', notes, scheduledDeliveryAt)
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  async markReadyForPickup(tenantId: string, id: string) {
    const row = await this.getOwned(tenantId, id)
    this.expectFulfillmentType(row, 'LIVRAISON_EXTERNE')
    this.expectStatus(row, ['PACKED'])
    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: { status: 'READY_FOR_PICKUP' },
      include: this.packPickOrderInclude(),
    })
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  async handToCarrier(tenantId: string, id: string, dto: HandToCarrierDto) {
    const row = await this.getOwned(tenantId, id)
    this.expectFulfillmentType(row, 'LIVRAISON_EXTERNE')
    this.expectStatus(row, ['PACKED', 'READY_FOR_PICKUP'])
    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: {
        status: 'HANDED_TO_CARRIER',
        carrierName: dto.carrierName?.trim() || null,
        trackingNumber: dto.trackingNumber?.trim() || null,
        handedToCarrierAt: new Date(),
      },
      include: this.packPickOrderInclude(),
    })
    await this.lifecycle.safeOnOrderStatusChange(row.universalOrderId, 'ORDER_SHIPPED', tenantId)
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  async cancel(
    tenantId: string,
    id: string,
    dto: CancelPackPickOrderDto = {},
    actor?: { userId: string; displayName: string },
  ) {
    const row = await this.getOwned(tenantId, id)
    const carrierReturn =
      row.status === 'HANDED_TO_CARRIER' &&
      dto.internalDeliveryStatus === 'returned'
    if (row.status === 'DELIVERED') {
      throw new ConflictException('Impossible d’annuler une commande déjà livrée.')
    }
    if (row.status === 'HANDED_TO_CARRIER' && !carrierReturn) {
      throw new ConflictException(
        'Colis remis au transporteur : utilisez le statut Retour pour un retour transporteur.',
      )
    }
    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        scheduledDeliveryAt: null,
        deliveryNotes: dto.deliveryNotes?.trim() || null,
      },
      include: this.packPickOrderInclude(),
    })
    await this.syncCodInternalStatus(
      updated as PackPickRow,
      dto.internalDeliveryStatus ?? 'cancelled',
      dto.deliveryNotes,
      null,
      actor,
    )
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  private async syncCodInternalStatus(
    row: PackPickRow,
    internalDeliveryStatus: 'scheduled' | 'out_for_delivery' | 'delivered' | 'returned' | 'cancelled',
    notes?: string | null,
    scheduledDeliveryAt?: Date | null,
    actor?: { userId: string; displayName: string },
  ) {
    const channelId = row.universalOrder.channelIntegration.id?.trim()
    const shopDomain = row.universalOrder.channelIntegration.shopDomain?.trim()
    const orderId = row.universalOrder.sourceOrderId?.trim()
    if (!orderId || (!channelId && !shopDomain)) return

    const scope: Prisma.CodOrderConfirmationWhereInput = {
      orderId,
      ...(channelId
        ? {
            OR: [
              { channelIntegrationId: channelId },
              ...(shopDomain ? [{ shopDomain }] : []),
            ],
          }
        : shopDomain
          ? { shopDomain }
          : {}),
    }

    await this.prisma.codOrderConfirmation.updateMany({
      where: scope,
      data: {
        tenantId: row.tenantId,
        deliveryType: 'internal',
        internalDeliveryStatus,
        ...(channelId ? { channelIntegrationId: channelId } : {}),
        ...(internalDeliveryStatus === 'returned' ? { status: 'returned' } : {}),
        ...(internalDeliveryStatus === 'cancelled' ? { status: 'cancelled' } : {}),
        ...(notes !== undefined ? { notes: notes?.trim() || null } : {}),
        ...(scheduledDeliveryAt !== undefined ? { scheduledDeliveryAt } : {}),
        ...(actor
          ? { updatedById: actor.userId, updatedByName: actor.displayName }
          : {}),
      },
    })

    if (internalDeliveryStatus === 'returned') {
      await this.lifecycle.safeOnOrderStatusChange(
        row.universalOrderId,
        'ORDER_RETURNED',
        row.tenantId,
      )
      try {
        await this.hrEarnings.recordOrderEvent({
          tenantId: row.tenantId,
          eventType: HrTaskEventType.RETURN_HANDLED,
          universalOrderId: row.universalOrderId,
          actorUserId: row.assignedDriverId ?? undefined,
        })
      } catch (err) {
        this.logger.warn(
          `[PackPick] RETURN_HANDLED non bloquant order=${row.universalOrderId}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        )
      }
    }
  }

  private statusesForView(view: PackPickView): PackStatus[] {
    if (view === 'all') {
      return [
        'PENDING_PACK',
        'PACKED',
        'ASSIGNED',
        'OUT_FOR_DELIVERY',
        'READY_FOR_PICKUP',
        'HANDED_TO_CARRIER',
      ]
    }
    if (view === 'ready') return ['PACKED', 'READY_FOR_PICKUP']
    if (view === 'in-progress') return ['ASSIGNED', 'OUT_FOR_DELIVERY']
    if (view === 'completed') return ['DELIVERED', 'HANDED_TO_CARRIER']
    return ['PENDING_PACK']
  }

  private async getOwned(tenantId: string, id: string) {
    const row = await this.prisma.packPickOrder.findFirst({
      where: { id, tenantId },
      include: this.packPickOrderInclude(),
    })
    if (!row) throw new NotFoundException('Commande Pack & Pick introuvable.')
    return row as PackPickRow
  }

  private expectStatus(row: PackPickOrder, allowed: PackStatus[]) {
    if (!allowed.includes(row.status)) {
      throw new ConflictException(`Transition impossible depuis le statut ${row.status}.`)
    }
  }

  private expectFulfillmentType(row: PackPickOrder, type: FulfillmentType) {
    if (row.fulfillmentType !== type) {
      throw new BadRequestException(`Action incompatible avec ${row.fulfillmentType}.`)
    }
  }

  /** Sans annotation `: Prisma.PackPickOrderInclude` — sinon Prisma perd l’inférence du select imbriqué. */
  private packPickOrderInclude() {
    return PACK_PICK_ORDER_INCLUDE
  }

  private serialize(row: PackPickRow, codMap: Map<string, PackPickCodDbRow>) {
    const order = row.universalOrder
    const sd = order.channelIntegration.shopDomain?.trim() ?? ''
    const oid = order.sourceOrderId?.trim() ?? ''
    const codRaw = sd && oid ? codMap.get(`${sd}::${oid}`) : undefined
    const codConfirmation: PackPickCodConfirmationLite | null = codRaw
      ? {
          orderId: codRaw.orderId,
          shopDomain: codRaw.shopDomain,
          status: String(codRaw.status ?? 'pending'),
          deliveryType: codRaw.deliveryType != null ? String(codRaw.deliveryType) : null,
          internalDeliveryStatus:
            codRaw.internalDeliveryStatus != null ? String(codRaw.internalDeliveryStatus) : null,
          scheduledDeliveryAt:
            codRaw.scheduledDeliveryAt instanceof Date
              ? codRaw.scheduledDeliveryAt.toISOString()
              : null,
          deliveryAvailableFrom:
            codRaw.deliveryAvailableFrom != null ? String(codRaw.deliveryAvailableFrom) : null,
          deliveryAvailableTo:
            codRaw.deliveryAvailableTo != null ? String(codRaw.deliveryAvailableTo) : null,
          deliveryAvailableNote:
            codRaw.deliveryAvailableNote != null ? String(codRaw.deliveryAvailableNote) : null,
          customerName: codRaw.customerName != null ? String(codRaw.customerName) : null,
          customerPhone: codRaw.customerPhone != null ? String(codRaw.customerPhone) : null,
          secondaryPhone: codRaw.secondaryPhone != null ? String(codRaw.secondaryPhone) : null,
          notes: codRaw.notes != null ? String(codRaw.notes) : null,
          callAttempts: typeof codRaw.callAttempts === 'number' ? codRaw.callAttempts : 0,
          confirmedAt:
            codRaw.confirmedAt instanceof Date ? codRaw.confirmedAt.toISOString() : null,
        }
      : null
    return {
      id: row.id,
      tenantId: row.tenantId,
      universalOrderId: row.universalOrderId,
      fulfillmentType: row.fulfillmentType,
      status: row.status,
      packedAt: row.packedAt?.toISOString() ?? null,
      packedByName: row.packedByName,
      packingNotes: row.packingNotes,
      assignedDriverId: row.assignedDriverId,
      assignedDriverName: row.assignedDriverName,
      assignedAt: row.assignedAt?.toISOString() ?? null,
      pickedUpAt: row.pickedUpAt?.toISOString() ?? null,
      scheduledDeliveryAt: row.scheduledDeliveryAt?.toISOString() ?? null,
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
      deliverySignature: row.deliverySignature,
      deliveryNotes: row.deliveryNotes,
      carrierName: row.carrierName,
      trackingNumber: row.trackingNumber,
      handedToCarrierAt: row.handedToCarrierAt?.toISOString() ?? null,
      warehouseId: row.warehouseId ?? null,
      warehouseName: row.warehouse?.name ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      codConfirmation,
      order: {
        id: order.id,
        sourceOrderId: order.sourceOrderId,
        sourceOrderNumber: order.sourceOrderNumber,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        shippingAddress: order.shippingAddress,
        lineItems: order.lineItems,
        totalPrice: order.totalPrice,
        currency: order.currency,
        status: order.status,
        firstSeenAt: order.firstSeenAt.toISOString(),
        channelName: order.channelIntegration.name,
        shopDomain: order.channelIntegration.shopDomain,
      },
    }
  }
}
