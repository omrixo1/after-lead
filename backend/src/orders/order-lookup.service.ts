import { Injectable, Logger } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'

import {
  formatTnPhoneDisplay,
  normalizeTnPhone,
  phoneSearchDigits,
} from '../apps/core/normalized-order'
import { ORDER_STATUS_LABEL_FR } from '../apps/core/order-status'
import { PrismaService } from '../prisma/prisma.service'
import { parseScanRaw } from '../scan/parse-scan-raw'
import { ScanTokenService } from '../scan/scan-token.service'
import { buildLookupGuidance, type LookupGuidance } from './order-lookup.guidance'
import { OrdersService } from './orders.service'

export type OrderLookupResult =
  | {
      kind: 'not_found'
      code: string
      message: string
    }
  | {
      kind: 'found'
      code: string
      message: string
      guidance: LookupGuidance
      revokedToken: boolean
      order: Record<string, unknown>
    }

@Injectable()
export class OrderLookupService {
  private readonly logger = new Logger(OrderLookupService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: ScanTokenService,
    private readonly orders: OrdersService,
  ) {}

  /**
   * Identification lecture seule — tenant-scopée, auditée `order.lookup`.
   * Autre tenant / inconnu → même « Colis non reconnu » (pas de fuite).
   */
  async lookup(args: {
    tenantId: string
    actorUserId: string
    actorEmail?: string | null
    code: string
    path?: string
  }): Promise<OrderLookupResult> {
    const code = args.code.trim()
    const notFound = (): OrderLookupResult => ({
      kind: 'not_found',
      code,
      message: 'Colis non reconnu',
    })

    if (!code) {
      await this.audit(args, code, null)
      return notFound()
    }

    const resolved = await this.resolveOrderId(args.tenantId, code)
    await this.audit(args, code, resolved.orderId)

    if (!resolved.orderId) return notFound()

    let detail: Awaited<ReturnType<OrdersService['getById']>>
    try {
      detail = await this.orders.getById(args.tenantId, resolved.orderId)
    } catch {
      return notFound()
    }

    const [manifestItem, movements] = await Promise.all([
      this.prisma.shippingManifestItem.findFirst({
        where: { orderId: resolved.orderId, manifest: { tenantId: args.tenantId } },
        orderBy: { scannedAt: 'desc' },
        select: {
          scannedAt: true,
          manifest: {
            select: {
              id: true,
              code: true,
              status: true,
              createdAt: true,
              closedAt: true,
              validatedAt: true,
              courierLabel: true,
              courierUserId: true,
            },
          },
        },
      }),
      this.prisma.inventoryMovement.findMany({
        where: { tenantId: args.tenantId, orderId: resolved.orderId },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          type: true,
          qty: true,
          reason: true,
          actorUserId: true,
          createdAt: true,
          warehouse: { select: { id: true, name: true, code: true } },
          variant: { select: { id: true, sku: true, title: true } },
        },
      }),
    ])

    const actorUsers = await this.loadActorNames([
      ...(detail.statusHistory ?? []).map((h) => h.actorUserId),
      ...movements.map((m) => m.actorUserId),
      manifestItem?.manifest.courierUserId ?? null,
    ])

    let courierName: string | null = null
    if (manifestItem?.manifest.courierUserId) {
      courierName = actorUsers.get(manifestItem.manifest.courierUserId) ?? null
    }
    const courierLabel =
      manifestItem?.manifest.courierLabel?.trim() || courierName || null

    const manifest = manifestItem
      ? {
          id: manifestItem.manifest.id,
          code: manifestItem.manifest.code,
          status: manifestItem.manifest.status,
          createdAt: manifestItem.manifest.createdAt.toISOString(),
          closedAt: manifestItem.manifest.closedAt?.toISOString() ?? null,
          validatedAt: manifestItem.manifest.validatedAt?.toISOString() ?? null,
          scannedAt: manifestItem.scannedAt.toISOString(),
          courierLabel,
        }
      : null

    const shippedAt =
      detail.shipmentSyncedAt ??
      detail.statusHistory?.find((h) => h.toStatus === OrderStatus.SHIPPED)?.createdAt ??
      null

