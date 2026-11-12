import { Injectable, Logger } from '@nestjs/common'
import { Interval } from '@nestjs/schedule'

import { runScheduledJob } from '../common/run-job'
import { ConfirmationService } from './confirmation.service'

/**
 * Every minute: ONLINE confirmation agents without queue activity for the tenant's inactiveAfterMinutes (tab closed,
 * network lost) are marked OFFLINE: their held callbacks are released and their dispatch rules apply
 * the tenant's inactiveFallback.
 * They are back ONLINE on their next queue activity while their session is running.
 */
@Injectable()
export class ConfirmationPresenceCron {
  private readonly logger = new Logger(ConfirmationPresenceCron.name)

  constructor(private readonly confirmation: ConfirmationService) {}

  @Interval(60_000)
  async tick(): Promise<void> {
    await runScheduledJob('confirmation.staleAgents', async () => {
      try {
        const marked = await this.confirmation.markStaleAgentsOffline(new Date())
        if (marked > 0) this.logger.log(`${marked} inactive agent(s) marked offline`)
      } catch (err) {
        this.logger.warn(`Stale agent sweep failed: ${err instanceof Error ? err.message : err}`)
      }
    })
  }
}
