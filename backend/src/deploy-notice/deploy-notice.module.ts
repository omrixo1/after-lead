import { Module } from '@nestjs/common'

import { DeployNoticeController } from './deploy-notice.controller'
import { DeployNoticeService } from './deploy-notice.service'

@Module({
  controllers: [DeployNoticeController],
  providers: [DeployNoticeService],
  exports: [DeployNoticeService],
})
export class DeployNoticeModule {}
