import { Module } from '@nestjs/common'

import { AdminOverviewController } from './admin-overview.controller'
import { AdminOverviewService } from './admin-overview.service'
import { AdminUsersController } from './admin-users.controller'
import { AdminUsersService } from './admin-users.service'

@Module({
  controllers: [AdminUsersController, AdminOverviewController],
  providers: [AdminUsersService, AdminOverviewService],
})
export class AdminModule {}
