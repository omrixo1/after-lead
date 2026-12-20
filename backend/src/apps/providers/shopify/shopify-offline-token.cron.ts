import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { runScheduledJob } from '../../../common/run-job'
import { ShopifyOfflineTokenService } from './shopify-offline-token.service'

/** Refresh Shopify expiring offline tokens before the 1 h access token / 90 d refresh token lapse. */
@Injectable()
export class ShopifyOfflineTokenCron {
  private readonly logger = new Logger(ShopifyOfflineTokenCron.name)

  constructor(private readonly tokens: ShopifyOfflineTokenService) {}

  @Cron('*/10 * * * *')
  async tick() {
    await runScheduledJob('shopify.offlineToken.refresh', async () => {
      const res = await this.tokens.refreshDueConnections()
      if (res.refreshed || res.reconnect || res.failed) {
        this.logger.log(
          `shopify token refresh checked=${res.checked} refreshed=${res.refreshed} reconnect=${res.reconnect} failed=${res.failed}`,
        )
      }
    })
  }
}
