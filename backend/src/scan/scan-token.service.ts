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

  private toIssued(orderId: string, raw: string): IssuedScanToken {
    return {
      token: raw,
      url: this.shortUrl(raw),
      orderId,
      tokenPrefix: raw.slice(0, 8),
    }
  }

  /**
   * Émet un nouveau token. Par défaut révoque les actifs (nouvel envoi / rotation).
   * `revokePrevious: false` — upgrade legacy sans invalider les étiquettes déjà collées.
   */
  async issueForOrder(
    tenantId: string,
    orderId: string,
    opts?: { revokePrevious?: boolean },
  ): Promise<IssuedScanToken> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')

    const revokePrevious = opts?.revokePrevious !== false
    const raw = randomBytes(24).toString('base64url')
    const tokenHash = this.hashToken(raw)
    const tokenPrefix = raw.slice(0, 8)

    await this.prisma.$transaction(async (tx) => {
      if (revokePrevious) {
        await tx.orderScanToken.updateMany({
          where: { orderId, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      }
      await tx.orderScanToken.create({
        data: {
          tenantId,
          orderId,
          tokenHash,
          tokenPrefix,
          rawToken: raw,
        },
      })
    })

    return this.toIssued(orderId, raw)
  }

  /** Rotation volontaire (nouvel envoi après annulation). */
  async rotateForOrder(tenantId: string, orderId: string): Promise<IssuedScanToken> {
    return this.issueForOrder(tenantId, orderId, { revokePrevious: true })
  }

  /** Révoque tous les tokens d’une commande (Annuler l’envoi). */
  async revokeAllForOrder(tenantId: string, orderId: string): Promise<number> {
    const res = await this.prisma.orderScanToken.updateMany({
      where: { tenantId, orderId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    return res.count
  }

  /**
   * Token pour impression / réimpression : même secret → même QR.
   * Ne révoque jamais un token actif.
   */
  async ensureForPrint(tenantId: string, orderId: string): Promise<IssuedScanToken> {
    const withRaw = await this.prisma.orderScanToken.findFirst({
      where: { tenantId, orderId, revokedAt: null, rawToken: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { orderId: true, rawToken: true },
    })
    if (withRaw?.rawToken) {
      return this.toIssued(withRaw.orderId, withRaw.rawToken)
    }

    // Legacy (hash seul) : nouvel enregistrement imprimable, sans révoquer l’ancien hash
    // pour que les étiquettes déjà collées restent scannables.
    return this.issueForOrder(tenantId, orderId, { revokePrevious: false })
  }

  /** Alias historique — même sémantique que ensureForPrint (stable). */
  async ensureActiveUrl(tenantId: string, orderId: string): Promise<IssuedScanToken> {
    return this.ensureForPrint(tenantId, orderId)
  }

  /**
   * Expéditions sans token actif : en émet un.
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
      await this.issueForOrder(order.tenantId, order.id, { revokePrevious: false })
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
   * Lookup QR. Un token révoqué sur un envoi encore actif reste accepté
   * (étiquettes collées avant une ancienne rotation). Sinon → revoked (Envoi annulé).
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
        order: {
          select: {
            id: true,
            tenantId: true,
            status: true,
            cancelled: true,
            shipmentSyncedAt: true,
          },
        },
      },
    })
    if (!row) return { state: 'unknown' }

    const order = row.order
    const shipmentDead =
      order.cancelled ||
      order.status === OrderStatus.CANCELLED ||
      order.shipmentSyncedAt == null

    if (row.revokedAt) {
      if (shipmentDead) {
        return {
          state: 'revoked',
          tenantId: order.tenantId,
          orderId: order.id,
        }
      }
      // Envoi toujours actif : ancienne étiquette encore valide.
      return {
        state: 'active',
        tenantId: order.tenantId,
        orderId: order.id,
        status: order.status,
        cancelled: false,
      }
    }

    return {
      state: 'active',
      tenantId: order.tenantId,
      orderId: order.id,
      status: order.status,
      cancelled: order.cancelled || order.status === OrderStatus.CANCELLED,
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
