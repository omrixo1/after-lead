import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { OrderStatus, ShipmentLotStatus, ShippingManifestStatus } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { isApiCarrierKey, trackingValidForCarrier } from './carrier-tracking'
import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentLotsService, tunisDay } from './shipment-lots.service'

/**
 * The lot as a manifest: parcels sent from « Expédier » land in today's lot of their livreur, the lot has ONE
 * manifest (its document, QR and PDF) that always lists exactly its parcels, and « Remis au livreur » on the lot moves
 * all of them to « En livraison ». Parcels missing at pickup are taken out first: they stay « Prêt à expédier » and go
 * into the next lot of their livreur.
 */
@Injectable()
export class LotHandoverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lots: ShipmentLotsService,
    private readonly manifests: ManifestShippingService,
  ) {}

  /**
   * A send reached the carrier: these parcels go into the livreur's lot for that send day (and onto its manifest).
   * `sentAt` defaults to now (today's lot); orphan repair passes the original sync time so late parcels keep their day.
   */
  async attachSent(
    tenantId: string,
    args: {
      carrierAccountId: string
      orderIds: string[]
      scanBatchId?: string | null
      createdById?: string | null
      warehouseId?: string | null
      /** When the parcels were actually sent (Tunis day of the lot). */
      sentAt?: Date | null
    },
  ): Promise<{ id: string; code: string; lotId: string; lotRef: string } | null> {
    const orderIds = [...new Set(args.orderIds)]
    if (!orderIds.length) return null
    const account = await this.prisma.carrierAccount.findFirst({
      where: { id: args.carrierAccountId, tenantId },
      select: { carrierKey: true },
    })
    // API carriers: never put an AL… / empty tracking onto a manifest.
    let attachIds = orderIds
    if (account && isApiCarrierKey(account.carrierKey)) {
      const rows = await this.prisma.order.findMany({
        where: { tenantId, id: { in: orderIds } },
        select: { id: true, trackingNumber: true },
      })
      attachIds = rows
        .filter((r) => trackingValidForCarrier(account.carrierKey, r.trackingNumber))
        .map((r) => r.id)
      if (!attachIds.length) {
        throw new BadRequestException(apiMessage('shipping.apiCarrierNeedsNid'))
      }
    }
    const day = tunisDay(args.sentAt ?? new Date())
    const lot = await this.lots.ensureLotForDay(tenantId, args.carrierAccountId, day, args.createdById, {
      warehouseId: args.warehouseId ?? null,
    })
    await this.lots.attach(tenantId, args.createdById ?? null, lot.id, attachIds)
    const manifest = await this.syncManifest(tenantId, lot.id, {
      scanBatchId: args.scanBatchId,
      createdById: args.createdById,
    })
    return manifest ? { ...manifest, lotId: lot.id, lotRef: lot.ref } : null
  }

  /**
   * The lot's manifest: created with the first parcel, then kept equal to the lot's parcels (parcels added, taken out,
   * or moved from an older open manifest). A manifest already handed over is never touched.
   */
  async syncManifest(
    tenantId: string,
    lotId: string,
    ctx?: { scanBatchId?: string | null; createdById?: string | null },
  ): Promise<{ id: string; code: string } | null> {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      select: {
        id: true,
        ref: true,
        carrierAccountId: true,
        warehouseId: true,
        manifestId: true,
        orders: { select: { id: true, warehouseId: true } },
      },
    })
    if (!lot?.carrierAccountId) return null
    let manifest: { id: string; code: string; locked: boolean; status: ShippingManifestStatus } | null = lot.manifestId
      ? await this.prisma.shippingManifest.findFirst({
          where: { id: lot.manifestId, tenantId },
          select: { id: true, code: true, locked: true, status: true },
        })
      : null
    if (manifest && (manifest.locked || manifest.status !== ShippingManifestStatus.OPEN)) return manifest
    if (!manifest) {
      if (!lot.orders.length) return null
      // The manifest belongs to the warehouse the parcels leave from (the most frequent one when they are mixed).
      const tally = new Map<string, number>()
      for (const o of lot.orders) if (o.warehouseId) tally.set(o.warehouseId, (tally.get(o.warehouseId) ?? 0) + 1)
      const warehouseId = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? lot.warehouseId
      const created = await this.manifests.createLotManifest(tenantId, {
        carrierAccountId: lot.carrierAccountId,
        scanBatchId: ctx?.scanBatchId,
        createdById: ctx?.createdById,
        warehouseId,
        code: lot.ref.startsWith('MAN-') ? lot.ref : null,
      })
      await this.prisma.shipmentLot.update({ where: { id: lot.id }, data: { manifestId: created.id } })
      manifest = { ...created, locked: false, status: ShippingManifestStatus.OPEN }
    }
    const ids = lot.orders.map((o) => o.id)
    await this.prisma.$transaction([
      // The parcels of the lot are on its manifest and on no other open one.
      this.prisma.shippingManifestItem.deleteMany({
        where: { orderId: { in: ids }, manifestId: { not: manifest.id }, manifest: { tenantId, locked: false, status: ShippingManifestStatus.OPEN } },
      }),
      this.prisma.shippingManifestItem.deleteMany({ where: { manifestId: manifest.id, orderId: { notIn: ids } } }),
      this.prisma.shippingManifestItem.createMany({
        data: ids.map((orderId) => ({ manifestId: manifest!.id, orderId, scannedById: ctx?.createdById ?? null })),
        skipDuplicates: true,
      }),
    ])
    return { id: manifest.id, code: manifest.code }
  }

  /** The manifest to print for a lot (kept in sync first). */
  async manifestOf(tenantId: string, lotId: string): Promise<{ manifestId: string; code: string }> {
    await this.assertLot(tenantId, lotId)
    const manifest = await this.syncManifest(tenantId, lotId)
    if (!manifest) throw new BadRequestException(apiMessage('shipping.lotEmpty'))
    return { manifestId: manifest.id, code: manifest.code }
  }

  private async assertLot(tenantId: string, lotId: string) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      select: { id: true, ref: true, status: true, carrierAccountId: true, manifestId: true },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    return lot
  }

  /**
   * « Remis au livreur »: the courier picked the lot up → every parcel moves to « En livraison ». All or nothing per
   * parcel: the ones that cannot move are reported and the lot stays open.
   */
  async handOver(tenantId: string, actorUserId: string, lotId: string) {
    const lot = await this.assertLot(tenantId, lotId)
    if (lot.status !== ShipmentLotStatus.OPEN && lot.status !== ShipmentLotStatus.CLOSED) {
      throw new BadRequestException(apiMessage('shipping.lotInvalidHandoverStatus'))
    }
    const manifest = await this.syncManifest(tenantId, lotId, { createdById: actorUserId })
    if (!manifest) throw new BadRequestException(apiMessage('shipping.lotEmpty'))
    const count = await this.prisma.order.count({
      where: { tenantId, lotId, status: OrderStatus.READY_TO_SHIP, cancelled: false },
    })
    const result = await this.manifests.validatePickup(tenantId, manifest.id, actorUserId)
    await this.lots.audit(tenantId, actorUserId, 'lot.handed_over', lotId, {
      manifestId: manifest.id,
      validated: result.validated,
      parcels: count,
    })
    return {
      validated: result.validated,
      handedOver: result.validated ? count : 0,
      failed: result.results.filter((r) => !r.ok),
    }
  }

  /**
   * Parcels missing at pickup leave the lot: they stay « Prêt à expédier » and go into the next lot of their livreur
   * (a new lot of the day when this one is the only one open).
   */
  async removeParcels(tenantId: string, actorUserId: string, lotId: string, orderIds: string[]) {
    const lot = await this.assertLot(tenantId, lotId)
    if (lot.status !== ShipmentLotStatus.OPEN && lot.status !== ShipmentLotStatus.CLOSED) {
      throw new BadRequestException(apiMessage('shipping.lotNoLongerOpen'))
    }
    if (!lot.carrierAccountId) throw new BadRequestException(apiMessage('shipping.lotNotFound'))
    const ids = [...new Set(orderIds)]
    const inLot = await this.prisma.order.findMany({
      where: { tenantId, lotId, id: { in: ids } },
      select: { id: true },
    })
    if (inLot.length !== ids.length || !ids.length) throw new NotFoundException(apiMessage('shipping.orderNotInLot'))
    const next = await this.lots.ensureTodayLot(tenantId, lot.carrierAccountId, actorUserId, { excludeLotIds: [lot.id] })
    await this.lots.attach(tenantId, actorUserId, next.id, ids)
    await this.lots.audit(tenantId, actorUserId, 'lot.remove', lot.id, { orderIds: ids, movedTo: next.ref })
    await this.syncManifest(tenantId, lot.id, { createdById: actorUserId })
    await this.syncManifest(tenantId, next.id, { createdById: actorUserId })
    return { moved: ids.length, lotId: next.id, lotRef: next.ref }
  }
}
