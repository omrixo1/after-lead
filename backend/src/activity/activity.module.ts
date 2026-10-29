import { Module } from '@nestjs/common'

import { TenantContextModule } from '../common/tenant/tenant-context.module'
import { PrismaModule } from '../prisma/prisma.module'
import { ActivityController } from './activity.controller'
import { ActivityLogService } from './activity-log.service'
import { ActivityRetentionCron } from './activity-retention.cron'
import { ActivityVerifyCron } from './activity-verify.cron'

@Module({
  imports: [PrismaModule, TenantContextModule],
  controllers: [ActivityController],
  providers: [ActivityLogService, ActivityRetentionCron, ActivityVerifyCron],
  exports: [ActivityLogService],
})
export class ActivityModule {}
