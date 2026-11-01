import { Controller, Get, ServiceUnavailableException } from '@nestjs/common'

import { isBackgroundJobsDisabled } from '../common/background-jobs'
import { Public } from '../common/decorators/public.decorator'
import {
  describeDatabaseMode,
  isLocalDbHost,
  resolveRuntimeDatabaseUrl,
} from '../prisma/db-url'
import { PrismaService } from '../prisma/prisma.service'

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check() {
    const url = resolveRuntimeDatabaseUrl()
    const info = describeDatabaseMode(url)
    const remoteDb = !isLocalDbHost(info.host)

    try {
      // Table cœur : un schéma décalé (colonne/table absente) fait échouer le health → rollback deploy.
      await this.prisma.$queryRaw`SELECT 1 FROM "AuthSession" LIMIT 1`
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      throw new ServiceUnavailableException({
        ok: false,
        remoteDb,
        dbMode: info.mode,
        backgroundJobsDisabled: isBackgroundJobsDisabled(),
        db: 'unreachable_or_schema_mismatch',
        error: message.slice(0, 200),
      })
    }

    return {
      ok: true,
      remoteDb,
      dbMode: info.mode,
      backgroundJobsDisabled: isBackgroundJobsDisabled(),
      db: 'ok',
    }
  }
}
