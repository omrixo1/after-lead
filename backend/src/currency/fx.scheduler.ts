import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { FxService } from './fx.service'

@Injectable()
export class FxScheduler {
  private readonly logger = new Logger(FxScheduler.name)

  constructor(private readonly fx: FxService) {}

  @Cron('15 6 * * *')
  async refreshUsdTndDaily(): Promise<void> {
    this.logger.log('[FX] Daily USD→TND refresh')
    await this.fx.ensureTodayRate('USD', 'TND')
  }
}
