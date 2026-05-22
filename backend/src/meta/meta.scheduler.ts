import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { MetaSyncService } from './meta-sync.service'

@Injectable()
export class MetaScheduler {
  private readonly logger = new Logger(MetaScheduler.name)

  constructor(private readonly metaSync: MetaSyncService) {}

  /** Sync horaire des métriques Meta → MetaDailyMetric (lecture dashboard depuis la DB). */
  @Cron('0 * * * *')
  async hourlyMetaSync(): Promise<void> {
    this.logger.log('[META-SYNC] Hourly cron started')
    await this.metaSync.syncAllConnected()
    this.logger.log('[META-SYNC] Hourly cron finished')
  }
}
