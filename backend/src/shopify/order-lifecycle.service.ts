import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common'
import type { ChannelType, FulfillmentType } from '@prisma/client'
import { HrTaskEventType, PrismaClient } from '@prisma/client'

import {
  InventoryService,
  type InventoryMovementTrigger,
  type InventoryMovementType,
} from '../inventory/inventory.service'
import { resolveChannelProductMapping } from '../inventory/resolve-channel-product-mapping.util'
import { UNIVERSAL_ORDER_COD_LIFECYCLE_INCLUDE } from '../common/prisma-compat'
import { PrismaService } from '../prisma/prisma.service'
import { extractOrderLines } from '../channels/order-line-refs'
import { CrmService } from '../crm/crm.service'
import { HrEarningsService } from '../hr-earnings/hr-earnings.service'
import { PackPickService } from '../pack-pick/pack-pick.service'
import { effectiveFulfillmentTypeFromOrder } from './resolve-execution-fulfillment-type'

export type OrderLifecycleChangeOptions = {
  actorUserId?: string | null
  /** Note Pack & Pick lors d’annulation COD automatique. */
  packPickCancellationNote?: string | null
}

type LifecycleStatus =
  | 'ORDER_CONFIRMED'
  | 'ORDER_SHIPPED'
  | 'ORDER_CANCELLED'
  | 'ORDER_RETURNED'

type OrderRowLite = {
  id: string
  tenantId: string | null
  warehouseId: string | null
  channelIntegrationId: string | null
  executionFulfillmentType: FulfillmentType | null
  fulfillmentConfig: { type: string | null } | null
  channelIntegration: {
    type: ChannelType
  } | null
  status: string | null
  stockWarning: boolean
  rawPayload: unknown
  lineItems: unknown
}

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

@Injectable()
export class OrderLifecycleService {
  private readonly logger = new Logger(OrderLifecycleService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly crm: CrmService,
    private readonly hrEarnings: HrEarningsService,
    @Inject(forwardRef(() => PackPickService))
    private readonly packPick: PackPickService,
  ) {}

  private toLifecycleStatus(raw: string): LifecycleStatus | null {
    const s = raw.trim().toUpperCase()
    if (s === 'ORDER_CONFIRMED') return s
    if (s === 'ORDER_SHIPPED') return s
    if (s === 'ORDER_CANCELLED') return s
    if (s === 'ORDER_RETURNED') return s
    if (s === 'CONFIRMED') return 'ORDER_CONFIRMED'
    if (s === 'SHIPPED') return 'ORDER_SHIPPED'
    if (s === 'CANCELLED') return 'ORDER_CANCELLED'
    if (s === 'RETURNED') return 'ORDER_RETURNED'
    return null
  }

  private movementFor(
    status:
      | LifecycleStatus
      | 'RETURN_RECEIVED_AT_WAREHOUSE'
      | 'RETURN_RECEIVED_DAMAGED_AT_WAREHOUSE'
      | 'RETURN_RECEIVED_RELEASE_AT_WAREHOUSE',
  ): {
    trigger: InventoryMovementTrigger
    movementType: InventoryMovementType
  } {
    if (status === 'ORDER_CONFIRMED') return { trigger: 'ORDER_CONFIRMED', movementType: 'RESERVE' }
    if (status === 'ORDER_SHIPPED') return { trigger: 'ORDER_SHIPPED', movementType: 'OUTBOUND' }
    if (status === 'ORDER_CANCELLED') return { trigger: 'ORDER_CANCELLED', movementType: 'RELEASE' }
    if (status === 'RETURN_RECEIVED_AT_WAREHOUSE') {
      return { trigger: 'RETURN_RECEIVED_AT_WAREHOUSE', movementType: 'RETURN' }
    }
    if (status === 'RETURN_RECEIVED_DAMAGED_AT_WAREHOUSE') {
      return { trigger: 'RETURN_RECEIVED_DAMAGED_AT_WAREHOUSE', movementType: 'RETURN_DAMAGED' }
    }
    if (status === 'RETURN_RECEIVED_RELEASE_AT_WAREHOUSE') {
      return { trigger: 'RETURN_RECEIVED_AT_WAREHOUSE', movementType: 'RELEASE' }
    }
    return { trigger: 'ORDER_RETURNED', movementType: 'RETURN' }
  }

