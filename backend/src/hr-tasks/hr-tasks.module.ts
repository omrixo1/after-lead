import { Module } from '@nestjs/common'

import { HrTasksController } from './hr-tasks.controller'
import { HrTasksService } from './hr-tasks.service'

@Module({
  controllers: [HrTasksController],
  providers: [HrTasksService],
})
export class HrTasksModule {}
