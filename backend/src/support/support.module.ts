import { Module } from '@nestjs/common'

import { PlatformAdminModule } from '../platform-admin/platform-admin.module'

import { BugReportStorageService } from './bug-report-storage.service'
import { BugReportsController } from './bug-reports.controller'
import { BugReportsService } from './bug-reports.service'
import { PlatformBugReportsController } from './platform-bug-reports.controller'

@Module({
  imports: [PlatformAdminModule],
  controllers: [BugReportsController, PlatformBugReportsController],
  providers: [BugReportsService, BugReportStorageService],
  exports: [BugReportsService],
})
export class SupportModule {}