  private async applyInventoryForLifecycle(
    tx: PrismaClient,
    row: OrderRowLite,
    merged: ReturnType<typeof extractOrderLines>,
    effectiveTenantId: string,
    lifecycleStatus:
      | LifecycleStatus
      | 'RETURN_RECEIVED_AT_WAREHOUSE'
      | 'RETURN_RECEIVED_DAMAGED_AT_WAREHOUSE'
      | 'RETURN_RECEIVED_RELEASE_AT_WAREHOUSE',
    headerChannelType: ChannelType | null,
    resolvedOrderWarehouseId: string | null,
    resolvedWarehouses: Set<string>,
  ): Promise<{ stockWarning: boolean; resolvedOrderWarehouseId: string | null }> {
    let nextStockWarning = row.stockWarning
    let warehouseId = resolvedOrderWarehouseId
    const movement = this.movementFor(lifecycleStatus)
    if (!merged.length) {
      this.logger.warn(
        `[INV-LIFE][4] aucune variante exploitable pour order=${row.id} — mouvements inventaire ignorés`,
      )
      return { stockWarning: nextStockWarning, resolvedOrderWarehouseId: warehouseId }
    }
    for (const line of merged) {
      const mappingChannelType =
        line.channelType ?? headerChannelType ?? asChannelType(row.channelIntegration?.type)
      if (!mappingChannelType) {
        this.logger.warn(
          `[INV-LIFE][4] ligne sans type de canal pour order=${row.id} variant=${line.sourceVariantId} — ignorée`,
        )
        continue
      }
      const mapping = await resolveChannelProductMapping(tx, {
        tenantId: effectiveTenantId,
        channelType: mappingChannelType,
        sourceVariantId: line.sourceVariantId,
        channelIntegrationId: row.channelIntegrationId,
        channelSku: line.sku,
      })
      if (!mapping) {
        this.logger.warn(
          `[INV-LIFE][4] pas de ChannelProductMapping pour tenant=${effectiveTenantId} ` +
            `channel=${mappingChannelType} integration=${row.channelIntegrationId ?? '—'} ` +
            `variant=${line.sourceVariantId} — ligne ignorée`,
        )
        nextStockWarning = true
        continue
      }

      const { warehouseId: whId, warning } = await this.inventory.resolveWarehouseForInventoryItem(
        tx,
        effectiveTenantId,
        mapping.inventoryItemId,
        line.quantity,
        {
          universalOrderId: row.id,
          explicitWarehouseId: warehouseId,
        },
      )
      if (whId) {
        resolvedWarehouses.add(whId)
        warehouseId = whId
      }
      const result = await this.inventory.applyMovement(
        {
          quantity: line.quantity,
          movementType: movement.movementType,
          trigger: movement.trigger,
          tenantId: effectiveTenantId,
          warehouseId: whId,
          universalOrderId: row.id,
          note: `Order lifecycle ${lifecycleStatus}`,
          inventoryItemIdHint: mapping.inventoryItemId,
        },
        tx,
      )
      if (warning || !result.ok) nextStockWarning = true
    }
    return { stockWarning: nextStockWarning, resolvedOrderWarehouseId: warehouseId }
  }

  private async orderHasReserveMovement(orderId: string, tx: PrismaClient): Promise<boolean> {
    const row = await tx.inventoryMovement.findFirst({
      where: { universalOrderId: orderId, movementType: 'RESERVE' },
      select: { id: true },
    })
    return row != null
  }

  private async orderHasReleaseMovement(orderId: string, tx: PrismaClient): Promise<boolean> {
    const row = await tx.inventoryMovement.findFirst({
      where: { universalOrderId: orderId, movementType: 'RELEASE', trigger: 'ORDER_CANCELLED' },
      select: { id: true },
    })
    return row != null
  }

