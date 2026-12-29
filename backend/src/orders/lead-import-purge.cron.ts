import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { LeadImportService } from './lead-import.service'

/** Daily: count lead orders still hidden after the 7-day restore window. Rows stay soft-deleted. */
@Injectable()
export class LeadImportPurgeCron {
  private readonly logger = new Logger(LeadImportPurgeCron.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly leads: LeadImportService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async run() {
    await runScheduledJob('leads.import_cancel_purge', async () => {
      const all = await this.prisma.tenant.findMany({ select: { id: true }, take: 500 })
      const tenants = await scopeJobTenants(this.prisma, 'leads.import_cancel_purge', all, (t) => t.id)
      for (const t of tenants) {
        try {
          await this.leads.purgeExpiredCancelled(t.id)
        } catch (err) {
          this.logger.warn(
            `purge tenant=${t.id}: ${err instanceof Error ? err.message : String(err)}`,
          )
        }
      }
    })
  }
}
