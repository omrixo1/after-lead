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
import { resolveChannelProductMapping } from '../inventory/resolve-channel-product-mapping.util'
import { HrEarningsService } from '../hr-earnings/hr-earnings.service'
import { OrderLifecycleService } from '../shopify/order-lifecycle.service'
import {
  effectiveFulfillmentTypeFromOrder,
  resolvePackPickFulfillmentTypeForOrder,
} from '../shopify/resolve-execution-fulfillment-type'
import { PrismaService } from '../prisma/prisma.service'
import {
  extractOrderLines,
  normalizeChannelSourceVariantId,
  type OrderLineRef,
} from '../channels/order-line-refs'

import type {
  AssignDriverDto,
  CancelPackPickOrderDto,
  HandToCarrierDto,
  MarkDeliveredDto,
  MarkDeliveryFailedDto,
  MarkPackedDto,
  ScheduleDeliveryDto,
} from './dto/update-pack-pick-order.dto'
import type { PackPickView } from './dto/list-pack-pick-orders.dto'

const CHANNEL_TYPES: ReadonlySet<string> = new Set<ChannelType>([
  'SHOPIFY',
  'WOOCOMMERCE',
  'PRESTASHOP',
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

export type PreparationWarehouseOptionDto = {
  warehouseId: string
  name: string
  sufficient: boolean
  /** true = liste de repli (tous les entrepôts tenant) sans calcul stock par ligne. */
  fallback?: boolean
}

async function resolveInventoryMappingForOrderLine(
  prisma: Pick<PrismaService, 'channelProductMapping'>,
  tenantId: string,
  line: OrderLineRef,
  channelType: ChannelType,
  channelIntegrationId?: string | null,
) {
  const variantKey = normalizeChannelSourceVariantId(line.sourceVariantId)
  if (!variantKey) {
    const sku = line.sku?.trim()
    if (!sku) return null
    return prisma.channelProductMapping.findFirst({
      where: {
        tenantId,
        channelType,
        isActive: true,
        channelSku: { equals: sku, mode: 'insensitive' },
        ...(channelIntegrationId ? { channelIntegrationId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    })
  }

  return resolveChannelProductMapping(prisma, {
    tenantId,
    channelType,
    sourceVariantId: variantKey,
    channelIntegrationId,
    channelSku: line.sku,
  })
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

  /** Commandes Pack & Pick encore actives (hors statuts terminaux). */
  async hasActiveOrders(tenantId: string): Promise<boolean> {
    const count = await this.prisma.packPickOrder.count({
      where: {
        tenantId,
        status: { notIn: ['DELIVERED', 'CANCELLED', 'HANDED_TO_CARRIER'] },
      },
    })
    return count > 0
  }

  async ensureForConfirmedOrder(orderId: string, tenantId: string | null): Promise<void> {
    const order = await this.prisma.universalOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        tenantId: true,
        status: true,
        warehouseId: true,
        executionFulfillmentType: true,
        fulfillmentActiveModesSnapshot: true,
        fulfillmentConfig: { select: { type: true } },
      },
    })
    if (!order || order.status !== 'CONFIRMED') return

    const effectiveTenantId = tenantId ?? order.tenantId
    const executionType = resolvePackPickFulfillmentTypeForOrder(order)
    if (
      !effectiveTenantId ||
      !executionType ||
      (executionType !== 'LIVRAISON_INTERNE' && executionType !== 'LIVRAISON_EXTERNE')
    ) {
      if (order.status === 'CONFIRMED' && !executionType) {
        this.logger.warn(
          `[PackPick] Could not resolve fulfillment type for order ${order.id} tenant ${order.tenantId} — no PackPickOrder created. Modes: ${JSON.stringify(order.fulfillmentActiveModesSnapshot ?? [])}`,
        )
      }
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
        fulfillmentActiveModesSnapshot: true,
        fulfillmentConfig: { select: { type: true } },
      },
    })
    if (!order || order.status !== 'SHIPPED') return

    const executionType = effectiveFulfillmentTypeFromOrder(order)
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

  /** Options entrepôt pour confirmation COD (commande universelle, sans ligne Pack & Pick). */
  async preparationWarehouseOptionsForUniversalOrder(
    tenantId: string,
    universalOrderId: string,
    currentWarehouseId?: string | null,
  ) {
    const u = await this.prisma.universalOrder.findFirst({
      where: { id: universalOrderId, tenantId },
      select: {
        id: true,
        tenantId: true,
        lineItems: true,
        rawPayload: true,
        channelIntegration: {
          select: { id: true, name: true, shopDomain: true, type: true },
        },
      },
    })
    if (!u) return { options: [] as PreparationWarehouseOptionDto[] }
    const result = await this.computePreparationWarehouseOptionsForUniversalOrder(u, tenantId)
    const hint = currentWarehouseId?.trim()
    if (hint && !result.options.some((o) => o.warehouseId === hint)) {
      const wh = await this.prisma.warehouse.findFirst({
        where: { id: hint, tenantId },
        select: { id: true, name: true },
      })
      if (wh) {
        result.options.unshift({
          warehouseId: wh.id,
          name: wh.name.trim() || wh.id,
          sufficient: true,
        })
      }
    }
    return result
  }

  private async computePreparationWarehouseOptionsForRow(row: PackPickRow) {
    return this.computePreparationWarehouseOptionsForUniversalOrder(
      row.universalOrder,
      row.tenantId,
    )
  }

  private async computePreparationWarehouseOptionsForUniversalOrder(
    u: {
      id: string
      tenantId: string
      lineItems: unknown
      rawPayload?: unknown | null
      channelIntegration: { id: string; type: string }
    },
    tenantId: string,
  ): Promise<{ options: PreparationWarehouseOptionDto[] }> {
    const channelType = asChannelType(u.channelIntegration.type)
    if (!channelType) return { options: [] }
    const channelIntegration = { type: channelType }
    const channelIntegrationId = u.channelIntegration.id?.trim() || null

    let rawPayload: unknown = u.rawPayload ?? null
    if (rawPayload == null) {
      const extra = await this.prisma.universalOrder.findUnique({
        where: { id: u.id },
        select: { rawPayload: true },
      })
      rawPayload = extra?.rawPayload ?? null
    }
    const merged = extractOrderLines({
      rawPayload,
      lineItems: u.lineItems,
      channelIntegration,
    })

    const qtyByItem = new Map<string, number>()
    for (const line of merged) {
      const lineChannelType = asChannelType(line.channelType ?? channelType)
      if (!lineChannelType) continue
      const mapping = await resolveInventoryMappingForOrderLine(
        this.prisma,
        tenantId,
        line,
        lineChannelType,
        channelIntegrationId,
      )
      if (!mapping?.inventoryItemId || !mapping.isActive) continue
      const prev = qtyByItem.get(mapping.inventoryItemId) ?? 0
      qtyByItem.set(mapping.inventoryItemId, prev + line.quantity)
    }
    const linesResolved = [...qtyByItem.entries()].map(([inventoryItemId, quantity]) => ({
      inventoryItemId,
      quantity,
    }))

    const warehouses = await this.prisma.warehouse.findMany({
      where: { tenantId },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true },
    })
    if (warehouses.length === 0) return { options: [] }

    /** Commande universelle sans liaison inventaire : tous les entrepôts du tenant. */
    if (linesResolved.length === 0) {
      return {
        options: warehouses.map((w) => ({
          warehouseId: w.id,
          name: w.name.trim() || w.id,
          sufficient: false,
          fallback: true,
        })),
      }
    }

    const levelsActive = await this.inventory.inventoryLevelsActive(this.prisma)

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
      if (defaultWh) {
        const whRow = warehouses.find((w) => w.id === defaultWh)
        return {
          options: [
            {
              warehouseId: defaultWh,
              name: whRow?.name?.trim() || defaultWh,
              sufficient,
            },
          ],
        }
      }
      return {
        options: warehouses.map((w) => ({
          warehouseId: w.id,
          name: w.name.trim() || w.id,
          sufficient: false,
          fallback: true,
        })),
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

    const options: PreparationWarehouseOptionDto[] = []
    for (const w of warehouses) {
      const perItem = availByWarehouse.get(w.id)
      let hasLevelRow = false
      let sufficient = true
      for (const ln of linesResolved) {
        if (!perItem?.has(ln.inventoryItemId)) continue
        hasLevelRow = true
        const av = perItem.get(ln.inventoryItemId) ?? 0
        if (av < ln.quantity) sufficient = false
      }
      if (!hasLevelRow) continue
      options.push({
        warehouseId: w.id,
        name: w.name.trim() || w.id,
        sufficient,
      })
    }

    if (options.length > 0) return { options }

    /** Stock par niveau absent ou nul partout : repli multi-entrepôt (ERP universel). */
    return {
      options: warehouses.map((w) => ({
        warehouseId: w.id,
        name: w.name.trim() || w.id,
        sufficient: false,
        fallback: true,
      })),
    }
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
      warehouseId?: string
    },
  ): Prisma.PackPickOrderWhereInput {
    const statuses = this.statusesForView(view)
    const shop = opts?.shopDomain?.trim()
    const warehouseId = opts?.warehouseId?.trim()
    return {
      tenantId,
      status: { in: statuses },
      ...(opts?.fulfillmentType ? { fulfillmentType: opts.fulfillmentType } : {}),
      ...(opts?.assignedDriverId ? { assignedDriverId: opts.assignedDriverId } : {}),
      ...(warehouseId
        ? {
            OR: [{ warehouseId }, { warehouseId: null }],
          }
        : {}),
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
      warehouseId?: string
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
      warehouseId?: string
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

  async switchDeliveryMode(
    tenantId: string,
    id: string,
    fulfillmentType: 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE',
    opts?: { carrierName?: string },
  ) {
    const row = await this.getOwned(tenantId, id)
    const presetCarrier = opts?.carrierName?.trim() || null
    if (
      row.fulfillmentType === fulfillmentType &&
      (fulfillmentType !== 'LIVRAISON_EXTERNE' ||
        (presetCarrier == null && !row.carrierName?.trim()) ||
        row.carrierName?.trim() === presetCarrier)
    ) {
      return this.serialize(row, await this.codMapForRow(row))
    }
    this.expectStatus(row, ['PACKED', 'READY_FOR_PICKUP'])
    const nextStatus = fulfillmentType === 'LIVRAISON_EXTERNE' ? 'READY_FOR_PICKUP' : 'PACKED'
    const updated = await this.prisma.$transaction(async (tx) => {
      const pack = await tx.packPickOrder.update({
        where: { id },
        data: {
          fulfillmentType,
          status: nextStatus,
          ...(fulfillmentType === 'LIVRAISON_INTERNE'
            ? {
                carrierName: null,
                trackingNumber: null,
              }
            : {
                assignedDriverId: null,
                assignedDriverName: null,
                assignedAt: null,
                ...(presetCarrier ? { carrierName: presetCarrier } : {}),
              }),
        },
        include: this.packPickOrderInclude(),
      })
      await tx.universalOrder.update({
        where: { id: row.universalOrderId },
        data: { executionFulfillmentType: fulfillmentType },
      })
      return pack
    })
    await this.syncCodDeliveryModeFromPackPick(updated as PackPickRow, fulfillmentType)
    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }

  private async syncCodDeliveryModeFromPackPick(
    row: PackPickRow,
    fulfillmentType: 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE',
  ) {
    const channelId = row.universalOrder.channelIntegration.id?.trim()
    const shopDomain = row.universalOrder.channelIntegration.shopDomain?.trim()
    const orderId = row.universalOrder.sourceOrderId?.trim()
    if (!orderId || (!channelId && !shopDomain)) return

    const deliveryType = fulfillmentType === 'LIVRAISON_INTERNE' ? 'internal' : 'shipper'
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
        deliveryType,
        internalDeliveryStatus: deliveryType === 'internal' ? 'pending' : null,
        ...(channelId ? { channelIntegrationId: channelId } : {}),
      },
    })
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

    const isExternal = row.fulfillmentType === 'LIVRAISON_EXTERNE'
    const codDeliveryType = isExternal ? 'shipper' : 'internal'
    const codInternalStatus =
      isExternal && (internalDeliveryStatus === 'returned' || internalDeliveryStatus === 'cancelled')
        ? null
        : internalDeliveryStatus

    await this.prisma.codOrderConfirmation.updateMany({
      where: scope,
      data: {
        tenantId: row.tenantId,
        deliveryType: codDeliveryType,
        internalDeliveryStatus: codInternalStatus,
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
    if (view === 'ready') return ['PACKED']
    if (view === 'in-progress') {
      return ['ASSIGNED', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP', 'HANDED_TO_CARRIER']
    }
    if (view === 'completed') return ['DELIVERED']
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

  /**
   * Annule les lignes Pack & Pick actives quand la commande universelle passe en CANCELLED (COD).
   */
  async cancelActiveForUniversalOrderOnLifecycle(
    universalOrderId: string,
    cancellationNote?: string | null,
  ): Promise<void> {
    const activeRows = await this.prisma.packPickOrder.findMany({
      where: {
        universalOrderId,
        status: { notIn: ['DELIVERED', 'CANCELLED'] },
      },
      select: { id: true, packingNotes: true },
    })
    if (activeRows.length === 0) return

    const dateLabel = new Date().toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    const autoNote =
      cancellationNote?.trim() ||
      `Annulé automatiquement — commande COD annulée le ${dateLabel}`

    for (const row of activeRows) {
      const prior = row.packingNotes?.trim()
      await this.prisma.packPickOrder.update({
        where: { id: row.id },
        data: {
          status: 'CANCELLED',
          assignedDriverId: null,
          assignedDriverName: null,
          assignedAt: null,
          scheduledDeliveryAt: null,
          packingNotes: prior ? `${prior}\n${autoNote}` : autoNote,
        },
      })
    }
    this.logger.log(
      `[PackPick] Cancelled ${activeRows.length} active row(s) for universalOrderId=${universalOrderId}`,
    )
  }

  async markDeliveryFailed(
    tenantId: string,
    id: string,
    dto: MarkDeliveryFailedDto,
    actorUserId: string,
  ) {
    const row = await this.getOwned(tenantId, id)
    this.expectFulfillmentType(row, 'LIVRAISON_INTERNE')
    if (!['ASSIGNED', 'OUT_FOR_DELIVERY'].includes(row.status)) {
      throw new ConflictException(
        'Échec livraison : statut requis « Assigné » ou « En livraison ».',
      )
    }
    const reasonId = dto.reasonId.trim()
    const reason = await this.prisma.deliveryFailureReason.findFirst({
      where: { id: reasonId, tenantId },
      select: { id: true, label: true },
    })
    if (!reason) {
      throw new BadRequestException('Motif d’échec de livraison inconnu.')
    }
    const extra = dto.notes?.trim()
    const noteText = extra
      ? `Échec livraison — ${reason.label}: ${extra}`
      : `Échec livraison — ${reason.label}`

    const updated = await this.prisma.packPickOrder.update({
      where: { id },
      data: { deliveryNotes: noteText },
      include: this.packPickOrderInclude(),
    })

    try {
      await this.hrEarnings.recordOrderEvent({
        tenantId,
        eventType: HrTaskEventType.DELIVERY_ATTEMPT_FAILED,
        universalOrderId: row.universalOrderId,
        actorUserId: row.assignedDriverId ?? actorUserId,
      })
    } catch (err) {
      this.logger.warn(
        `[PackPick] DELIVERY_ATTEMPT_FAILED non bloquant order=${row.universalOrderId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
    }

    return this.serialize(updated as PackPickRow, await this.codMapForRow(updated as PackPickRow))
  }
}