  async onOrderStatusChange(
    orderId: string,
    newStatus: string,
    tenantId: string | null,
    options?: OrderLifecycleChangeOptions,
  ): Promise<void> {
    const lifecycle = this.toLifecycleStatus(newStatus)
    this.logger.log(
      `[INV-LIFE][3b] onOrderStatusChange ENTRY orderId=${orderId} newStatus=${newStatus} lifecycle=${lifecycle ?? 'none'}`,
    )
    let effectiveTenantIdForPackPick: string | null = null
    let retroactiveShippedFromOpen = false
    await this.prisma.$transaction(async (rawTx) => {
      const tx = rawTx as PrismaClient
      const order = await tx.universalOrder.findUnique({
        where: { id: orderId },
        include: UNIVERSAL_ORDER_COD_LIFECYCLE_INCLUDE,
      })
      const row = order as OrderRowLite | null
      if (!row) {
        this.logger.warn(`[INV-LIFE][3c] UniversalOrder NOT_FOUND in transaction id=${orderId}`)
        return
      }

      const currentOrderStatus = String(row.status ?? '')
        .trim()
        .toUpperCase()
      if (lifecycle === 'ORDER_CONFIRMED' && currentOrderStatus === 'CONFIRMED') {
        this.logger.warn(
          `[INV-LIFE] UniversalOrder ${orderId} already CONFIRMED, skipping lifecycle inventory/status replay (idempotent)`,
        )
        return
      }
      if (lifecycle === 'ORDER_CANCELLED' && currentOrderStatus === 'CANCELLED') {
        const hasOutbound = await this.orderWasPhysicallyShipped(row.id, tx)
        const hasRelease = await this.orderHasReleaseMovement(row.id, tx)
        if (hasOutbound || hasRelease) {
          this.logger.warn(
            `[INV-LIFE] UniversalOrder ${orderId} already CANCELLED with inventory settled — skipping lifecycle replay (idempotent)`,
          )
          return
        }
        this.logger.warn(
          `[INV-LIFE] UniversalOrder ${orderId} already CANCELLED but RELEASE missing — applying stock release`,
        )
      }
      if (lifecycle === 'ORDER_SHIPPED' && currentOrderStatus === 'SHIPPED') {
        const alreadyOutbound = await this.orderWasPhysicallyShipped(row.id, tx)
        if (alreadyOutbound) {
          this.logger.warn(
            `[INV-LIFE] UniversalOrder ${orderId} already SHIPPED with OUTBOUND, skipping lifecycle replay (idempotent)`,
          )
          return
        }
        this.logger.warn(
          `[INV-LIFE] UniversalOrder ${orderId} already SHIPPED but no OUTBOUND — applying stock deduction`,
        )
      }
      if (lifecycle === 'ORDER_RETURNED' && currentOrderStatus === 'RETURNED') {
        this.logger.warn(
          `[INV-LIFE] UniversalOrder ${orderId} already RETURNED, skipping lifecycle inventory/status replay (idempotent)`,
        )
        return
      }

      const executionType = effectiveFulfillmentTypeFromOrder(row)
      const shouldUpdateInventory = executionType !== 'FULFILLMENT_CENTER'

      this.logger.log(
        `[INV-LIFE][3] orderId=${orderId} executionType=${executionType ?? 'null'} shouldUpdateInventory=${shouldUpdateInventory}`,
      )

      const effectiveTenantId = tenantId ?? row.tenantId ?? null
      effectiveTenantIdForPackPick = effectiveTenantId
      const nextOrderStatus = newStatus.trim().toUpperCase()
      let nextStockWarning = row.stockWarning
      let resolvedOrderWarehouseId = row.warehouseId
      // Entrepôts utilisés par ligne (réservation / déstockage) — consolidation pour UniversalOrder.warehouseId.
      const resolvedWarehouses = new Set<string>()

      const headerChannelType = asChannelType(row.channelIntegration?.type)

      const merged = extractOrderLines({
        rawPayload: row.rawPayload,
        lineItems: row.lineItems,
        channelIntegration: row.channelIntegration,
      })

      this.logger.log(
        `[INV-LIFE][4] orderLines mergedCount=${merged.length} lines=${JSON.stringify(
          merged.map((l) => ({
            sourceVariantId: l.sourceVariantId,
            quantity: l.quantity,
            channelType: l.channelType ?? headerChannelType,
          })),
        )}`,
      )

      const skippedConfirmedDirectShip =
        lifecycle === 'ORDER_SHIPPED' &&
        currentOrderStatus === 'OPEN' &&
        shouldUpdateInventory &&
        Boolean(effectiveTenantId)

      if (skippedConfirmedDirectShip && effectiveTenantId) {
        retroactiveShippedFromOpen = true
        this.logger.warn(
          `[LIFECYCLE] Order ${orderId} skipped CONFIRMED state, applying RESERVE+OUTBOUND together`,
        )
        const afterReserve = await this.applyInventoryForLifecycle(
          tx,
          row,
          merged,
          effectiveTenantId,
          'ORDER_CONFIRMED',
          headerChannelType,
          resolvedOrderWarehouseId,
          resolvedWarehouses,
        )
        nextStockWarning = afterReserve.stockWarning
        resolvedOrderWarehouseId = afterReserve.resolvedOrderWarehouseId

        const afterOutbound = await this.applyInventoryForLifecycle(
          tx,
          row,
          merged,
          effectiveTenantId,
          'ORDER_SHIPPED',
          headerChannelType,
          resolvedOrderWarehouseId,
          resolvedWarehouses,
        )
        nextStockWarning = nextStockWarning || afterOutbound.stockWarning
        resolvedOrderWarehouseId = afterOutbound.resolvedOrderWarehouseId
      } else if (
        shouldUpdateInventory &&
        lifecycle &&
        effectiveTenantId &&
        lifecycle !== 'ORDER_RETURNED'
      ) {
        if (lifecycle === 'ORDER_CANCELLED') {
          const hasOutbound = await this.orderWasPhysicallyShipped(row.id, tx)
          if (hasOutbound) {
            this.logger.log(
              `[INV-LIFE] SKIP RELEASE for order ${orderId} — OUTBOUND already exists (stock left warehouse)`,
            )
          } else {
            const hasReserve = await this.orderHasReserveMovement(row.id, tx)
            if (hasReserve) {
              const applied = await this.applyInventoryForLifecycle(
                tx,
                row,
                merged,
                effectiveTenantId,
                lifecycle,
                headerChannelType,
                resolvedOrderWarehouseId,
                resolvedWarehouses,
              )
              nextStockWarning = applied.stockWarning
              resolvedOrderWarehouseId = applied.resolvedOrderWarehouseId
            } else {
              this.logger.log(
                `[INV-LIFE] SKIP RELEASE for order ${orderId} — no prior RESERVE movement`,
              )
            }
          }
        } else {
          const applied = await this.applyInventoryForLifecycle(
            tx,
            row,
            merged,
            effectiveTenantId,
            lifecycle,
            headerChannelType,
            resolvedOrderWarehouseId,
            resolvedWarehouses,
          )
          nextStockWarning = applied.stockWarning
          resolvedOrderWarehouseId = applied.resolvedOrderWarehouseId
        }
      } else if (!shouldUpdateInventory) {
        this.logger.log(
          `[INV-LIFE] SKIP inventory for order ${orderId} reason: FULFILLMENT_CENTER execution path`,
        )
      }

      let warehouseIdForOrder: string | null | undefined = undefined
      if (shouldUpdateInventory && lifecycle && effectiveTenantId && merged.length > 0) {
        if (resolvedWarehouses.size === 1) {
          warehouseIdForOrder = [...resolvedWarehouses][0]
        } else if (resolvedWarehouses.size > 1) {
          warehouseIdForOrder = null
          this.logger.warn(
            `[WAREHOUSE] Order ${row.id} split across warehouses: ${[...resolvedWarehouses].join(', ')}`,
          )
        }
      }

      await tx.universalOrder.update({
        where: { id: row.id },
        data: {
          status: lifecycle
            ? lifecycle === 'ORDER_CONFIRMED'
              ? 'CONFIRMED'
              : lifecycle === 'ORDER_SHIPPED'
                ? 'SHIPPED'
                : lifecycle === 'ORDER_CANCELLED'
                  ? 'CANCELLED'
                  : 'RETURNED'
            : (nextOrderStatus as never),
          stockWarning: nextStockWarning,
          ...(warehouseIdForOrder !== undefined ? { warehouseId: warehouseIdForOrder } : {}),
        },
      })
    })
    if (lifecycle === 'ORDER_CONFIRMED') {
      await this.packPick.ensureForConfirmedOrder(orderId, effectiveTenantIdForPackPick)
    }
    if (retroactiveShippedFromOpen) {
      await this.packPick.ensureRetroactiveDeliveredForIngestShipped(
        orderId,
        effectiveTenantIdForPackPick,
      )
    }
    if (lifecycle === 'ORDER_RETURNED' || lifecycle === 'ORDER_CANCELLED') {
      const crmRow = await this.prisma.universalOrder.findUnique({
        where: { id: orderId },
        select: { tenantId: true, customerPhone: true, customerName: true },
      })
      const tid = crmRow?.tenantId ?? tenantId
      if (tid && crmRow?.customerPhone?.trim()) {
        if (lifecycle === 'ORDER_RETURNED') {
          await this.crm.recordReturnForPhone(tid, crmRow.customerPhone, crmRow.customerName)
        } else {
          await this.crm.recordCancelForPhone(tid, crmRow.customerPhone, crmRow.customerName)
        }
      }
    }
    if (lifecycle === 'ORDER_CANCELLED') {
      await this.packPick.cancelActiveForUniversalOrderOnLifecycle(
        orderId,
        options?.packPickCancellationNote ?? null,
      )
      const actorUserId = options?.actorUserId?.trim()
      if (actorUserId) {
        const tid = effectiveTenantIdForPackPick ?? tenantId
        if (tid) {
          try {
            await this.hrEarnings.recordOrderEvent({
              tenantId: tid,
              eventType: HrTaskEventType.ORDER_CANCELLED,
              universalOrderId: orderId,
              actorUserId,
            })
          } catch (e) {
            this.logger.warn(
              `[INV-LIFE] ORDER_CANCELLED hrEarnings non bloquant order=${orderId}: ${
                e instanceof Error ? e.message : String(e)
              }`,
            )
          }
        }
      }
    }
    this.logger.log(`[INV-LIFE][3b] onOrderStatusChange DONE orderId=${orderId}`)
  }

