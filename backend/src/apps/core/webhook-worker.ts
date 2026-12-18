import { Injectable, Logger, Optional } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { Prisma } from '@prisma/client'

import { CatalogSyncService } from '../../inventory/catalog-sync.service'
import { ChannelInventoryService } from '../../inventory/channel-inventory.service'
import { mapShopifyProductWebhook } from '../providers/shopify/shopify-products-fetch'
import { normalizeShopifyGidOrId } from '../../inventory/shopify-id'
import { PrismaService } from '../../prisma/prisma.service'
import { AppRegistry } from './app-registry'
import { ConnectionsService } from './connections.service'
import { OrderIngestService, type OrderUpsertResult } from './order-ingest.service'
import { isProviderAuthError } from './provider-auth-error'
import { ReconcileService } from './reconcile.service'
import { withKeyedJobSlot } from '../../common/job-concurrency'
import { jobTenantConnectionSql, jobTenantIds, scopeJobTenants } from '../../common/jobs-scope'
import { runScheduledJob } from '../../common/run-job'
import { isWebhooksPaused, RECEIPT_CONNECTION_NOT_PAUSED_SQL } from './webhook-pause'
import { markWebhookDone, markWebhookEmitted } from './webhook-timeline'

export const WEBHOOK_MAX_ATTEMPTS = 5

/** PROCESSING older than this is treated as stuck and reclaimed by the drain cron. */
export const STUCK_PROCESSING_MS = 2 * 60 * 1000

/** Row returned by SKIP LOCKED claim (JOIN AppConnection — avoids a second RTT). */
export type ClaimedReceipt = {
  id: string
  topic: string
  payload: unknown
  attempts: number
  connectionId: string
  tenantId: string
  provider: string
}

