import { createHash, randomBytes } from 'crypto'

import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { OrderStatus } from '@prisma/client'

import { CredentialsCryptoService, CredentialsUndecryptableError } from '../apps/core/credentials-crypto'
import { mapLimit, REQUEST_DB_CONCURRENCY } from '../common/map-limit'
import { PrismaService } from '../prisma/prisma.service'

export type IssuedScanToken = {
  token: string
  url: string
  orderId: string
  tokenPrefix: string
}

@Injectable()
export class ScanTokenService {
  private readonly logger = new Logger(ScanTokenService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly crypto: CredentialsCryptoService,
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

  /** Déchiffre rawToken au moment de l’impression uniquement. */
  private revealRaw(stored: string): string {
    if (this.crypto.isEncrypted(stored)) {
      return this.crypto.decryptUtf8(stored)
    }
    // Legacy clair (pré-migration) — encore lisible jusqu’au backfill.
    return stored
  }

  /**
   * revealRaw, or null when the ciphertext was sealed with another key: the caller then
   * issues a new printable token without revoking the old hash (labels already stuck
   * on parcels keep scanning). Never blocks a print or a prepare.
   */
  private tryRevealRaw(stored: string, ref: string): string | null {
    try {
      return this.revealRaw(stored)
    } catch (err) {
      if (!(err instanceof CredentialsUndecryptableError)) throw err
      this.logger.warn(`scan token ${ref}: unreadable with this key, issuing a new one`)
      return null
    }
  }

  private sealRaw(raw: string): string {
    return this.crypto.encryptUtf8(raw)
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
          rawToken: this.sealRaw(raw),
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
   * Ne révoque jamais un token actif. Déchiffre rawToken uniquement ici.
   */
  async ensureForPrint(tenantId: string, orderId: string): Promise<IssuedScanToken> {
    const withRaw = await this.prisma.orderScanToken.findFirst({
      where: { tenantId, orderId, revokedAt: null, rawToken: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, orderId: true, rawToken: true },
    })
    const raw = withRaw?.rawToken ? this.tryRevealRaw(withRaw.rawToken, orderId) : null
    if (withRaw?.rawToken && raw !== null) {
      // Lazy migrate plaintext → ciphertext.
      if (!this.crypto.isEncrypted(withRaw.rawToken)) {
        await this.prisma.orderScanToken.update({
          where: { id: withRaw.id },
          data: { rawToken: this.sealRaw(raw) },
        })
      }
      return this.toIssued(withRaw.orderId, raw)
    }

    // Legacy (hash seul) : nouvel enregistrement imprimable, sans révoquer l’ancien hash
    // pour que les étiquettes déjà collées restent scannables.
    return this.issueForOrder(tenantId, orderId, { revokePrevious: false })
  }

  /** `ensureForPrint` for many orders: one lookup, then issue only the missing ones. */
  async ensureForPrintMany(
    tenantId: string,
    orderIds: string[],
  ): Promise<Map<string, IssuedScanToken>> {
    const out = new Map<string, IssuedScanToken>()
    const ids = [...new Set(orderIds)]
    if (!ids.length) return out
    const rows = await this.prisma.orderScanToken.findMany({
      where: { tenantId, orderId: { in: ids }, revokedAt: null, rawToken: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, orderId: true, rawToken: true },
    })
    const latest = new Map<string, (typeof rows)[number]>()
    for (const r of rows) if (!latest.has(r.orderId)) latest.set(r.orderId, r)
    await mapLimit(ids, REQUEST_DB_CONCURRENCY, async (orderId) => {
      const withRaw = latest.get(orderId)
      const raw = withRaw?.rawToken ? this.tryRevealRaw(withRaw.rawToken, orderId) : null
      if (!withRaw?.rawToken || raw === null) {
        out.set(orderId, await this.issueForOrder(tenantId, orderId, { revokePrevious: false }))
        return
      }
      if (!this.crypto.isEncrypted(withRaw.rawToken)) {
        await this.prisma.orderScanToken.update({
          where: { id: withRaw.id },
          data: { rawToken: this.sealRaw(raw) },
        })
      }
      out.set(orderId, this.toIssued(orderId, raw))
    })
    return out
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

  /**
   * Backfill : chiffre les rawToken encore en clair.
   * Lookup reste par tokenHash — aucun changement de hash.
   */
  async encryptExistingRawTokens(): Promise<{ scanned: number; encrypted: number }> {
    const rows = await this.prisma.orderScanToken.findMany({
      where: { rawToken: { not: null } },
      select: { id: true, rawToken: true },
    })
    let encrypted = 0
    for (const row of rows) {
      if (!row.rawToken || this.crypto.isEncrypted(row.rawToken)) continue
      await this.prisma.orderScanToken.update({
        where: { id: row.id },
        data: { rawToken: this.sealRaw(row.rawToken) },
      })
      encrypted += 1
    }
    return { scanned: rows.length, encrypted }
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

  // ─── Lot QR (préfixe l_) ───────────────────────────────────────────

  private toIssuedLot(lotId: string, raw: string) {
    return {
      token: raw,
      url: this.shortUrl(raw),
      lotId,
      tokenPrefix: raw.slice(0, 8),
    }
  }

  async issueForLot(tenantId: string, lotId: string): Promise<{
    token: string
    url: string
    lotId: string
    tokenPrefix: string
  }> {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      select: { id: true },
    })
    if (!lot) throw new NotFoundException('Lot introuvable')

    const raw = `l_${randomBytes(22).toString('base64url')}`
    const tokenHash = this.hashToken(raw)
    await this.prisma.$transaction(async (tx) => {
      await tx.shipmentLotScanToken.updateMany({
        where: { lotId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      await tx.shipmentLotScanToken.create({
        data: {
          tenantId,
          lotId,
          tokenHash,
          tokenPrefix: raw.slice(0, 8),
          rawToken: this.sealRaw(raw),
        },
      })
    })
    return this.toIssuedLot(lotId, raw)
  }

  async ensureLotForPrint(tenantId: string, lotId: string) {
    const withRaw = await this.prisma.shipmentLotScanToken.findFirst({
      where: { tenantId, lotId, revokedAt: null, rawToken: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, lotId: true, rawToken: true },
    })
    const raw = withRaw?.rawToken ? this.tryRevealRaw(withRaw.rawToken, lotId) : null
    if (withRaw?.rawToken && raw !== null) {
      if (!this.crypto.isEncrypted(withRaw.rawToken)) {
        await this.prisma.shipmentLotScanToken.update({
          where: { id: withRaw.id },
          data: { rawToken: this.sealRaw(raw) },
        })
      }
      return this.toIssuedLot(withRaw.lotId, raw)
    }
    return this.issueForLot(tenantId, lotId)
  }

  async revokeAllForLot(tenantId: string, lotId: string): Promise<number> {
    const res = await this.prisma.shipmentLotScanToken.updateMany({
      where: { tenantId, lotId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    return res.count
  }

  async lookupLotToken(raw: string): Promise<
    | { state: 'active'; tenantId: string; lotId: string; ref: string; status: string }
    | { state: 'revoked'; tenantId: string; lotId: string }
    | { state: 'unknown' }
  > {
    const trimmed = raw.trim()
    const tokenHash = this.hashToken(trimmed)
    const row = await this.prisma.shipmentLotScanToken.findFirst({
      where: { tokenHash },
      include: {
        lot: { select: { id: true, tenantId: true, ref: true, status: true } },
      },
    })
    if (!row) return { state: 'unknown' }
    if (row.revokedAt) {
      return { state: 'revoked', tenantId: row.lot.tenantId, lotId: row.lot.id }
    }
    return {
      state: 'active',
      tenantId: row.lot.tenantId,
      lotId: row.lot.id,
      ref: row.lot.ref,
      status: row.lot.status,
    }
  }
}
