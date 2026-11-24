import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { ActivityLogService } from './activity-log.service'

/** Vérification quotidienne de la chaîne de hachage (alerte log). */
@Injectable()
export class ActivityVerifyCron {
  private readonly logger = new Logger(ActivityVerifyCron.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityLogService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_5AM)
  async run() {
    await runScheduledJob('activity.verify', async () => {
      if (process.env.ACTIVITY_VERIFY_CRON === '0') return
      const all = await this.prisma.tenantAuditChain.findMany({
        select: { tenantId: true },
        take: 500,
      })
      // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (skips are logged).
      const tenants = await scopeJobTenants(this.prisma, 'activity.verify', all, (t) => t.tenantId)
      for (const t of tenants) {
        const res = await this.activity.verifyChain(t.tenantId, { limit: 2_000 })
        if (!res.ok) {
          this.logger.error(
            `HASH_CHAIN_BROKEN tenant=${t.tenantId} brokenAt=${res.brokenAt} checked=${res.checked}`,
          )
        }
      }
    })
  }
}
