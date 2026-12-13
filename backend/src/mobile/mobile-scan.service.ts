import { Injectable } from '@nestjs/common'
import type { ScanAction, ScanResolveDto } from '@afterlead/shared'
import { MembershipRole } from '@prisma/client'

import { WAREHOUSE_FORBIDDEN_MESSAGE, type WarehouseScope } from '../inventory/warehouse-access.service'
import {
  excludeKitMarkerBarcodes,
  isKitMarkerBarcode,
} from '../inventory/kit-shopify-marker'
import { PrismaService } from '../prisma/prisma.service'
import { ScanResolveService } from '../scan/scan-resolve.service'

@Injectable()
export class MobileScanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scan: ScanResolveService,
  ) {}

  /**
   * Resolve unifié (order / lot / location / product / manifest).
   * Cible p95 &lt; 100 ms — lookups indexés, pas de joins lourds.
   */
  async resolve(args: {
    tenantId: string
    userId: string
    role: MembershipRole | null | undefined
    raw: string
    context?: string
    scope?: WarehouseScope
  }): Promise<ScanResolveDto> {
    const raw = args.raw.trim()
    if (!raw) {
      return { entityType: 'not_found', allowedActions: [], message: 'Scan vide' }
    }

    const scoped = args.scope && !args.scope.all ? args.scope.warehouseIds : null
    const locations = await this.prisma.warehouseLocation.findMany({
      where: {
        tenantId: args.tenantId,
        OR: [{ code: raw }, { barcode: raw }],
        active: true,
      },
      select: { id: true, code: true, barcode: true, warehouseId: true },
      take: 20,
    })
    const location = scoped ? locations.find((l) => scoped.includes(l.warehouseId)) : locations[0]
    if (!location && locations.length > 0) {
      return { entityType: 'forbidden', allowedActions: [], message: WAREHOUSE_FORBIDDEN_MESSAGE }
    }
    if (location) {
      return {
        entityType: 'location',
        id: location.id,
        label: location.code,
        allowedActions: ['putaway', 'move', 'count', 'open'],
        meta: { barcode: location.barcode },
      }
    }

    const variant = await this.prisma.variant.findFirst({
      where: {
        tenantId: args.tenantId,
        OR: [{ barcode: raw }, { sku: raw }],
      },
      select: {
        id: true,
        sku: true,
        barcode: true,
        productId: true,
        product: { select: { title: true } },
      },
    })
    if (variant) {
      return {
        entityType: 'variant',
        id: variant.id,
        label: variant.sku || variant.barcode || variant.id,
        allowedActions: ['pick', 'pack', 'count', 'open'],
        meta: {
          productId: variant.productId,
          title: variant.product.title,
          barcode: variant.barcode,
        },
      }
    }

    // Kit-state markers are never scannable product codes.
    const alias = isKitMarkerBarcode(raw)
      ? null
      : await this.prisma.variantBarcode.findFirst({
          where: excludeKitMarkerBarcodes({ tenantId: args.tenantId, value: raw }),
          select: {
            value: true,
            variant: {
              select: {
                id: true,
                sku: true,
                productId: true,
                product: { select: { title: true } },
              },
            },
          },
        })
    if (alias?.variant) {
      return {
        entityType: 'variant',
        id: alias.variant.id,
        label: alias.variant.sku || alias.value,
        allowedActions: ['pick', 'pack', 'count', 'open'],
        meta: {
          productId: alias.variant.productId,
          title: alias.variant.product.title,
          barcode: alias.value,
          viaAlias: true,
        },
      }
    }

    const ctx =
      args.context === 'pickup'
        ? 'manifest'
        : args.context === 'pack' ||
            args.context === 'manifest' ||
            args.context === 'returns' ||
            args.context === 'courier'
          ? args.context
          : 'default'

    const hit = await this.scan.resolve({
      tenantId: args.tenantId,
      userId: args.userId,
      role: args.role,
      raw,
      context: ctx as 'pack' | 'manifest' | 'returns' | 'courier' | 'default',
    })

    const actions: ScanAction[] = []
    if (hit.suggestedAction === 'pack') actions.push('pack')
    if (hit.suggestedAction === 'view_lot') actions.push('view_lot', 'pickup_scan')
    if (hit.suggestedAction === 'add_to_manifest' || hit.suggestedAction === 'add_lot_to_manifest') {
      actions.push('add_to_manifest', 'pickup_scan')
    }
    if (hit.suggestedAction === 'return_receive') actions.push('return_receive')
    if (hit.suggestedAction === 'open_drawer' || hit.kind === 'order') actions.push('open')
    if (hit.kind === 'lot') actions.push('attach_lot', 'view_lot')

    if (hit.kind === 'order' || hit.kind === 'cancelled') {
      if (scoped) {
        const pick = await this.prisma.pickTask.findFirst({
          where: { tenantId: args.tenantId, orderId: hit.orderId },
          orderBy: { createdAt: 'desc' },
          select: { warehouseId: true },
        })
        if (pick && !scoped.includes(pick.warehouseId)) {
          return { entityType: 'forbidden', allowedActions: [], message: WAREHOUSE_FORBIDDEN_MESSAGE }
        }
      }
      return {
        entityType: hit.kind === 'cancelled' ? 'cancelled' : 'order',
        id: hit.orderId,
        label: hit.externalNumber ?? hit.orderId,
        status: hit.status,
        allowedActions: actions.length ? actions : ['open'],
        message: hit.message,
        meta: { customerName: hit.customerName ?? null },
      }
    }
    if (hit.kind === 'lot' || hit.kind === 'revoked') {
      return {
        entityType: hit.kind === 'revoked' ? 'revoked' : 'lot',
        id: hit.lotId,
        label: hit.lotRef ?? hit.lotId,
        allowedActions: hit.kind === 'revoked' ? [] : actions,
        message: hit.message,
      }
    }
    if (hit.kind === 'manifest') {
      return {
        entityType: 'manifest',
        id: hit.manifestId,
        allowedActions: ['pickup_scan', 'open'],
        message: hit.message,
      }
    }
    if (hit.kind === 'forbidden') {
      return { entityType: 'forbidden', allowedActions: [], message: hit.message }
    }

    return {
      entityType: 'not_found',
      allowedActions: [],
      message: hit.message ?? 'Code inconnu',
    }
  }
}
