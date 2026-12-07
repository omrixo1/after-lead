import { Injectable, Logger } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'

import {
  formatTnPhoneDisplay,
  normalizeTnPhone,
  phoneSearchDigits,
} from '../apps/core/normalized-order'
import { ORDER_STATUS_LABEL_FR } from '../apps/core/order-status'
import { apiMessage, type ApiMessageFields } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { ScanCodeResolver } from '../scan/scan-code-resolver.service'
import { isStaleLabelRead } from '../shipping/label-barcode'
import { ScanTokenService } from '../scan/scan-token.service'
import { buildLookupGuidance, type LookupGuidance } from './order-lookup.guidance'
import { OrdersService } from './orders.service'
import { buildShipmentTimeline } from './shipment-timeline'
import { labelCodeConditions } from '../shipping/label-barcode'

export type OrderLookupResult =
  | ({
      kind: 'not_found'
      code: string
    } & ApiMessageFields)
  | {
      kind: 'found'
      code: string
      message: string
      guidance: LookupGuidance
      revokedToken: boolean
      /** The label scanned is an older version of the one the order needs now (« Étiquette périmée »). */
      labelStale: boolean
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
    allowedBoutiqueIds?: string[]
  }): Promise<OrderLookupResult> {
    const code = args.code.trim()
    const notFound = (otherWorkspace = false): OrderLookupResult => ({
      kind: 'not_found',
      code,
      ...apiMessage(otherWorkspace ? 'scan.otherWorkspace' : 'lookup.notRecognized'),
    })

    if (!code) {
      await this.audit(args, code, null)
      return notFound()
    }

    const resolved = await this.resolveOrderId(args.tenantId, code, args.allowedBoutiqueIds)
    await this.audit(args, code, resolved.orderId)

    if (!resolved.orderId) return notFound(resolved.otherWorkspace)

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
          reasonCode: true,
          reasonParams: true,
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

    const shipmentEvents = buildShipmentTimeline(detail, manifest)

    const paymentStatus = this.paymentStatusLabel(detail)

    return {
      kind: 'found',
      code,
      message: guidance.title,
      guidance,
      revokedToken: resolved.revokedToken,
      labelStale: Boolean(resolved.labelStale),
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
    // COD uniquement.
    if (detail.status === OrderStatus.PAID) return 'Encaissement reçu du livreur'
    if (detail.status === OrderStatus.DELIVERED) return 'COD encaissé à la livraison'
    return 'COD — à encaisser à la livraison'
  }

  private codes: ScanCodeResolver | null = null
  private codeResolver(): ScanCodeResolver {
    return (this.codes ??= new ScanCodeResolver(this.prisma, this.tokens))
  }

  private async resolveOrderId(
    tenantId: string,
    code: string,
    allowedBoutiqueIds?: string[],
  ): Promise<{ orderId: string | null; revokedToken: boolean; otherWorkspace?: boolean; labelStale?: boolean }> {
    // Barcode, tracking number, QR link and #reference: the shared reader (same as every other scan screen).
    const resolved = await this.codeResolver().findOrder(
      tenantId,
      code,
      { status: true, labelPrintedAt: true, labelPrecreatedAt: true, labelVersion: true },
      { extraOr: (c) => [{ externalNumber: `#${c}` }] },
    )
    if (resolved.state === 'found') {
      return {
        orderId: resolved.order.id,
        revokedToken: resolved.revoked,
        labelStale: isStaleLabelRead(resolved.order, resolved.read),
      }
    }
    if (resolved.state === 'other_workspace') return { orderId: null, revokedToken: false, otherWorkspace: true }
    // A link is never a phone number or a reference.
    if (resolved.isLink) return { orderId: null, revokedToken: false }

    // Plain code with no match: a customer phone number pasted as is.
    const byPhone = await this.findOrderByRefOrPhone(tenantId, code, allowedBoutiqueIds)
    if (byPhone) return { orderId: byPhone, revokedToken: false }

    return { orderId: null, revokedToken: false }
  }

  private async findOrderByRefOrPhone(
    tenantId: string,
    q: string,
    allowedBoutiqueIds?: string[],
  ): Promise<string | null> {
    const cleaned = q.replace(/^#+/, '').trim()
    if (!cleaned) return null
    const boutiqueFilter = allowedBoutiqueIds ? { boutiqueId: { in: allowedBoutiqueIds } } : {}

    const byExt = await this.prisma.order.findFirst({
      where: {
        tenantId,
        ...boutiqueFilter,
        OR: [{ externalNumber: `#${cleaned}` }, ...labelCodeConditions(cleaned)],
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
        ...boutiqueFilter,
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
