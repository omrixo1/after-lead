import { Injectable, Logger } from '@nestjs/common'
import { Interval } from '@nestjs/schedule'

import { withKeyedJobSlot } from '../../common/job-concurrency'
import { scopeJobTenants } from '../../common/jobs-scope'
import { runScheduledJob } from '../../common/run-job'
import { PrismaService } from '../../prisma/prisma.service'
import { ShipperService } from './shipper.service'

@Injectable()
export class ShipperCron {
  private readonly logger = new Logger(ShipperCron.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly shipper: ShipperService,
  ) {}

  @Interval(10 * 60_000)
  async stock() {
    await runScheduledJob('shipper.stock', async () => {
      // Only the 3PL mode mirrors Shipper stock; delivery-only accounts never read or write stock.
      await this.each(async (id) => this.shipper.syncStock(id), { fulfillmentOnly: true })
    })
  }

  @Interval(15 * 60_000)
  async reconcile() {
    await runScheduledJob('shipper.reconcile', async () => {
      await this.each(async (id) => this.shipper.reconcileOpen(id))
    })
  }

  /** Provider confirmation: push unsent PENDING + poll contact_task_status. */
  @Interval(5 * 60_000)
  async confirmations() {
    await runScheduledJob('shipper.confirmations', async () => {
      await this.each(async (id) => {
        await this.shipper.drainPendingConfirmations(id)
        await this.shipper.reconcileConfirmations(id)
      })
    })
  }

  @Interval(60 * 60_000)
  async webhooks() {
    await runScheduledJob('shipper.webhooks', async () => {
      await this.each(async (id) => this.shipper.ensureWebhooksActive(id))
    })
  }

  @Interval(7 * 24 * 60 * 60_000)
  async divisions() {
    await runScheduledJob('shipper.divisions', async () => {
      await this.each(async (id) => this.shipper.refreshDivisions(id))
    })
  }

  private async each(
    fn: (accountId: string, tenantId: string) => Promise<unknown>,
    opts: { fulfillmentOnly?: boolean } = {},
  ) {
    const all = await this.prisma.fulfillmentAccount.findMany({
      where: {
        provider: 'shipper',
        status: 'CONNECTED',
        ...(opts.fulfillmentOnly ? { serviceMode: 'FULFILLMENT' as const } : {}),
      },
      select: { id: true, tenantId: true },
    })
    // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (skips are logged).
    const accounts = await scopeJobTenants(this.prisma, 'shipper', all, (a) => a.tenantId)
    for (const account of accounts) {
      try {
        // One in-process holder per account — overlapping stock/reconcile ticks skip.
        await withKeyedJobSlot(`shipper.account:${account.id}`, () =>
          fn(account.id, account.tenantId),
        )
      } catch (err) {
        this.logger.warn(`Shipper cron ${account.id}: ${err instanceof Error ? err.message : err}`)
      }
    }
  }
}
