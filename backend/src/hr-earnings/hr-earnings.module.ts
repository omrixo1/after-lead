import { Module } from '@nestjs/common'

import { HrEarningsController } from './hr-earnings.controller'
import { HrEarningsService } from './hr-earnings.service'
import { HrPortalController } from './hr-portal.controller'

@Module({
  controllers: [HrEarningsController, HrPortalController],
  providers: [HrEarningsService],
  exports: [HrEarningsService],
})
export class HrEarningsModule {}