    const guidance = buildLookupGuidance({
      status: detail.status as OrderStatus,
      cancelled: Boolean(detail.cancelled),
      revokedToken: resolved.revokedToken,
      shippedAt,
      manifest: manifest
        ? { code: manifest.code, status: manifest.status, courierLabel }
        : null,
    })

    const statusHistory = (detail.statusHistory ?? []).map((h) => ({
      ...h,
      actorName: h.actorUserId ? actorUsers.get(h.actorUserId) ?? null : null,
      fromStatusLabel: h.fromStatus
        ? ORDER_STATUS_LABEL_FR[h.fromStatus as OrderStatus] ?? h.fromStatus
        : null,
      toStatusLabel: ORDER_STATUS_LABEL_FR[h.toStatus as OrderStatus] ?? h.toStatus,
    }))

    const stockMovements = movements.map((m) => ({
      id: m.id,
      type: m.type,
      qty: m.qty,
      reason: m.reason,
      actorUserId: m.actorUserId,
      actorName: m.actorUserId ? actorUsers.get(m.actorUserId) ?? null : null,
      createdAt: m.createdAt.toISOString(),
      warehouse: m.warehouse,
      variant: m.variant,
    }))

    const shipmentEvents = this.buildShipmentEvents(detail, manifest)

    const paymentStatus = this.paymentStatusLabel(detail)

