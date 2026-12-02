import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { AppConnection } from '@prisma/client'

import { apiReasonFromError } from '../../common/api-text'
import { AppRegistry } from './app-registry'
import { ConnectionsService } from './connections.service'
import { OrderIngestService } from './order-ingest.service'
import { isProviderAuthError } from './provider-auth-error'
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
  async reconcileConnection(connection: AppConnection): Promise<{ synced: number }> {
    if (connection.status !== 'CONNECTED') {
      this.logger.debug(`Reconcile skip ${connection.id} status=${connection.status}`)
      return { synced: 0 }
    }
    const adapter = this.registry.tryGet(connection.provider)
    if (!adapter?.capabilities.reconcile || !adapter.fetchOrdersSince) {
      return { synced: 0 }
    }

    const since = reconcileSince({
      lastReconciledAt: connection.lastReconciledAt,
      backfillDays: this.backfillDays(),
    })
    const startedAt = new Date()

    try {
      const orders = await adapter.fetchOrdersSince(connection, since)
      for (const order of orders) {
        await this.ingest.upsertFromNormalized({
          tenantId: connection.tenantId,
          connectionId: connection.id,
          source: connection.provider,
          order,
        })
      }
      await this.connections.markReconciled(connection.id, startedAt)
      return { synced: orders.length }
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
