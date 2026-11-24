import { Injectable, Logger } from '@nestjs/common'
import { Interval } from '@nestjs/schedule'

import { runScheduledJob } from '../../common/run-job'
import { IntigoService } from './intigo.service'

/**
 * Polling des statuts Intigo (pas de webhooks dans l’API v3).
 * Le scheduler passe chaque minute ; chaque compte n’est interrogé que
 * lorsque sa cadence (`pollingMinutes`, défaut 15) est échue.
 */
@Injectable()
export class IntigoPollCron {
  private readonly logger = new Logger(IntigoPollCron.name)
  private running = false

  constructor(private readonly intigo: IntigoService) {}

  @Interval(60_000)
  async tick() {
    await runScheduledJob('intigo.poll', async () => {
      if (this.running) return
      this.running = true
      try {
        await this.intigo.pollDueAccounts(undefined, { jobScope: true })
      } catch (err) {
        this.logger.warn(`Intigo polling: ${err instanceof Error ? err.message : err}`)
      } finally {
        this.running = false
      }
    })
  }
}
