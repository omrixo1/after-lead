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
      },
      select: {
        id: true,
        type: true,
        shopDomain: true,
        accessToken: true,
        apiKey: true,
        apiSecret: true,
        lastSyncAt: true,
      },
    })

    for (const integration of integrations) {
      if (!this.channelService.integrationHasSyncCredentials(integration)) {
        continue
      }
      try {
        this.logger.log(
          `[SYNC] Starting ${integration.type} ${integration.shopDomain ?? integration.id}`,
        )
        const params = this.channelService.buildOrderSyncParams(
          integration.type,
          integration.lastSyncAt,
        )
        await this.channelService.syncOrders(integration.id, params)
        this.logger.log(`[SYNC] Done ${integration.shopDomain ?? integration.id}`)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        this.logger.warn(`[SYNC] Failed ${integration.shopDomain ?? integration.id}: ${msg}`)
      }
    }
  }
}
