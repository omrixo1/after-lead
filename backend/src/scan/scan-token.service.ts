import { createHash, randomBytes } from 'crypto'

import { Injectable, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { OrderStatus } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

export type IssuedScanToken = {
  token: string
  url: string
  orderId: string
  tokenPrefix: string
}

@Injectable()
export class ScanTokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex')
  }

  appBaseUrl(): string {
    return (
      this.config.get<string>('PUBLIC_APP_URL')?.replace(/\/$/, '') ||
      this.config.get<string>('FRONTEND_URL')?.replace(/\/$/, '') ||
      'http://localhost:3003'
    )
  }

  shortUrl(rawToken: string): string {
    return `${this.appBaseUrl()}/s/${rawToken}`
  }

  /** Émet un token QR pour une commande (révoque l’actif précédent). */
  async issueForOrder(tenantId: string, orderId: string): Promise<IssuedScanToken> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')

    const raw = randomBytes(24).toString('base64url')
    const tokenHash = this.hashToken(raw)
    const tokenPrefix = raw.slice(0, 8)

    await this.prisma.$transaction(async (tx) => {
      await tx.orderScanToken.updateMany({
        where: { orderId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      await tx.orderScanToken.create({
        data: {
          tenantId,
          orderId,
          tokenHash,
          tokenPrefix,
        },
      })
    })

    return {
      token: raw,
      url: this.shortUrl(raw),
      orderId,
      tokenPrefix,
    }
  }

  /** Réémet (rotation à la réimpression). */
  async rotateForOrder(tenantId: string, orderId: string): Promise<IssuedScanToken> {
    return this.issueForOrder(tenantId, orderId)
  }

  async ensureActiveUrl(tenantId: string, orderId: string): Promise<IssuedScanToken> {
    const active = await this.prisma.orderScanToken.findFirst({
      where: { tenantId, orderId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    })
    if (!active) return this.issueForOrder(tenantId, orderId)
    // On ne peut pas reconstruire le raw — réémettre pour l’affichage.
    return this.issueForOrder(tenantId, orderId)
  }

  async resolveRawToken(raw: string): Promise<{
    tenantId: string
    orderId: string
    status: OrderStatus
    cancelled: boolean
  } | null> {
    const tokenHash = this.hashToken(raw.trim())
    const row = await this.prisma.orderScanToken.findFirst({
      where: { tokenHash, revokedAt: null },
      include: {
        order: { select: { id: true, tenantId: true, status: true, cancelled: true } },
      },
    })
    if (!row) return null
    return {
      tenantId: row.order.tenantId,
      orderId: row.order.id,
      status: row.order.status,
      cancelled: row.order.cancelled || row.order.status === OrderStatus.CANCELLED,
    }
  }

  /** Code128 payload stable (ref commande) — carriers. */
  code128Value(order: {
    id: string
    externalNumber: string | null
  }): string {
    const ref = order.externalNumber?.replace(/^#+/, '').trim()
    return ref || order.id.slice(0, 12).toUpperCase()
  }
}
