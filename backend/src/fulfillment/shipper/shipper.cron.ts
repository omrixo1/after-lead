import { Injectable, Logger } from '@nestjs/common'
import { Interval } from '@nestjs/schedule'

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
    await this.each(async (id) => this.shipper.syncStock(id))
  }

  @Interval(15 * 60_000)
  async reconcile() {
    await this.each(async (id) => this.shipper.reconcileOpen(id))
  }

  @Interval(60 * 60_000)
  async webhooks() {
    await this.each(async (id) => this.shipper.ensureWebhooksActive(id))
  }

  @Interval(7 * 24 * 60 * 60_000)
  async divisions() {
    await this.each(async (id) => this.shipper.refreshDivisions(id))
  }

  private async each(fn: (accountId: string, tenantId: string) => Promise<unknown>) {
    const accounts = await this.prisma.fulfillmentAccount.findMany({
      where: { provider: 'shipper', status: 'CONNECTED' },
      select: { id: true, tenantId: true },
    })
    for (const account of accounts) {
      try {
        await fn(account.id, account.tenantId)
      } catch (err) {
        this.logger.warn(`Shipper cron ${account.id}: ${err instanceof Error ? err.message : err}`)
      }
    }
  }
}
