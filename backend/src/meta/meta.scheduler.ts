import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { MetaSyncService } from './meta-sync.service'
import { MetaService } from './meta.service'

@Injectable()
export class MetaScheduler {
  private readonly logger = new Logger(MetaScheduler.name)

  constructor(
    private readonly metaSync: MetaSyncService,
    private readonly meta: MetaService,
  ) {}

  /** Sync horaire des métriques Meta → MetaDailyMetric (lecture dashboard depuis la DB). */
  @Cron('0 * * * *')
  async hourlyMetaSync(): Promise<void> {
    this.logger.log('[META-SYNC] Hourly cron started')
    await this.metaSync.syncAllConnected()
    this.logger.log('[META-SYNC] Hourly cron finished')
  }

  /** Renouvellement automatique des tokens Meta (< 30 jours restants). */
  @Cron('15 3 * * *')
  async dailyTokenRefresh(): Promise<void> {
    this.logger.log('[META-TOKEN] Daily token refresh started')
    await this.meta.refreshAllNearExpiryTokens()
    this.logger.log('[META-TOKEN] Daily token refresh finished')
  }
}
