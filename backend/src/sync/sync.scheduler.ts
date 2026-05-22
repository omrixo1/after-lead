import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { ChannelService } from '../channels/channel.service'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class SyncScheduler implements OnModuleInit {
  private readonly logger = new Logger(SyncScheduler.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly channelService: ChannelService,
  ) {}

  onModuleInit() {
    this.logger.log('[SYNC] Running initial sync on startup...')
    setTimeout(() => {
      void this.syncAllActiveIntegrations()
    }, 5000)
  }

  @Cron('*/5 * * * *')
  async syncAllActiveIntegrations() {
    const integrations = await this.prisma.channelIntegration.findMany({
      where: {
        status: 'CONNECTED',
        accessToken: { not: null },
      },
    })

    for (const integration of integrations) {
      try {
        this.logger.log(
          `[SYNC] Starting ${integration.type} ${integration.shopDomain ?? integration.id}`,
        )
        const updatedAtMin = integration.lastSyncAt
          ? new Date(integration.lastSyncAt.getTime() - 2 * 60 * 1000)
          : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
        await this.channelService.syncOrders(integration.id, {
          status: 'any',
          limit: 50,
          updated_at_min: updatedAtMin.toISOString(),
        })
        this.logger.log(`[SYNC] Done ${integration.shopDomain ?? integration.id}`)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        this.logger.warn(`[SYNC] Failed ${integration.shopDomain ?? integration.id}: ${msg}`)
      }
    }
  }
}
