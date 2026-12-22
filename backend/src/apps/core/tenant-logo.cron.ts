import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { runScheduledJob } from '../../common/run-job'
import { ShopifyLogoSyncService } from '../providers/shopify/shopify-logo-sync.service'

/** Daily refresh of Tenant.logoUrl from Shopify Brand GraphQL (squareLogo / logo). */
@Injectable()
export class TenantLogoCron {
  private readonly logger = new Logger(TenantLogoCron.name)

  constructor(private readonly logos: ShopifyLogoSyncService) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async nightly() {
    await runScheduledJob('tenant.logo.refresh', async () => {
      const { ok, fail } = await this.logos.refreshAllConnected()
      this.logger.log(`tenant logo refresh ok=${ok} fail=${fail}`)
    })
  }
}
