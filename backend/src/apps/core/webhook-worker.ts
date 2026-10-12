import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../../prisma/prisma.service'
import { AppRegistry } from './app-registry'
import { ConnectionsService } from './connections.service'
import { OrderIngestService } from './order-ingest.service'
import { isProviderAuthError } from './provider-auth-error'

export const WEBHOOK_MAX_ATTEMPTS = 5

@Injectable()
export class WebhookWorker {
  private readonly logger = new Logger(WebhookWorker.name)
  private busy = false

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AppRegistry,
    private readonly ingest: OrderIngestService,
    private readonly connections: ConnectionsService,
  ) {}

  /** Toutes les 10 s — claim FOR UPDATE SKIP LOCKED. */
  @Cron(CronExpression.EVERY_10_SECONDS)
  async drain() {
    if (this.busy) return
    this.busy = true
    try {
      for (let i = 0; i < 20; i += 1) {
        const claimed = await this.claimOne()
        if (!claimed) break
        await this.process(claimed.id)
      }
    } finally {
      this.busy = false
    }
  }

  /** Réconciliation 5 min — fenêtre 30 min. */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async reconcile() {
    const connections = await this.prisma.appConnection.findMany({
      where: { status: 'CONNECTED' },
    })
    const since = new Date(Date.now() - 30 * 60 * 1000)
    for (const connection of connections) {
      const adapter = this.registry.tryGet(connection.provider)
      if (!adapter?.capabilities.reconcile || !adapter.fetchOrdersSince) continue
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
        await this.connections.touchSync(connection.id)
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        this.logger.warn(`Reconcile ${connection.provider}/${connection.id}: ${message}`)
        if (isProviderAuthError(err)) {
          await this.connections.recordAuthFailure(connection.id, message)
        } else {
          await this.prisma.appConnection.update({
            where: { id: connection.id },
            data: { lastError: message.slice(0, 2000) },
          })
        }
      }
    }
  }

  private async claimOne(): Promise<{ id: string } | null> {
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      UPDATE "WebhookReceipt"
      SET status = 'PROCESSING'::"WebhookReceiptStatus",
          attempts = attempts + 1
      WHERE id = (
        SELECT id FROM "WebhookReceipt"
        WHERE status = 'PENDING'::"WebhookReceiptStatus"
        ORDER BY "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING id
    `)
    return rows[0] ?? null
  }

  /** Exposé pour les tests. */
  async process(receiptId: string) {
    const receipt = await this.prisma.webhookReceipt.findUnique({
      where: { id: receiptId },
      include: { connection: true },
    })
    if (!receipt) return

    try {
      const adapter = this.registry.get(receipt.connection.provider)
      const topic = receipt.topic.toLowerCase()

      if (topic.includes('app/uninstalled') || topic.includes('app_uninstalled')) {
        await this.prisma.appConnection.update({
          where: { id: receipt.connectionId },
          data: { status: 'DISCONNECTED', lastError: null },
        })
      } else if (topic.includes('order') || topic.includes('orders/')) {
        const normalized = adapter.normalizeOrder(receipt.payload)
        if (topic.includes('cancel') || topic.includes('deleted')) {
          normalized.cancelled = true
        }
        await this.ingest.upsertFromNormalized({
          tenantId: receipt.connection.tenantId,
          connectionId: receipt.connectionId,
          source: receipt.connection.provider,
          order: normalized,
        })
      }

      await this.prisma.webhookReceipt.update({
        where: { id: receipt.id },
        data: { status: 'DONE', processedAt: new Date(), lastError: null },
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.logger.warn(`Webhook ${receipt.id}: ${message}`)
      if (isProviderAuthError(err)) {
        await this.connections.recordAuthFailure(receipt.connectionId, message)
      }
      const dead = receipt.attempts >= WEBHOOK_MAX_ATTEMPTS
      await this.prisma.webhookReceipt.update({
        where: { id: receipt.id },
        data: {
          status: dead ? 'DEAD' : 'PENDING',
          lastError: message.slice(0, 2000),
        },
      })
    }
  }
}
