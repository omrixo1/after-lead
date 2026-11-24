import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { jobTenantConnectionSql, jobTenantIds } from '../../common/jobs-scope'
import { runScheduledJob } from '../../common/run-job'
import { PrismaService } from '../../prisma/prisma.service'

export const DONE_PAYLOAD_RETENTION_MS = 7 * 24 * 60 * 60 * 1000
export const FAILED_PAYLOAD_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

@Injectable()
export class PiiPurgeService {
  private readonly logger = new Logger(PiiPurgeService.name)

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async cronPurge() {
    await runScheduledJob('pii.purge', async () => {
      if (process.env.PII_PURGE_DISABLED === '1' || process.env.PII_PURGE_DISABLED === 'true') return
      // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (see jobs-scope).
      const tenantIds = await jobTenantIds(this.prisma)
      const result = await this.purgeWebhookPayloads(new Date(), tenantIds)
      if (result.done + result.failedDead > 0) {
        this.logger.log(
          `PII purge webhook payloads: done=${result.done} failed/dead=${result.failedDead}`,
        )
      }
    })
  }

  async purgeWebhookPayloads(now = new Date(), tenantIds: string[] | null = null) {
    const doneBefore = new Date(now.getTime() - DONE_PAYLOAD_RETENTION_MS)
    const failedBefore = new Date(now.getTime() - FAILED_PAYLOAD_RETENTION_MS)
    // WebhookReceipt has no tenantId: scope through its connection.
    const scope = jobTenantConnectionSql(tenantIds)

    const done = await this.prisma.$executeRaw`
      UPDATE "WebhookReceipt"
      SET payload = NULL
      WHERE status = 'DONE'::"WebhookReceiptStatus"
        AND "processedAt" IS NOT NULL
        AND "processedAt" <= ${doneBefore}
        AND payload IS NOT NULL
        ${scope}
    `

    const failedDead = await this.prisma.$executeRaw`
      UPDATE "WebhookReceipt"
      SET payload = NULL
      WHERE status IN ('FAILED'::"WebhookReceiptStatus", 'DEAD'::"WebhookReceiptStatus")
        AND "createdAt" <= ${failedBefore}
        AND payload IS NOT NULL
        ${scope}
    `

    return { done: Number(done), failedDead: Number(failedDead) }
  }
}
