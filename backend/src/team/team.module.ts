import { Module } from '@nestjs/common'

import { PlatformAdminModule } from '../platform-admin/platform-admin.module'
import { TeamController } from './team.controller'
import { TeamService } from './team.service'

@Module({
  imports: [PlatformAdminModule],
  controllers: [TeamController],
  providers: [TeamService],
  exports: [TeamService],
})
export class TeamModule {}
