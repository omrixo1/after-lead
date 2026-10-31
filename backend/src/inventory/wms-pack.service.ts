import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { OrderStatus, PackVerificationStatus } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { WmsService } from './wms.service'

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
  ) {}

  async assertPackAllowed(tenantId: string, orderId: string) {
    const s = await this.inventorySettings.getSettings(tenantId)
    if (!s.wmsEnabled || !s.wmsPackVerify) return
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
    })
    if (!v || v.status !== PackVerificationStatus.PASSED) {
      throw new BadRequestException(
        'Vérification colisage requise (scannez tous les articles) avant Prêt à expédier',
      )
    }
  }

  async startOrGet(tenantId: string, orderId: string, actorUserId?: string) {
    const s = await this.inventorySettings.getSettings(tenantId)
    if (!s.wmsEnabled) {
      throw new BadRequestException('Activez le WMS pour la vérification colisage')
    }
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    if (
      order.status !== OrderStatus.PACKING &&
      order.status !== OrderStatus.READY_TO_SHIP &&
      order.status !== OrderStatus.CONFIRMED
    ) {
      throw new BadRequestException(`Statut ${order.status} non éligible au colisage`)
    }

    const existing = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
      include: { lines: true },
    })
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
    if (!demand.size) throw new BadRequestException('Aucune ligne physique à vérifier')

    const created = await this.prisma.packVerification.create({
      data: {
        tenantId,
        orderId,
        status: PackVerificationStatus.OPEN,
        actorUserId: actorUserId ?? null,
        lines: {
          create: [...demand.entries()].map(([variantId, qtyExpected]) => ({
            variantId,
            qtyExpected,
          })),
        },
      },
      include: { lines: true },
    })
    return this.enrich(created)
  }

  async get(tenantId: string, orderId: string) {
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
      include: { lines: true },
    })
    if (!v) throw new NotFoundException('Vérification introuvable')
    return this.enrich(v)
  }

  async scan(
    tenantId: string,
    orderId: string,
    raw: string,
    actorUserId?: string,
  ) {
    const v = await this.startOrGet(tenantId, orderId, actorUserId)
    if (v.status === PackVerificationStatus.PASSED) {
      throw new BadRequestException('Vérification déjà validée')
    }
    if (v.status === PackVerificationStatus.FAILED) {
      throw new BadRequestException('Vérification en échec — réinitialisez')
    }
    const variant = await this.wms.resolveBarcode(tenantId, raw)
    if (!variant) throw new BadRequestException('Code-barres inconnu')
    const line = v.lines.find((l) => l.variantId === variant.id)
    if (!line) {
      throw new BadRequestException(
        `Article « ${variant.title} » n’appartient pas à cette commande`,
      )
    }
    if (line.qtyScanned >= line.qtyExpected) {
      throw new BadRequestException('Quantité déjà complète pour cet article')
    }
    await this.prisma.packVerificationLine.update({
      where: { id: line.id },
      data: { qtyScanned: line.qtyScanned + 1 },
    })
    if (actorUserId) {
      await this.prisma.packVerification.update({
        where: { id: v.id },
        data: { actorUserId },
      })
    }
    return this.get(tenantId, orderId)
  }

  /**
   * Clôture : PASSED si toutes les lignes matchent, sinon FAILED.
   * Ne transitionne pas le statut commande (markPacked / UI le fait après).
   */
  async complete(tenantId: string, orderId: string, actorUserId?: string) {
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
      include: { lines: true },
    })
    if (!v) throw new NotFoundException('Vérification introuvable')
    if (v.status === PackVerificationStatus.PASSED) return this.enrich(v)

    const ok = v.lines.every((l) => l.qtyScanned === l.qtyExpected)
    const over = v.lines.some((l) => l.qtyScanned > l.qtyExpected)
    const status =
      ok && !over ? PackVerificationStatus.PASSED : PackVerificationStatus.FAILED

    const updated = await this.prisma.packVerification.update({
      where: { id: v.id },
      data: {
        status,
        completedAt: new Date(),
        actorUserId: actorUserId ?? v.actorUserId,
      },
      include: { lines: true },
    })
    return this.enrich(updated)
  }

  async reset(tenantId: string, orderId: string) {
    const v = await this.prisma.packVerification.findUnique({
      where: { tenantId_orderId: { tenantId, orderId } },
      include: { lines: true },
    })
    if (!v) throw new NotFoundException('Vérification introuvable')
    await this.prisma.packVerificationLine.updateMany({
      where: { verificationId: v.id },
      data: { qtyScanned: 0 },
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
      }>
    },
  ) {
    const variants = await this.prisma.variant.findMany({
      where: { id: { in: v.lines.map((l) => l.variantId) } },
      select: { id: true, title: true, sku: true, barcode: true },
    })
    const map = new Map(variants.map((x) => [x.id, x]))
    const allDone = v.lines.every((l) => l.qtyScanned >= l.qtyExpected)
    return {
      ...v,
      allDone,
      lines: v.lines.map((l) => ({
        ...l,
        variant: map.get(l.variantId) ?? null,
      })),
    }
  }
}
