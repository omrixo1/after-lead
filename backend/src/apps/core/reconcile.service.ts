import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { AppConnection } from '@prisma/client'

import { apiReasonFromError } from '../../common/api-text'
import { PrismaService } from '../../prisma/prisma.service'
import { AppRegistry } from './app-registry'
import { ConnectionsService } from './connections.service'
import { wasMissedByWebhook } from './connection-sync-health'
import { OrderIngestService } from './order-ingest.service'
import { isProviderAuthError } from './provider-auth-error'
import { isWebhooksPaused } from './webhook-pause'
import {
  DEFAULT_RECONCILE_BACKFILL_DAYS,
  reconcileSince,
} from '../providers/shopify/shopify-orders-fetch'

@Injectable()
export class ReconcileService {
  private readonly logger = new Logger(ReconcileService.name)

  constructor(
    private readonly registry: AppRegistry,
    private readonly connections: ConnectionsService,
    private readonly ingest: OrderIngestService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  backfillDays(): number {
    const raw = this.config.get<string>('SHOPIFY_RECONCILE_BACKFILL_DAYS')?.trim()
    const n = raw ? Number(raw) : DEFAULT_RECONCILE_BACKFILL_DAYS
    return Number.isFinite(n) && n > 0 ? n : DEFAULT_RECONCILE_BACKFILL_DAYS
  }

  /**
   * Reconcile / Sync manuel : watermark − overlap (ou backfill), pagination adapter,
   * watermark mis à jour seulement si le passage réussit entièrement.
   */
  async reconcileConnection(connection: AppConnection): Promise<{ synced: number; missedByWebhook: number }> {
    if (connection.status !== 'CONNECTED') {
      this.logger.debug(`Reconcile skip ${connection.id} status=${connection.status}`)
      return { synced: 0, missedByWebhook: 0 }
    }
    const adapter = this.registry.tryGet(connection.provider)
    if (!adapter?.capabilities.reconcile || !adapter.fetchOrdersSince) {
      return { synced: 0, missedByWebhook: 0 }
    }

    const since = reconcileSince({
      lastReconciledAt: connection.lastReconciledAt,
      backfillDays: this.backfillDays(),
    })
    const startedAt = new Date()
    const countMisses = connection.lastReconciledAt != null

    try {
      const orders = await adapter.fetchOrdersSince(connection, since)
      let missedByWebhook = 0
      for (const order of orders) {
        const existing = countMisses
          ? await this.prisma.order.findFirst({
              where: {
                tenantId: connection.tenantId,
                connectionId: connection.id,
                externalId: order.externalId,
              },
              select: { raw: true, cancelled: true },
            })
          : null
        await this.ingest.upsertFromNormalized({
          tenantId: connection.tenantId,
          connectionId: connection.id,
          source: connection.provider,
          order,
        })
        if (countMisses && wasMissedByWebhook(existing, order)) missedByWebhook += 1
      }

      let webhookDeliveryFailed: boolean | undefined
      if (adapter.reportWebhookDeliveryFailure && !isWebhooksPaused(connection.settings)) {
        try {
          webhookDeliveryFailed = await adapter.reportWebhookDeliveryFailure(connection)
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          this.logger.warn(`Webhook delivery check ${connection.provider}/${connection.id}: ${message}`)
        }
      }

      await this.connections.recordReconcileSyncHealth(connection.id, {
        missedByWebhook,
        ...(typeof webhookDeliveryFailed === 'boolean' ? { webhookDeliveryFailed } : {}),
      })
      await this.connections.markReconciled(connection.id, startedAt)
      return { synced: orders.length, missedByWebhook }
    } catch (err) {
      const { reason } = apiReasonFromError(err)
      const message = reason || (err instanceof Error ? err.message : String(err))
      this.logger.warn(`Reconcile ${connection.provider}/${connection.id}: ${message}`)
      // Always surface on lastError so Canaux can show Action requise + the real text.
      await this.connections.noteLastError(connection.id, message).catch(() => undefined)
      if (isProviderAuthError(err)) {
        await this.connections.recordAuthFailure(connection.id, message)
      } else {
        await this.connections.setReconcileError(connection.id, message)
      }
      throw err
    }
  }
}
