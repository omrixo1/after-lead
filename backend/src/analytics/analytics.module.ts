import { Module } from '@nestjs/common'

import { DashboardModule } from '../dashboard/dashboard.module'
import { TeamModule } from '../team/team.module'
import { AnalyticsController } from './analytics.controller'
import { AnalyticsService } from './analytics.service'

@Module({
  imports: [DashboardModule, TeamModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
