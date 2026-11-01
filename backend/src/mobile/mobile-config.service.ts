import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  needsForceUpdate,
  type StaffAppConfigDto,
} from '@afterlead/shared'

import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class MobileConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async getConfig(args: {
    tenantId?: string | null
    appVersion?: string
  }): Promise<StaffAppConfigDto> {
    const minAppVersion =
      this.config.get<string>('MOBILE_MIN_APP_VERSION')?.trim() || '1.0.0'
    const latestAppVersion =
      this.config.get<string>('MOBILE_LATEST_APP_VERSION')?.trim() || minAppVersion

    let wmsEnabled = false
    let lotsEnabled = true
    if (args.tenantId) {
      const inv = await this.prisma.tenantInventorySettings.findUnique({
        where: { tenantId: args.tenantId },
        select: { wmsEnabled: true },
      })
      wmsEnabled = Boolean(inv?.wmsEnabled)
      const ship = await this.prisma.tenantShippingSettings.findUnique({
        where: { tenantId: args.tenantId },
        select: { lotsEnabled: true },
      })
      lotsEnabled = ship?.lotsEnabled !== false
    }

    return {
      minAppVersion,
      latestAppVersion,
      forceUpdate: needsForceUpdate(args.appVersion, minAppVersion),
      features: {
        wmsEnabled,
        lotsEnabled,
        confirmationEnabled: true,
        pushEnabled: Boolean(
          this.config.get('FCM_PROJECT_ID') &&
            this.config.get('FCM_SERVICE_ACCOUNT_JSON'),
        ),
        offlineQueueEnabled: true,
      },
      accessTokenTtlSec: 15 * 60,
    }
  }
}