  /** True si au moins un mouvement OUTBOUND a été enregistré pour cette commande. */
  async orderWasPhysicallyShipped(orderId: string, tx?: PrismaClient): Promise<boolean> {
    const db = tx ?? this.prisma
    const row = await db.inventoryMovement.findFirst({
      where: { universalOrderId: orderId, movementType: 'OUTBOUND' },
      select: { id: true },
    })
    return row != null
  }

  async safeOnOrderStatusChange(
    orderId: string,
    newStatus: string,
    tenantId: string | null,
    options?: OrderLifecycleChangeOptions,
  ): Promise<void> {
    this.logger.log(
      `[INV-LIFE][3] safeOnOrderStatusChange ENTRY orderId=${orderId} newStatus=${newStatus} tenantIdHint=${tenantId ?? 'null'}`,
    )
    try {
      await this.onOrderStatusChange(orderId, newStatus, tenantId, options)
    } catch (e) {
      this.logger.warn(
        `Lifecycle non bloquant order=${orderId} status=${newStatus}: ${e instanceof Error ? e.message : String(e)}`,
      )
    }
  }

  /** Réintégration stock après réception physique du colis retour (page Retours). */
  async applyReturnStockReceived(
    orderId: string,
    tenantId: string | null,
    condition: 'SELLABLE' | 'DAMAGED' = 'SELLABLE',
  ): Promise<{ stockWarning: boolean }> {
    let stockWarning = false
    await this.prisma.$transaction(async (rawTx) => {
      const tx = rawTx as PrismaClient
      const order = await tx.universalOrder.findUnique({
        where: { id: orderId },
        include: UNIVERSAL_ORDER_COD_LIFECYCLE_INCLUDE,
      })
      const row = order as OrderRowLite | null
      if (!row) return

      if (String(row.status ?? '').trim().toUpperCase() !== 'RETURNED') {
        this.logger.warn(
          `[INV-LIFE] applyReturnStockReceived SKIP order=${orderId} status=${row.status ?? 'null'}`,
        )
        return
      }

      const effectiveTenantId = tenantId ?? row.tenantId ?? null
      if (!effectiveTenantId) return

      const executionType = effectiveFulfillmentTypeFromOrder(row)
      if (executionType === 'FULFILLMENT_CENTER') {
        this.logger.log(
          `[INV-LIFE] applyReturnStockReceived SKIP inventory order=${orderId} FULFILLMENT_CENTER`,
        )
        return
      }

      const headerChannelType = asChannelType(row.channelIntegration?.type)
      const merged = extractOrderLines({
        rawPayload: row.rawPayload,
        lineItems: row.lineItems,
        channelIntegration: row.channelIntegration,
      })

      const wasShipped = await this.orderWasPhysicallyShipped(row.id, tx)
      const receiveLifecycle =
        condition === 'DAMAGED'
          ? 'RETURN_RECEIVED_DAMAGED_AT_WAREHOUSE'
          : !wasShipped
            ? 'RETURN_RECEIVED_RELEASE_AT_WAREHOUSE'
            : 'RETURN_RECEIVED_AT_WAREHOUSE'
      this.logger.log(
        `[INV-LIFE] applyReturnStockReceived order=${orderId} wasShipped=${wasShipped} condition=${condition} movement=${receiveLifecycle}`,
      )

      const outboundMovements = await tx.inventoryMovement.findMany({
        where: { universalOrderId: orderId, movementType: 'OUTBOUND' },
        orderBy: { createdAt: 'desc' },
        select: { inventoryItemId: true, warehouseId: true },
      })
      const warehouseByInventoryItem = new Map<string, string>()
      for (const m of outboundMovements) {
        if (m.inventoryItemId && m.warehouseId && !warehouseByInventoryItem.has(m.inventoryItemId)) {
          warehouseByInventoryItem.set(m.inventoryItemId, m.warehouseId)
        }
      }
      const latestOutboundWarehouse =
        outboundMovements.find((m) => m.warehouseId)?.warehouseId ?? null

      const resolvedWarehouses = new Set<string>()
      let resolvedOrderWarehouseId = row.warehouseId ?? latestOutboundWarehouse
      let nextStockWarning = row.stockWarning

      if (!merged.length) {
        this.logger.warn(
          `[INV-LIFE] applyReturnStockReceived aucune ligne pour order=${orderId}`,
        )
      } else {
        const movement = this.movementFor(receiveLifecycle)
        for (const line of merged) {
          const mappingChannelType =
            line.channelType ?? headerChannelType ?? asChannelType(row.channelIntegration?.type)
          if (!mappingChannelType) continue
          const mapping = await resolveChannelProductMapping(tx, {
            tenantId: effectiveTenantId,
            channelType: mappingChannelType,
            sourceVariantId: line.sourceVariantId,
            channelIntegrationId: row.channelIntegrationId,
            channelSku: line.sku,
          })
          if (!mapping) continue

          const explicitWarehouseId =
            warehouseByInventoryItem.get(mapping.inventoryItemId) ??
            resolvedOrderWarehouseId

          const { warehouseId: whId, warning } = await this.inventory.resolveWarehouseForInventoryItem(
            tx,
            effectiveTenantId,
            mapping.inventoryItemId,
            line.quantity,
            {
              universalOrderId: row.id,
              explicitWarehouseId,
            },
          )
          if (whId) {
            resolvedWarehouses.add(whId)
            resolvedOrderWarehouseId = whId
          }
          const result = await this.inventory.applyMovement(
            {
              quantity: line.quantity,
              movementType: movement.movementType,
              trigger: movement.trigger,
              tenantId: effectiveTenantId,
              warehouseId: whId,
              universalOrderId: row.id,
              note: `Order lifecycle ${receiveLifecycle}`,
              inventoryItemIdHint: mapping.inventoryItemId,
              damagedQuarantineFromStock:
                movement.movementType === 'RETURN_DAMAGED' ? !wasShipped : undefined,
            },
            tx,
          )
          if (warning || !result.ok) nextStockWarning = true
        }
      }

      const applied = {
        stockWarning: nextStockWarning,
        resolvedOrderWarehouseId,
      }
      stockWarning = applied.stockWarning

      let warehouseIdForOrder: string | null | undefined
      if (resolvedWarehouses.size === 1) {
        warehouseIdForOrder = [...resolvedWarehouses][0]
      } else if (resolvedWarehouses.size > 1) {
        warehouseIdForOrder = null
      } else if (applied.resolvedOrderWarehouseId) {
        warehouseIdForOrder = applied.resolvedOrderWarehouseId
      }

      await tx.universalOrder.update({
        where: { id: row.id },
        data: {
          stockWarning: applied.stockWarning,
          ...(warehouseIdForOrder !== undefined ? { warehouseId: warehouseIdForOrder } : {}),
        },
      })
    })
    return { stockWarning }
  }
}