@Injectable()
export class WebhookWorker {
  private readonly logger = new Logger(WebhookWorker.name)
  private busy = false

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AppRegistry,
    private readonly ingest: OrderIngestService,
    private readonly connections: ConnectionsService,
    private readonly reconcileService: ReconcileService,
    @Optional() private readonly catalogSync?: CatalogSyncService,
    @Optional() private readonly channelInventory?: ChannelInventoryService,
  ) {}

  private async handleProductTopic(
    tx: Prisma.TransactionClient,
    claimed: ClaimedReceipt,
    topic: string,
  ) {
    if (!this.catalogSync) return
    if (topic.includes('delete')) {
      const inputs = mapShopifyProductWebhook(claimed.payload)
      if (inputs.length) {
        for (const input of inputs) {
          await this.catalogSync.deactivateMapping({
            tenantId: claimed.tenantId,
            connectionId: claimed.connectionId,
            externalVariantId: input.externalVariantId,
            db: tx,
          })
        }
      } else {
        const productId = (claimed.payload as { id?: unknown })?.id
        if (productId != null) {
          await this.catalogSync.deactivateProductMappings({
            tenantId: claimed.tenantId,
            connectionId: claimed.connectionId,
            externalProductId: String(productId),
            db: tx,
          })
        }
      }
      return
    }
    const pendingKits: Array<{
      erpVariantId: string
      components: NonNullable<(ReturnType<typeof mapShopifyProductWebhook>)[number]['bundleComponents']>
      requiresComponents?: boolean
    }> = []
    for (const input of mapShopifyProductWebhook(claimed.payload)) {
      const upsert = await this.catalogSync.upsertCatalogVariant({
        tenantId: claimed.tenantId,
        connectionId: claimed.connectionId,
        input,
        db: tx,
      })
      if (
        upsert.variant &&
        (input.requiresComponents || (input.bundleComponents && input.bundleComponents.length > 0))
      ) {
        pendingKits.push({
          erpVariantId: upsert.variant.id,
          components: input.bundleComponents ?? [],
          requiresComponents: input.requiresComponents,
        })
      }
    }
    for (const kit of pendingKits) {
      await this.catalogSync.applyShopifyBundleComponents({
        tenantId: claimed.tenantId,
        connectionId: claimed.connectionId,
        erpVariantId: kit.erpVariantId,
        components: kit.components,
        requiresComponents: kit.requiresComponents,
      })
    }
  }

  /**
   * Kick non-bloquant après insert (réponse HTTP 200 d’abord).
   * Même logique de claim SKIP LOCKED ; le cron 10s reste le filet de secours.
   */
  enqueueKick(receiptId?: string) {
    setImmediate(() => {
      void this.kick(receiptId).catch((err) => {
        this.logger.warn(
          `Webhook kick failed: ${err instanceof Error ? err.message : String(err)}`,
        )
      })
    })
  }

  /** Claim + process immédiat (exposé pour tests). */
  async kick(receiptId?: string) {
    if (receiptId) return this.kickById(receiptId)
    const claimed = await this.claimOne()
    if (!claimed) return null
    await this.processClaimed(claimed)
    return claimed.id
  }

  /**
   * Kick ciblé : claim + ingest + DONE dans UNE transaction (≈1 RTT poolée)
   * pour viser receipt→DONE < 1s sur Supabase distant.
   * Échec → rollback (reste PENDING) ; le cron drain reprend avec attempts++.
   */
  private async kickById(receiptId: string): Promise<string | null> {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<ClaimedReceipt[]>(Prisma.sql`
          UPDATE "WebhookReceipt" AS wr
          SET status = 'PROCESSING'::"WebhookReceiptStatus",
              attempts = attempts + 1,
              "processingStartedAt" = NOW()
          FROM "AppConnection" AS ac
          WHERE wr.id = (
            SELECT id FROM "WebhookReceipt"
            WHERE id = ${receiptId}
              AND status = 'PENDING'::"WebhookReceiptStatus"
              ${RECEIPT_CONNECTION_NOT_PAUSED_SQL}
            FOR UPDATE SKIP LOCKED
            LIMIT 1
          )
            AND ac.id = wr."connectionId"
          RETURNING wr.id, wr.topic, wr.payload, wr.attempts, wr."connectionId",
                    ac."tenantId", ac.provider
        `)
        const claimed = rows[0]
        if (!claimed) return null

        const adapter = this.registry.get(claimed.provider)
        const topic = claimed.topic.toLowerCase()

        const isUninstall =
          topic.includes('app/uninstalled') || topic.includes('app_uninstalled')
        let upsert: OrderUpsertResult | null = null
        if (isUninstall) {
          await tx.appConnection.update({
            where: { id: claimed.connectionId },
            data: { status: 'DISCONNECTED', lastError: null },
          })
        } else if (topic.includes('order') || topic.includes('orders/')) {
          const normalized = adapter.normalizeOrder(claimed.payload)
          if (topic.includes('cancel') || topic.includes('deleted')) {
            normalized.cancelled = true
          }
          const preferCreate =
            topic.includes('create') &&
            !topic.includes('update') &&
            !topic.includes('cancel') &&
            !topic.includes('delete')
          upsert = await this.ingest.upsertFromNormalized({
            tenantId: claimed.tenantId,
            connectionId: claimed.connectionId,
            source: claimed.provider,
            order: normalized,
            db: tx,
            preferCreate,
          })
        } else if (topic.includes('product') && this.catalogSync) {
          await this.handleProductTopic(tx, claimed, topic)
        }

        await tx.webhookReceipt.updateMany({
          where: { id: claimed.id, status: 'PROCESSING' },
          data: {
            status: 'DONE',
            processedAt: new Date(),
            lastError: null,
            processingStartedAt: null,
          },
        })
        return {
          receiptId: claimed.id,
          connectionId: claimed.connectionId,
          tenantId: claimed.tenantId,
          topic: claimed.topic,
          uninstall: isUninstall,
          upsert,
        }
      })
      if (result?.uninstall && result.connectionId) {
        await this.connections.wipeAccessToken(result.connectionId).catch(() => undefined)
      }
      if (result?.upsert) {
        markWebhookDone(result.receiptId, {
          orderId: result.upsert.order.id,
          externalId: result.upsert.order.externalId ?? undefined,
        })
        this.ingest.emitLive(result.tenantId, result.upsert)
        if (result.topic.toLowerCase().includes('orders/create') || result.topic.toLowerCase() === 'order.created') {
          markWebhookEmitted(result.receiptId)
        }
      }
      return result?.receiptId ?? null
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.logger.warn(`Webhook kick ${receiptId}: ${message}`)
      // Transaction rolled back → still PENDING; drain will reclaim.
      return null
    }
  }

  /**
   * Toutes les 30 s — claim PENDING + reclaim PROCESSING stuck (> 2 min),
   * FOR UPDATE SKIP LOCKED (fallback crashes / kicks ratés).
   */
  @Cron(CronExpression.EVERY_30_SECONDS)
  async drain() {
    await runScheduledJob('webhook.drain', async () => {
      // Contexte NestFactory.createApplicationContext (scripts E2E) : pas de drain
      // pour éviter la course avec le Nest HTTP qui reçoit les webhooks.
      if (process.env.E2E_SKIP_WEBHOOK_BOOT === '1') return
      if (this.busy) return
      // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (see jobs-scope).
      const tenantIds = await jobTenantIds(this.prisma)
      if (tenantIds && !tenantIds.length) return
      this.busy = true
      try {
        for (let i = 0; i < 20; i += 1) {
          const claimed = await this.claimOne(tenantIds)
          if (!claimed) break
          await this.processClaimed(claimed)
        }
      } finally {
        this.busy = false
      }
    })
  }

  /** Réconciliation 5 min — watermark par connexion (voir ReconcileService). */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async reconcile() {
    await runScheduledJob('webhook.reconcile', async () => {
      if (process.env.RECONCILE_DISABLED === 'true' || process.env.RECONCILE_DISABLED === '1') {
        this.logger.debug('Reconcile skipped (RECONCILE_DISABLED)')
        return
      }
      const allConnections = (
        await this.prisma.appConnection.findMany({
          where: { status: 'CONNECTED' },
        })
      ).filter((c) => !isWebhooksPaused(c.settings))
      // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (skips are logged).
      const connections = await scopeJobTenants(
        this.prisma,
        'webhook.reconcile',
        allConnections,
        (c) => c.tenantId,
      )
      for (const connection of connections) {
        try {
          await withKeyedJobSlot(`appConnection.reconcile:${connection.id}`, () =>
            this.reconcileService.reconcileConnection(connection),
          )
        } catch {
          // erreurs déjà journalisées / lastReconcileError
        }
      }
    })
  }

  /**
   * Claim FIFO : PENDING, ou PROCESSING bloqué depuis > STUCK_PROCESSING_MS.
   * attempts++ et processingStartedAt = now() à chaque claim.
   * JOIN AppConnection pour éviter un findUnique supplémentaire (cible <1s sur DB distante).
   */
  async claimOne(tenantIds: string[] | null = null): Promise<ClaimedReceipt | null> {
    const stuckBefore = new Date(Date.now() - STUCK_PROCESSING_MS)
    const rows = await this.prisma.$queryRaw<ClaimedReceipt[]>(Prisma.sql`
      UPDATE "WebhookReceipt" AS wr
      SET status = 'PROCESSING'::"WebhookReceiptStatus",
          attempts = attempts + 1,
          "processingStartedAt" = NOW()
      FROM "AppConnection" AS ac
      WHERE wr.id = (
        SELECT id FROM "WebhookReceipt"
        WHERE (
          status = 'PENDING'::"WebhookReceiptStatus"
           OR (
             status = 'PROCESSING'::"WebhookReceiptStatus"
             AND "processingStartedAt" IS NOT NULL
             AND "processingStartedAt" < ${stuckBefore}
           )
        )
        ${jobTenantConnectionSql(tenantIds)}
        ${RECEIPT_CONNECTION_NOT_PAUSED_SQL}
        ORDER BY "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
        AND ac.id = wr."connectionId"
      RETURNING wr.id, wr.topic, wr.payload, wr.attempts, wr."connectionId",
                ac."tenantId", ac.provider
    `)
    return rows[0] ?? null
  }

  /** Claim d’un receipt précis s’il est encore PENDING (kick immédiat). */
  async claimOneById(receiptId: string): Promise<ClaimedReceipt | null> {
    const rows = await this.prisma.$queryRaw<ClaimedReceipt[]>(Prisma.sql`
      UPDATE "WebhookReceipt" AS wr
      SET status = 'PROCESSING'::"WebhookReceiptStatus",
          attempts = attempts + 1,
          "processingStartedAt" = NOW()
      FROM "AppConnection" AS ac
      WHERE wr.id = (
        SELECT id FROM "WebhookReceipt"
        WHERE id = ${receiptId}
          AND status = 'PENDING'::"WebhookReceiptStatus"
          ${RECEIPT_CONNECTION_NOT_PAUSED_SQL}
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
        AND ac.id = wr."connectionId"
      RETURNING wr.id, wr.topic, wr.payload, wr.attempts, wr."connectionId",
                ac."tenantId", ac.provider
    `)
    return rows[0] ?? null
  }

  /**
   * Charge le receipt puis délègue à processClaimed (tests / chemins legacy).
   * No-op si déjà DONE / autre statut → pas de double ingestion.
   */
  async process(receiptId: string) {
    const receipt = await this.prisma.webhookReceipt.findUnique({
      where: { id: receiptId },
      include: { connection: true },
    })
    if (!receipt || receipt.status !== 'PROCESSING') return
    await this.processClaimed({
      id: receipt.id,
      topic: receipt.topic,
      payload: receipt.payload,
      attempts: receipt.attempts,
      connectionId: receipt.connectionId,
      tenantId: receipt.connection.tenantId,
      provider: receipt.connection.provider,
    })
  }

  /**
   * Traite un receipt déjà claimé.
   * Upsert + DONE dans une transaction (1 connexion) pour limiter les RTT Supabase.
   */
  async processClaimed(claimed: ClaimedReceipt) {
    try {
      const holder: { upsert: OrderUpsertResult | null } = { upsert: null }
      await this.prisma.$transaction(async (tx) => {
        const adapter = this.registry.get(claimed.provider)
        const topic = claimed.topic.toLowerCase()

        const isUninstall =
          topic.includes('app/uninstalled') || topic.includes('app_uninstalled')
        if (isUninstall) {
          await tx.appConnection.update({
            where: { id: claimed.connectionId },
            data: { status: 'DISCONNECTED', lastError: null },
          })
        } else if (topic.includes('order') || topic.includes('orders/')) {
          const normalized = adapter.normalizeOrder(claimed.payload)
          if (topic.includes('cancel') || topic.includes('deleted')) {
            normalized.cancelled = true
          }
          // Drain / processClaimed : jamais preferCreate (évite P2002 en TX).
          holder.upsert = await this.ingest.upsertFromNormalized({
            tenantId: claimed.tenantId,
            connectionId: claimed.connectionId,
            source: claimed.provider,
            order: normalized,
            db: tx,
          })
        } else if (topic.includes('product') && this.catalogSync) {
          await this.handleProductTopic(tx, claimed, topic)
        }

        await tx.webhookReceipt.updateMany({
          where: { id: claimed.id, status: 'PROCESSING' },
          data: {
            status: 'DONE',
            processedAt: new Date(),
            lastError: null,
            processingStartedAt: null,
          },
        })
      })
      if (holder.upsert) {
        markWebhookDone(claimed.id, {
          orderId: holder.upsert.order.id,
          externalId: holder.upsert.order.externalId ?? undefined,
        })
        this.ingest.emitLive(claimed.tenantId, holder.upsert)
        if (
          claimed.topic.toLowerCase().includes('orders/create') ||
          claimed.topic.toLowerCase() === 'order.created'
        ) {
          markWebhookEmitted(claimed.id)
        }
      }
      if (
        claimed.topic.toLowerCase().includes('app/uninstalled') ||
        claimed.topic.toLowerCase().includes('app_uninstalled')
      ) {
        await this.connections.wipeAccessToken(claimed.connectionId).catch(() => undefined)
      }

      const t = claimed.topic.toLowerCase()
      if (
        (t.includes('inventory_levels') || t.includes('inventory-levels')) &&
        this.channelInventory
      ) {
        const payload = (claimed.payload ?? {}) as Record<string, unknown>
        const inventoryItemId =
          payload.inventory_item_id != null
            ? normalizeShopifyGidOrId(payload.inventory_item_id as string | number)
            : ''
        const locationId =
          payload.location_id != null
            ? normalizeShopifyGidOrId(payload.location_id as string | number)
            : null
        const available =
          payload.available != null && Number.isFinite(Number(payload.available))
            ? Number(payload.available)
            : null
        if (inventoryItemId) {
          await this.channelInventory
            .applyInventoryLevelWebhook({
              tenantId: claimed.tenantId,
              connectionId: claimed.connectionId,
              inventoryItemId,
              locationId,
              available,
            })
            .catch((err) => {
              this.logger.warn(
                `inventory webhook apply: ${err instanceof Error ? err.message : String(err)}`,
              )
            })
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.logger.warn(`Webhook ${claimed.id}: ${message}`)
      if (isProviderAuthError(err)) {
        await this.connections.recordAuthFailure(claimed.connectionId, message)
      }
      const dead = claimed.attempts >= WEBHOOK_MAX_ATTEMPTS
      await this.prisma.webhookReceipt.updateMany({
        where: { id: claimed.id, status: 'PROCESSING' },
        data: {
          status: dead ? 'DEAD' : 'PENDING',
          lastError: message.slice(0, 2000),
          processingStartedAt: null,
        },
      })
    }
  }
}