    return {
      kind: 'found',
      code,
      message: guidance.title,
      guidance,
      revokedToken: resolved.revokedToken,
      order: {
        ...detail,
        statusLabel: ORDER_STATUS_LABEL_FR[detail.status as OrderStatus] ?? detail.status,
        paymentStatus,
        statusHistory,
        stockMovements,
        manifest,
        shipmentEvents,
        // Pas de transitions actionnables dans le lookup.
        allowedNextStatuses: [],
      },
    }
  }

  private paymentStatusLabel(detail: {
    isCod?: boolean
    paymentMethod?: string | null
    status?: string
  }): string {
    if (detail.status === OrderStatus.PAID || detail.status === OrderStatus.DELIVERED) {
      if (detail.isCod) return 'COD encaissé / livré'
      return detail.paymentMethod?.trim() || 'Payée'
    }
    if (detail.isCod) return 'COD — à encaisser à la livraison'
    return detail.paymentMethod?.trim() || 'Non COD'
  }

  private buildShipmentEvents(
    detail: {
      statusHistory?: Array<{
        toStatus: string
        fromStatus?: string | null
        createdAt: string
        reason?: string | null
      }>
      carrier?: string | null
      trackingNumber?: string | null
      carrierStatusRaw?: string | null
      carrierUpdatedAt?: string | null
      shipmentSyncedAt?: string | null
      labelPrintedAt?: string | null
      printCount?: number
    },
    manifest: { code: string; scannedAt: string; status: string } | null,
  ) {
    const events: Array<{ at: string; label: string; detail?: string | null }> = []
    if (detail.labelPrintedAt) {
      events.push({
        at: detail.labelPrintedAt,
        label: 'Étiquette imprimée',
        detail: detail.printCount ? `${detail.printCount} impression(s)` : null,
      })
    }
    if (manifest) {
      events.push({
        at: manifest.scannedAt,
        label: `Ajoutée au manifeste #${manifest.code}`,
        detail: manifest.status,
      })
    }
    if (detail.shipmentSyncedAt) {
      events.push({
        at: detail.shipmentSyncedAt,
        label: 'Expédition synchronisée',
        detail: detail.trackingNumber ? `Tracking ${detail.trackingNumber}` : null,
      })
    }
    if (detail.carrierStatusRaw && detail.carrierUpdatedAt) {
      events.push({
        at: detail.carrierUpdatedAt,
        label: 'Statut transporteur',
        detail: detail.carrierStatusRaw,
      })
    }
    for (const h of detail.statusHistory ?? []) {
      if (
        h.toStatus === OrderStatus.SHIPPED ||
        h.toStatus === OrderStatus.OUT_FOR_DELIVERY ||
        h.toStatus === OrderStatus.DELIVERED ||
        h.toStatus === OrderStatus.RETURN_IN_TRANSIT ||
        h.toStatus === OrderStatus.RETURNED ||
        h.toStatus === OrderStatus.DELIVERY_FAILED
      ) {
        events.push({
          at: h.createdAt,
          label: ORDER_STATUS_LABEL_FR[h.toStatus as OrderStatus] ?? h.toStatus,
          detail: h.reason,
        })
      }
    }
    events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    return events
  }

  private async resolveOrderId(
    tenantId: string,
    code: string,
  ): Promise<{ orderId: string | null; revokedToken: boolean }> {
    const parsed = parseScanRaw(code)

    if (parsed.orderToken) {
      const hit = await this.tokens.lookupToken(parsed.orderToken)
      if (hit.state === 'revoked') {
        if (hit.tenantId !== tenantId) return { orderId: null, revokedToken: false }
        return { orderId: hit.orderId, revokedToken: true }
      }
      if (hit.state === 'active') {
        if (hit.tenantId !== tenantId) return { orderId: null, revokedToken: false }
        return { orderId: hit.orderId, revokedToken: false }
      }
    }

    if (parsed.lookup) {
      const byRef = await this.findOrderByRefOrPhone(tenantId, parsed.lookup)
      if (byRef) return { orderId: byRef, revokedToken: false }
    }

    // Code brut sans parse lookup (ex. téléphone collé tel quel)
    const byPhone = await this.findOrderByRefOrPhone(tenantId, code)
    if (byPhone) return { orderId: byPhone, revokedToken: false }

    return { orderId: null, revokedToken: false }
  }

  private async findOrderByRefOrPhone(tenantId: string, q: string): Promise<string | null> {
    const cleaned = q.replace(/^#+/, '').trim()
    if (!cleaned) return null

    const byExt = await this.prisma.order.findFirst({
      where: {
        tenantId,
        OR: [
          { externalNumber: cleaned },
          { externalNumber: `#${cleaned}` },
          { id: cleaned },
          { trackingNumber: cleaned },
        ],
      },
      select: { id: true },
    })
    if (byExt) return byExt.id

    const digits = phoneSearchDigits(cleaned)
    if (!digits || digits.length < 8) return null

    const phoneVariants = new Set<string>()
    phoneVariants.add(digits)
    phoneVariants.add(normalizeTnPhone(cleaned))
    if (digits.length === 8) phoneVariants.add(`+216${digits}`)
    if (digits.startsWith('216') && digits.length >= 11) {
      phoneVariants.add(`+${digits}`)
      phoneVariants.add(digits.slice(-8))
    }
    const variants = [...phoneVariants].filter(Boolean)
    if (variants.length === 0) return null

    const byPhone = await this.prisma.order.findFirst({
      where: {
        tenantId,
        OR: variants.map((p) => ({ customerPhone: { contains: p } })),
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    })
    return byPhone?.id ?? null
  }

  private async loadActorNames(ids: Array<string | null | undefined>) {
    const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))]
    const map = new Map<string, string>()
    if (unique.length === 0) return map
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true, email: true },
    })
    for (const u of users) {
      map.set(u.id, u.fullName?.trim() || u.email || u.id.slice(0, 8))
    }
    return map
  }

  private async audit(
    args: {
      tenantId: string
      actorUserId: string
      actorEmail?: string | null
      path?: string
    },
    code: string,
    orderId: string | null,
  ) {
    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId: args.tenantId,
          userId: args.actorUserId,
          actorUserId: args.actorUserId,
          userEmail: args.actorEmail ?? undefined,
          action: 'order.lookup',
          description: orderId ? 'Identification colis' : 'Colis non reconnu',
          method: 'GET',
          path: args.path ?? '/orders/lookup',
          entityType: orderId ? 'Order' : undefined,
          entityId: orderId ?? undefined,
          targetType: orderId ? 'Order' : undefined,
          targetId: orderId ?? undefined,
          metadata: {
            code: code.slice(0, 120),
            found: Boolean(orderId),
          },
        },
      })
    } catch (e) {
      this.logger.warn(`audit order.lookup failed: ${e instanceof Error ? e.message : e}`)
    }
  }
}

/** Exposé pour tests / UI — display téléphone. */
export function lookupDisplayPhone(e164: string) {
  return formatTnPhoneDisplay(e164)
}
