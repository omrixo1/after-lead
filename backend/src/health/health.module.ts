import { Module } from '@nestjs/common'

import { DeployNoticeModule } from '../deploy-notice/deploy-notice.module'
import { PdfModule } from '../shipping/pdf.module'
import { HealthController } from './health.controller'

@Module({
  imports: [PdfModule, DeployNoticeModule],
  controllers: [HealthController],
})
export class HealthModule {}
