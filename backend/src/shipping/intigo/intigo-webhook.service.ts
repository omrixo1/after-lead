import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { ShipmentLotStatus, WebhookReceiptStatus, type CarrierAccount } from '@prisma/client'
import { createHash, randomBytes } from 'crypto'

import { CredentialsCryptoService } from '../../apps/core/credentials-crypto'
import { apiMessage } from '../../common/api-text'
import { PrismaService } from '../../prisma/prisma.service'
import { LotHandoverService } from '../lot-handover.service'
import { INTIGO_KEY, IntigoService } from './intigo.service'
import { intigoLeftPickupPending, intigoStillAwaitingPickup } from './intigo-status-map'
import { intigoWebhookSignature, verifyIntigoWebhookSignature } from './intigo-webhook-signature'

type IntigoWebhookPayload = {
  event?: string
  event_type?: string
  timestamp?: string | number
  data?: {
    nid?: string
    old_status?: number | string
    new_status?: number | string
    status_label?: string
  }
}

@Injectable()
export class IntigoWebhookService {
  private readonly logger = new Logger(IntigoWebhookService.name)
  private processing = false

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly intigo: IntigoService,
    private readonly lotHandover: LotHandoverService,
  ) {}

  webhookUrl(accountId: string, publicBase: string): string {
    const base = publicBase.replace(/\/$/, '')
    return `${base}/webhooks/shipping/intigo/${accountId}`
  }

  private probeCache: { at: number; configured: string | null; reachable: boolean } | null = null

  /**
   * Resolve the public base Intigo should call.
   * Prefer a reachable PUBLIC_API_URL; if it is down (local without named tunnel), fall back to
   * WEBHOOK_PUBLIC_URL (quick tunnel) and surface a warning — never show a dead URL as the only option.
   */
  async resolveWebhookPublicBase(): Promise<{
    base: string | null
    warning: 'public_unreachable' | 'public_unreachable_using_tunnel' | null
  }> {
    const tunnel = process.env.WEBHOOK_PUBLIC_URL?.replace(/\/$/, '') || null
    const configured =
      process.env.PUBLIC_API_URL?.replace(/\/$/, '') ||
      process.env.API_PUBLIC_URL?.replace(/\/$/, '') ||
      null
    if (!configured && tunnel) return { base: tunnel, warning: null }
    if (!configured) return { base: 'https://api.afterlead.io', warning: null }

    const now = Date.now()
    let reachable = false
    if (this.probeCache && this.probeCache.configured === configured && now - this.probeCache.at < 30_000) {
      reachable = this.probeCache.reachable
    } else {
      reachable = await this.probePublicHealth(configured)
      this.probeCache = { at: now, configured, reachable }
    }
    if (reachable) return { base: configured, warning: null }
    if (tunnel) return { base: tunnel, warning: 'public_unreachable_using_tunnel' }
    return { base: null, warning: 'public_unreachable' }
  }

  private async probePublicHealth(base: string): Promise<boolean> {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 2_500)
      try {
        const res = await fetch(`${base}/health`, { method: 'GET', signal: ctrl.signal })
        return res.ok
      } finally {
        clearTimeout(timer)
      }
    } catch {
      return false
    }
  }

  /** Generate a new HMAC secret; plaintext returned once. */
  async generateWebhookSecret(
    tenantId: string,
    accountId: string,
  ): Promise<{ secret: string; url: string | null; warning: string | null }> {
    const account = await this.requireIntigoAccount(tenantId, accountId)
    const secret = randomBytes(32).toString('hex')
    const enc = this.crypto.encryptUtf8(secret)
    await this.prisma.carrierAccount.update({
      where: { id: account.id },
      data: { webhookSecretEnc: enc },
    })
    const resolved = await this.resolveWebhookPublicBase()
    return {
      secret,
      url: resolved.base ? this.webhookUrl(account.id, resolved.base) : null,
      warning: resolved.warning,
    }
  }

  secretOf(account: Pick<CarrierAccount, 'webhookSecretEnc'>): string | null {
    if (!account.webhookSecretEnc) return null
    try {
      return this.crypto.decryptUtf8(account.webhookSecretEnc)
    } catch {
      try {
        const j = this.crypto.decryptJson(account.webhookSecretEnc) as { secret?: string }
        return typeof j.secret === 'string' ? j.secret : null
      } catch {
        return null
      }
    }
  }

  /**
   * Verify signature, store inbox row (dedupe), bump lastWebhookAt, return 2xx fast (< 10 s).
   * Heavy work runs via `setImmediate` → `processPending`.
   * Dedupe key: accountId + nid + newStatus + eventAt (eventAt prefers `X-Webhook-Timestamp`).
   */
  async ingest(
    accountId: string,
    rawBody: Buffer,
    signatureHeader: string | undefined,
    webhookTimestampHeader?: string | null,
  ): Promise<{ accepted: boolean }> {
    // tenant-scope-ignore: public webhook keyed by accountId (tenant comes from the account row)
    const account = await this.prisma.carrierAccount.findFirst({
      where: { id: accountId, carrierKey: INTIGO_KEY, active: true },
    })
    if (!account) return { accepted: false }
    const secret = this.secretOf(account)
    // Unsigned calls and accounts without a webhook token are rejected.
    if (!secret) return { accepted: false }
    if (!signatureHeader?.trim()) return { accepted: false }
    if (!verifyIntigoWebhookSignature(secret, rawBody, signatureHeader)) return { accepted: false }

    let payload: IntigoWebhookPayload
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as IntigoWebhookPayload
    } catch {
      this.logger.warn(`Intigo webhook ${accountId}: invalid JSON`)
      return { accepted: true }
    }

    const data = payload.data ?? {}
    const nid = String(data.nid ?? '').trim()
    const newStatus = Number(data.new_status)
    const oldStatus = data.old_status != null ? Number(data.old_status) : null
    // Prefer X-Webhook-Timestamp (Partner V3.4 retries) so the unique key matches across retries.
    const eventAt =
      parseEventAt(webhookTimestampHeader ?? undefined) ?? parseEventAt(payload.timestamp)
    if (!nid || !Number.isFinite(newStatus) || !eventAt) {
      // Signature OK but not a real parcel event — do not mark webhook "Actif".
      this.logger.warn(`Intigo webhook ${accountId}: missing nid/status/timestamp`)
      return { accepted: true }
    }

    // Actif only for signature-verified events whose nid exists on one of our orders.
    const order = await this.prisma.order.findFirst({
      where: {
        tenantId: account.tenantId,
        carrierAccountId: account.id,
        OR: [{ trackingNumber: nid }, { carrierRef: nid }],
      },
      select: { id: true },
    })
    if (!order) {
      this.logger.warn(`Intigo webhook unknown nid=${nid} account=${accountId} — not marking Actif`)
      return { accepted: true }
    }

    try {
      await this.prisma.intigoWebhookEvent.create({
        data: {
          id: cuidLike(),
          accountId: account.id,
          nid,
          newStatus: Math.trunc(newStatus),
          oldStatus: oldStatus != null && Number.isFinite(oldStatus) ? Math.trunc(oldStatus) : null,
          eventAt,
          eventType: typeof payload.event_type === 'string' ? payload.event_type : payload.event ?? null,
          statusLabel: typeof data.status_label === 'string' ? data.status_label : null,
          payload: payload as object,
          status: WebhookReceiptStatus.PENDING,
        },
      })
    } catch (err) {
      // Unique violation = duplicate → ignore
      const msg = err instanceof Error ? err.message : String(err)
      if (!/unique|duplicate/i.test(msg)) {
        this.logger.warn(`Intigo webhook store ${accountId}: ${msg}`)
      }
    }

    await this.touchLastWebhook(account.id)
    setImmediate(() => {
      void this.processPending().catch((e) =>
        this.logger.warn(`Intigo webhook process: ${e instanceof Error ? e.message : e}`),
      )
    })
    return { accepted: true }
  }

  async processPending(limit = 40): Promise<number> {
    if (this.processing) return 0
    this.processing = true
    let done = 0
    try {
      const rows = await this.prisma.intigoWebhookEvent.findMany({
        where: { status: WebhookReceiptStatus.PENDING },
        orderBy: { createdAt: 'asc' },
        take: limit,
        include: { account: true },
      })
      for (const row of rows) {
        await this.processOne(row)
        done += 1
      }
    } finally {
      this.processing = false
    }
    return done
  }

  private async processOne(
    row: Awaited<ReturnType<typeof this.prisma.intigoWebhookEvent.findFirstOrThrow>> & {
      account: CarrierAccount
    },
  ) {
    const mark = async (status: WebhookReceiptStatus, lastError?: string) => {
      await this.prisma.intigoWebhookEvent.update({
        where: { id: row.id },
        data: {
          status,
          processedAt: new Date(),
          attempts: { increment: 1 },
          lastError: lastError?.slice(0, 500) ?? null,
        },
      })
    }

    try {
      const order = await this.prisma.order.findFirst({
        where: {
          tenantId: row.account.tenantId,
          carrierAccountId: row.accountId,
          OR: [{ trackingNumber: row.nid }, { carrierRef: row.nid }],
        },
      })
      if (!order) {
        this.logger.warn(`Intigo webhook unknown nid=${row.nid} account=${row.accountId}`)
        await mark(WebhookReceiptStatus.DONE, 'unknown_nid')
        return
      }

      // Ignore out-of-order: older than last applied event for this NID
      const newer = await this.prisma.intigoWebhookEvent.findFirst({
        where: {
          accountId: row.accountId,
          nid: row.nid,
          status: WebhookReceiptStatus.DONE,
          eventAt: { gt: row.eventAt },
          id: { not: row.id },
        },
        select: { id: true },
      })
      if (newer) {
        await mark(WebhookReceiptStatus.DONE, 'out_of_order')
        return
      }

      const prevRaw = order.carrierStatusRaw ? Number(order.carrierStatusRaw) : null
      const leftPickup =
        intigoLeftPickupPending(row.newStatus) &&
        (prevRaw == null || intigoStillAwaitingPickup(prevRaw))

      const client = this.intigo.clientFor(row.account)
      await this.intigo.applyPolledStatus(
        row.account,
        order,
        row.newStatus,
        row.statusLabel,
        client,
      )

      if (leftPickup && order.lotId) {
        await this.autoRemis(row.account.tenantId, order.lotId)
      }

      await mark(WebhookReceiptStatus.DONE)
    } catch (err) {
      await mark(WebhookReceiptStatus.FAILED, err instanceof Error ? err.message : String(err))
    }
  }

  /** Mark lot Remis when Intigo moves parcels out of pickup_pending (1000). */
  private async autoRemis(tenantId: string, lotId: string) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      select: { id: true, status: true },
    })
    if (!lot) return
    if (lot.status !== ShipmentLotStatus.OPEN && lot.status !== ShipmentLotStatus.CLOSED) return
    try {
      await this.lotHandover.handOver(tenantId, 'system', lotId)
    } catch (err) {
      this.logger.warn(
        `Intigo auto-Remis lot=${lotId}: ${err instanceof Error ? err.message : err}`,
      )
    }
  }

  private async touchLastWebhook(accountId: string) {
    await this.prisma.carrierAccount.update({
      where: { id: accountId },
      data: { lastWebhookAt: new Date() },
    })
  }

  /**
   * Signed self-check: verifies the stored token can authenticate a payload.
   * Does not mark lastWebhookAt (ping has no parcel nid).
   */
  async testWebhook(
    tenantId: string,
    accountId: string,
  ): Promise<{ ok: boolean; reason?: string }> {
    const account = await this.requireIntigoAccount(tenantId, accountId)
    const secret = this.secretOf(account)
    if (!secret) {
      return { ok: false, reason: apiMessage('shipping.intigoWebhookSecretRequired').message }
    }
    const raw = Buffer.from(
      JSON.stringify({
        event_type: 'ping',
        timestamp: new Date().toISOString(),
        data: {},
      }),
    )
    const result = await this.ingest(account.id, raw, intigoWebhookSignature(secret, raw))
    return result.accepted ? { ok: true } : { ok: false, reason: 'signature' }
  }

  async webhookHealth(account: Pick<CarrierAccount, 'id' | 'tenantId' | 'lastWebhookAt'>) {
    const activeParcels = await this.prisma.order.count({
      where: {
        tenantId: account.tenantId,
        carrierAccountId: account.id,
        trackingNumber: { not: null },
        status: {
          in: [
            'PACKING',
            'READY_TO_SHIP',
            'AT_FULFILLMENT',
            'SHIPPED',
            'OUT_FOR_DELIVERY',
            'DELIVERY_FAILED',
            'RETURN_IN_TRANSIT',
          ],
        },
      },
    })
    const last = account.lastWebhookAt?.getTime() ?? 0
    const stale =
      activeParcels > 0 && (!last || Date.now() - last > 24 * 60 * 60 * 1000)
    return { activeParcels, stale }
  }

  private async requireIntigoAccount(tenantId: string, accountId: string) {
    const account = await this.prisma.carrierAccount.findFirst({
      where: { id: accountId, tenantId, carrierKey: INTIGO_KEY },
    })
    if (!account) throw new NotFoundException(apiMessage('shipping.intigoAccountNotFound'))
    return account
  }
}

function parseEventAt(raw: string | number | undefined): Date | null {
  if (raw == null) return new Date()
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d
  }
  const d = new Date(String(raw))
  return Number.isNaN(d.getTime()) ? null : d
}

function cuidLike(): string {
  return `c${createHash('sha256').update(randomBytes(16)).digest('hex').slice(0, 24)}`
}
