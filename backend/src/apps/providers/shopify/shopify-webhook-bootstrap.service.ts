import { Injectable, Logger, OnModuleInit } from '@nestjs/common'

import { obsText } from '../../../common/api-text'
import { getExternalWebhookMutationBlockReason } from '../../../common/external-webhook-guard'
import { AppsObservabilityService } from '../../core/apps-observability.service'
import { ConnectionsService } from '../../core/connections.service'
import { NotificationsService } from '../../core/notifications.service'
import { PublicApiUrlService } from '../../core/public-api-url.service'
import { ShopifyAdapter } from './shopify.adapter'

/**
 * Au boot : si PUBLIC_API_URL a changé depuis lastRegisteredCallbackUrl,
 * ré-aligne les webhooks Shopify des connexions CONNECTED —
 * uniquement en production sur https://api.afterlead.io (jamais local / remote DB).
 */
@Injectable()
export class ShopifyWebhookBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(ShopifyWebhookBootstrapService.name)

  constructor(
    private readonly connections: ConnectionsService,
    private readonly shopify: ShopifyAdapter,
    private readonly publicApi: PublicApiUrlService,
    private readonly observability: AppsObservabilityService,
    private readonly notifications: NotificationsService,
  ) {}

  async onModuleInit() {
    if (process.env.E2E_SKIP_WEBHOOK_BOOT === '1' || process.env.E2E_SKIP_WEBHOOK_BOOT === 'true') {
      this.logger.debug('Shopify webhook boot resync skipped (E2E_SKIP_WEBHOOK_BOOT)')
      return
    }
    const guard = getExternalWebhookMutationBlockReason(this.publicApi.getBaseUrl())
    if (guard) {
      this.logger.log(guard)
      return
    }
    // Ne bloque pas le boot Nest : resync en arrière-plan (après listen + health public).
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
    const guard = getExternalWebhookMutationBlockReason(this.publicApi.getBaseUrl())
    if (guard) {
      this.logger.log(guard)
      return {
        currentCallbackUrl: this.publicApi.webhookCallbackUrl(),
        checked: 0,
        synced: 0,
        skipped: 0,
        failed: 0,
      }
    }

    const blocked = this.publicApi.getBlockedReason()
    if (blocked) {
      this.logger.error(`CRITICAL: Shopify webhook boot resync ABORTED — ${blocked}`)
      this.observability.reportRuntimeAlert({
        severity: 'P0',
        code: 'public_api_url_blocked',
        ...obsText('title', 'apps.obs.publicApiBlockedNoResync'),
        detail: blocked,
        href: '/monitoring',
      })
      await this.notifications
        .notifyPlatformAdmins({
          type: 'public_api_url_blocked',
          title: 'PUBLIC_API_URL bloquée',
          body: blocked,
          href: '/monitoring',
        })
        .catch(() => undefined)
      return {
        currentCallbackUrl: this.publicApi.webhookCallbackUrl(),
        checked: 0,
        synced: 0,
        skipped: 0,
        failed: 0,
      }
    }

    const currentCallbackUrl = this.publicApi.webhookCallbackUrl()
    const stale = await this.connections.listConnectedShopifyNeedingWebhookResync((c) =>
      this.publicApi.webhookCallbackUrl(c),
    )

    if (!stale.length) {
      this.logger.log(
        `Shopify webhooks: aucune connexion CONNECTED à resync (callback=${currentCallbackUrl})`,
      )
      return { currentCallbackUrl, checked: 0, synced: 0, skipped: 0, failed: 0 }
    }

    // Attendre que Nest + tunnel public répondent avant de toucher Shopify.
    const reachable = await this.publicApi.waitUntilPublicHealthReachable({
      maxWaitMs: 20_000,
      timeoutMs: 5_000,
      intervalMs: 500,
    })
    if (!reachable) {
      const detail =
        `GET ${this.publicApi.getBaseUrl()}/health unreachable (timeout 5s, waited 20s). ` +
        `Refusing to rewrite ${stale.length} Shopify webhook subscription(s). ` +
        `Expected callback=${currentCallbackUrl}. Fix named tunnel / PUBLIC_API_URL before restart.`
      this.logger.error(`CRITICAL: ${detail}`)
      this.observability.reportRuntimeAlert({
        severity: 'P0',
        code: 'public_api_url_unreachable',
        ...obsText('title', 'apps.obs.publicApiUnreachable'),
        detail,
        href: '/monitoring',
        meta: {
          publicApiUrl: this.publicApi.getBaseUrl(),
          expectedCallbackUrl: currentCallbackUrl,
          staleCount: stale.length,
        },
      })
      await this.notifications
        .notifyPlatformAdmins({
          type: 'public_api_url_unreachable',
          title: 'PUBLIC_API_URL unreachable — webhooks non modifiés',
          body: detail,
          href: '/monitoring',
          emailSubject: '[After Lead] PUBLIC_API_URL unreachable — webhook resync aborted',
        })
        .catch(() => undefined)
      return {
        currentCallbackUrl,
        checked: stale.length,
        synced: 0,
        skipped: stale.length,
        failed: 0,
      }
    }

    let synced = 0
    let failed = 0
    const details: string[] = []

    for (const conn of stale) {
      const previous = conn.lastRegisteredCallbackUrl ?? '(never)'
      try {
        this.publicApi.assertUsableForWebhookRegistration()
        const result = await this.shopify.registerWebhooksDetailed(conn)
        const ok = result.results.every((r) => r.ok)
        if (ok) {
          synced += 1
          details.push(`${conn.externalAccountId}: ${previous} → ${this.publicApi.webhookCallbackUrl(conn)}`)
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
