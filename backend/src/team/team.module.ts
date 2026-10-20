import { Module } from '@nestjs/common'

import { PlatformAdminModule } from '../platform-admin/platform-admin.module'
import { TeamController } from './team.controller'
import { PresenceCron } from './presence.cron'
import { TeamService } from './team.service'

@Module({
  imports: [PlatformAdminModule],
  controllers: [TeamController],
  providers: [TeamService, PresenceCron],
  exports: [TeamService],
})
export class TeamModule {}
