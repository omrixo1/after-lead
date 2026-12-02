import { Injectable, Logger } from '@nestjs/common'
import { Interval } from '@nestjs/schedule'

import { runScheduledJob } from '../../common/run-job'
import { IntigoService } from './intigo.service'
import { IntigoWebhookService } from './intigo-webhook.service'

/**
 * Intigo status: webhooks are primary. This cron:
 * 1) drains the webhook inbox (async apply),
 * 2) runs a 6 h safety-net poll only when webhooks are silent.
 */
@Injectable()
export class IntigoPollCron {
  private readonly logger = new Logger(IntigoPollCron.name)
  private running = false

  constructor(
    private readonly intigo: IntigoService,
    private readonly webhooks: IntigoWebhookService,
  ) {}

  @Interval(60_000)
  async tick() {
    await runScheduledJob('intigo.poll', async () => {
      if (this.running) return
      this.running = true
      try {
        await this.webhooks.processPending(50)
        await this.intigo.pollDueAccounts(undefined, { jobScope: true })
      } catch (err) {
        this.logger.warn(`Intigo polling: ${err instanceof Error ? err.message : err}`)
      } finally {
        this.running = false
      }
    })
  }
}
