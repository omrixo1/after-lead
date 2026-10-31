import { Controller, Get } from '@nestjs/common'

import { isBackgroundJobsDisabled } from '../common/background-jobs'
import { Public } from '../common/decorators/public.decorator'
import {
  describeDatabaseMode,
  isLocalDbHost,
  resolveRuntimeDatabaseUrl,
} from '../prisma/db-url'

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check() {
    const url = resolveRuntimeDatabaseUrl()
    const info = describeDatabaseMode(url)
    const remoteDb = !isLocalDbHost(info.host)
    return {
      ok: true,
      remoteDb,
      dbMode: info.mode,
      backgroundJobsDisabled: isBackgroundJobsDisabled(),
    }
  }
}
