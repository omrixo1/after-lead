import { Injectable, Logger } from '@nestjs/common'
import { Interval } from '@nestjs/schedule'

import { runScheduledJob } from '../common/run-job'
import { ConfirmationClaimService } from './confirmation-claim.service'
import { ConfirmationService } from './confirmation.service'
import { LOCK_EXPIRY_SWEEP_MS } from './confirmation.types'

/**
 * Every minute: ONLINE confirmation agents without queue activity for the tenant's inactiveAfterMinutes (tab closed,
 * network lost) are marked OFFLINE: their held callbacks are released and their dispatch rules apply
 * the tenant's inactiveFallback.
 * They are back ONLINE on their next queue activity while their session is running.
 *
 * Every ~20s: expire soft leases (CURRENT/PREFETCH/phone) so crashed agents release without waiting for /next.
 */
@Injectable()
export class ConfirmationPresenceCron {
  private readonly logger = new Logger(ConfirmationPresenceCron.name)

  constructor(
    private readonly confirmation: ConfirmationService,
    private readonly claim: ConfirmationClaimService,
  ) {}

  @Interval(60_000)
  async tick(): Promise<void> {
    await runScheduledJob('confirmation.staleAgents', async () => {
      try {
        const marked = await this.confirmation.markStaleAgentsOffline(new Date(), {
          jobScope: true,
        })
        if (marked > 0) this.logger.log(`${marked} inactive agent(s) marked offline`)
      } catch (err) {
        this.logger.warn(`Stale agent sweep failed: ${err instanceof Error ? err.message : err}`)
      }
    })
  }

  @Interval(LOCK_EXPIRY_SWEEP_MS)
  async sweepExpiredLeases(): Promise<void> {
    await runScheduledJob('confirmation.expireLeases', async () => {
      try {
        const { locks, phones } = await this.claim.releaseExpired({ jobScope: true })
        if (locks > 0 || phones > 0) {
          this.logger.log(`Expired leases: locks=${locks} phones=${phones}`)
        }
      } catch (err) {
        this.logger.warn(`Lease expiry sweep failed: ${err instanceof Error ? err.message : err}`)
      }
    })
  }
}
