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

  /**
   * URL publique de l’app marchand pour les QR (/s/{token}).
   * Jamais localhost — un téléphone doit pouvoir ouvrir le lien.
   */
  appBaseUrl(): string {
    const candidates = [
      this.config.get<string>('PUBLIC_APP_URL'),
      this.config.get<string>('FRONTEND_PUBLIC_URL'),
      this.config.get<string>('FRONTEND_URL'),
    ]
    for (const c of candidates) {
      const base = c?.trim().replace(/\/$/, '')
      if (!base) continue
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(base)) continue
      return base
    }
    return 'https://app.afterlead.io'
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
    // Le secret brut n’est pas stocké (hash seul) : un QR imprimable exige un nouveau token.
    // S’il n’y en a pas, ou s’il est révoqué, on en émet un. On en émet aussi à chaque
    // impression réussie pour que le SVG contienne une URL scannable.
    if (!active) return this.issueForOrder(tenantId, orderId)
    return this.issueForOrder(tenantId, orderId)
  }

  /**
   * Expéditions sans token actif (révoqué ou absent) : en émet un.
   * Ne tourne pas les tokens déjà actifs.
   */
  async repairMissingTokens(): Promise<{ checked: number; issued: number }> {
    const orders = await this.prisma.order.findMany({
      where: { shipmentSyncedAt: { not: null } },
      select: { id: true, tenantId: true },
    })
    let issued = 0
    for (const order of orders) {
      const active = await this.prisma.orderScanToken.findFirst({
        where: { tenantId: order.tenantId, orderId: order.id, revokedAt: null },
        select: { id: true },
      })
      if (active) continue
      await this.issueForOrder(order.tenantId, order.id)
      issued += 1
    }
    return { checked: orders.length, issued }
  }

  async resolveRawToken(raw: string): Promise<{
    tenantId: string
    orderId: string
    status: OrderStatus
    cancelled: boolean
  } | null> {
    const hit = await this.lookupToken(raw)
    if (hit.state !== 'active') return null
    return {
      tenantId: hit.tenantId,
      orderId: hit.orderId,
      status: hit.status,
      cancelled: hit.cancelled,
    }
  }

  /**
   * Lookup QR token incluant les révoqués (réimpression).
   * `unknown` = hash inconnu ; ne pas confondre avec un autre tenant.
   */
  async lookupToken(raw: string): Promise<
    | {
        state: 'active'
        tenantId: string
        orderId: string
        status: OrderStatus
        cancelled: boolean
      }
    | { state: 'revoked'; tenantId: string; orderId: string }
    | { state: 'unknown' }
  > {
    const tokenHash = this.hashToken(raw.trim())
    const row = await this.prisma.orderScanToken.findFirst({
      where: { tokenHash },
      include: {
        order: { select: { id: true, tenantId: true, status: true, cancelled: true } },
      },
    })
    if (!row) return { state: 'unknown' }
    if (row.revokedAt) {
      return {
        state: 'revoked',
        tenantId: row.order.tenantId,
        orderId: row.order.id,
      }
    }
    return {
      state: 'active',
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
