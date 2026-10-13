import { Injectable, Logger, OnModuleInit } from '@nestjs/common'

import { ConnectionsService } from '../../core/connections.service'
import { ShopifyAdapter } from './shopify.adapter'

/**
 * Au boot : si PUBLIC_API_URL a changé depuis lastRegisteredCallbackUrl,
 * ré-aligne les webhooks Shopify des connexions CONNECTED.
 */
@Injectable()
export class ShopifyWebhookBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(ShopifyWebhookBootstrapService.name)

  constructor(
    private readonly connections: ConnectionsService,
    private readonly shopify: ShopifyAdapter,
  ) {}

  async onModuleInit() {
    if (process.env.E2E_SKIP_WEBHOOK_BOOT === '1' || process.env.E2E_SKIP_WEBHOOK_BOOT === 'true') {
      this.logger.debug('Shopify webhook boot resync skipped (E2E_SKIP_WEBHOOK_BOOT)')
      return
    }
    // Ne bloque pas le boot Nest : resync en arrière-plan.
    void this.resyncStaleCallbacks().catch((err) => {
      this.logger.warn(
        `Shopify webhook boot resync failed: ${err instanceof Error ? err.message : String(err)}`,
      )
    })
  }

  async resyncStaleCallbacks(): Promise<{
    currentCallbackUrl: string
    checked: number
    synced: number
    skipped: number
    failed: number
  }> {
    const currentCallbackUrl = this.shopify.webhookCallbackUrl()
    const stale = await this.connections.listConnectedShopifyNeedingWebhookResync(currentCallbackUrl)

    if (!stale.length) {
      this.logger.log(
        `Shopify webhooks: aucune connexion CONNECTED à resync (callback=${currentCallbackUrl})`,
      )
      return { currentCallbackUrl, checked: 0, synced: 0, skipped: 0, failed: 0 }
    }

    let synced = 0
    let failed = 0
    const details: string[] = []

    for (const conn of stale) {
      const previous = conn.lastRegisteredCallbackUrl ?? '(never)'
      try {
        const result = await this.shopify.registerWebhooksDetailed(conn)
        const ok = result.results.every((r) => r.ok)
        if (ok) {
          synced += 1
          details.push(`${conn.externalAccountId}: ${previous} → ${currentCallbackUrl}`)
          await this.connections.setBootResyncError(conn.id, null)
        } else {
          failed += 1
          const err = result.results
            .filter((r) => !r.ok)
            .map((r) => `${r.topic}:${r.errors.join(',')}`)
            .join('; ')
          details.push(`${conn.externalAccountId}: FAIL ${err}`)
          await this.connections.setBootResyncError(conn.id, err)
        }
      } catch (err) {
        failed += 1
        const msg = err instanceof Error ? err.message : String(err)
        details.push(`${conn.externalAccountId}: FAIL ${msg}`)
        await this.connections.setBootResyncError(conn.id, msg)
      }
    }

    this.logger.log(
      `Shopify webhooks boot resync: checked=${stale.length} synced=${synced} failed=${failed} callback=${currentCallbackUrl}` +
        (details.length ? ` | ${details.join(' · ')}` : ''),
    )

    return {
      currentCallbackUrl,
      checked: stale.length,
      synced,
      skipped: 0,
      failed,
    }
  }
}
