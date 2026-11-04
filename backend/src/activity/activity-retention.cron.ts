import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { ActivityLogService } from './activity-log.service'

/** Quotidien : signaler les volumes hors rétention (purge ops après export froid). */
@Injectable()
export class ActivityRetentionCron {
  private readonly logger = new Logger(ActivityRetentionCron.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityLogService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async run() {
    await runScheduledJob('activity.retention', async () => {
      if (process.env.ACTIVITY_RETENTION_CRON === '0') return
      const tenants = await this.prisma.tenant.findMany({
        select: { id: true, activityLogRetentionMonths: true },
        take: 500,
      })
      for (const t of tenants) {
        const months = t.activityLogRetentionMonths ?? 24
        const cutoff = new Date()
        cutoff.setUTCMonth(cutoff.getUTCMonth() - months)
        try {
          await this.activity.purgeOlderThan(t.id, cutoff, null)
        } catch (err) {
          this.logger.warn(
            `retention tenant=${t.id}: ${err instanceof Error ? err.message : String(err)}`,
          )
        }
      }
    })
  }
}
