import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { createHash, randomBytes } from 'crypto'
import { OrderStatus, ShippingManifestStatus } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { ScanTokenService } from './scan-token.service'

@Injectable()
export class ManifestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: ScanTokenService,
  ) {}

  async list(tenantId: string) {
    return this.prisma.shippingManifest.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        _count: { select: { items: true } },
      },
    })
  }

  async create(tenantId: string, opts?: { courierUserId?: string; note?: string }) {
    const code = `M-${Date.now().toString(36).toUpperCase()}`
    const scanRaw = randomBytes(18).toString('base64url')
    return this.prisma.shippingManifest.create({
      data: {
        tenantId,
        code,
        note: opts?.note ?? null,
        courierUserId: opts?.courierUserId ?? null,
        scanTokenHash: this.tokens.hashToken(scanRaw),
      },
    })
  }

  async get(tenantId: string, id: string) {
    const m = await this.prisma.shippingManifest.findFirst({
      where: { id, tenantId },
      include: {
        items: {
          include: {
            order: {
              select: {
                id: true,
                externalNumber: true,
                status: true,
                customerName: true,
                customerPhone: true,
                total: true,
                currency: true,
                shippingAddress: true,
                shippingCity: true,
                shippingGov: true,
              },
            },
          },
          orderBy: { scannedAt: 'asc' },
        },
      },
    })
    if (!m) throw new NotFoundException('Bordereau de remise introuvable')
    return m
  }

  /**
   * Ajoute une commande au manifeste (scan).
   * Doublon → ConflictException ; mauvais statut → BadRequest.
   */
  async addOrder(args: {
    tenantId: string
    manifestId: string
    orderId: string
    scannedById?: string
  }) {
    const manifest = await this.prisma.shippingManifest.findFirst({
      where: { id: args.manifestId, tenantId: args.tenantId },
    })
    if (!manifest) throw new NotFoundException('Bordereau de remise introuvable')
    if (manifest.status !== ShippingManifestStatus.OPEN) {
      throw new BadRequestException('Bordereau de remise fermé')
    }

    const order = await this.prisma.order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
      select: { id: true, status: true, cancelled: true, externalNumber: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    if (order.cancelled || order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Commande annulée — ne pas charger')
    }
    const okStatuses: OrderStatus[] = [
      OrderStatus.READY_TO_SHIP,
      OrderStatus.SHIPPED,
      OrderStatus.PACKING,
    ]
    if (!okStatuses.includes(order.status)) {
      throw new BadRequestException(`Statut ${order.status} non chargeable`)
    }

    const dup = await this.prisma.shippingManifestItem.findUnique({
      where: {
        manifestId_orderId: { manifestId: args.manifestId, orderId: args.orderId },
      },
    })
    if (dup) {
      throw new ConflictException('Déjà scannée sur ce bordereau de remise')
    }

    const item = await this.prisma.shippingManifestItem.create({
      data: {
        manifestId: args.manifestId,
        orderId: args.orderId,
        scannedById: args.scannedById ?? null,
      },
    })
    return {
      ok: true as const,
      item,
      externalNumber: order.externalNumber,
      count: await this.prisma.shippingManifestItem.count({
        where: { manifestId: args.manifestId },
      }),
    }
  }

  async issueManifestQr(tenantId: string, manifestId: string) {
    const m = await this.get(tenantId, manifestId)
    const raw = randomBytes(18).toString('base64url')
    await this.prisma.shippingManifest.update({
      where: { id: m.id },
      data: { scanTokenHash: this.tokens.hashToken(raw) },
    })
    return {
      token: raw,
      url: this.tokens.shortUrl(`m_${raw}`),
      code: m.code,
    }
  }

  /** Accès livreur léger : hash stocké, URL /courier/m/{token}. */
  async issueCourierAccess(tenantId: string, manifestId: string, courierUserId?: string) {
    const raw = randomBytes(24).toString('base64url')
    const hash = createHash('sha256').update(raw).digest('hex')
    await this.prisma.shippingManifest.update({
      where: { id: manifestId },
      data: {
        courierAccessHash: hash,
        ...(courierUserId ? { courierUserId } : {}),
      },
    })
    return {
      token: raw,
      url: `${this.tokens.appBaseUrl()}/courier/m/${raw}`,
    }
  }
}
