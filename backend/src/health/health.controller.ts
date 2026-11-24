import { Controller, Get, ServiceUnavailableException, UseGuards } from '@nestjs/common'

import { SuperAdminOrTenantsManageGuard } from '../apps/guards/super-admin-or-tenants-manage.guard'
import { TOKEN_AUDIENCE_ADMIN } from '../auth/token-audience'

import { describeJobsScope } from '../common/background-jobs'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import {
  describeDatabaseMode,
  isLocalDbHost,
  isPrismaPoolTimeoutError,
  readConnectionLimit,
  resolveRuntimeDatabaseUrl,
} from '../prisma/db-url'
import { PrismaService } from '../prisma/prisma.service'
import { PrintHealthService } from '../shipping/print-health.service'

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly printHealth: PrintHealthService,
  ) {}

  /** Admin console Monitoring: renders one small label through the live PDF renderer. */
  @Get('print')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_ADMIN)
  @UseGuards(SuperAdminOrTenantsManageGuard)
  print() {
    return this.printHealth.check()
  }

  /**
   * Public liveness + DB probe. `jobsScope` says which tenants background jobs
   * run for: "off" | "allowlist" (slugs in `jobsAllowlist`, dev machines only) | "all".
   * `backgroundJobsDisabled` is true only when NO job runs (scope "off").
   */
  @Public()
  @Get()
  async check() {
    const url = resolveRuntimeDatabaseUrl()
    const info = describeDatabaseMode(url)
    const remoteDb = !isLocalDbHost(info.host)
    const connectionLimit = readConnectionLimit(url)
    const jobs = describeJobsScope()
    const backgroundJobsDisabled = jobs.jobsScope === 'off'

    try {
      // Tiny schema probe (LIMIT 1). Docker/compose healthcheck interval must stay ≥ 30s.
      await this.prisma.$queryRaw`SELECT 1 FROM "AuthSession" LIMIT 1`
    } catch (err) {
      if (isPrismaPoolTimeoutError(err)) this.prisma.logPoolTimeout(err, 'GET /health')
      const message = err instanceof Error ? err.message : String(err)
      throw new ServiceUnavailableException({
        ok: false,
        remoteDb,
        dbMode: info.mode,
        backgroundJobsDisabled,
        ...jobs,
        db: isPrismaPoolTimeoutError(err) ? 'pool_timeout' : 'unreachable_or_schema_mismatch',
        connectionLimit,
        error: message.slice(0, 200),
      })
    }

    return {
      ok: true,
      remoteDb,
      dbMode: info.mode,
      backgroundJobsDisabled,
      ...jobs,
      connectionLimit,
      db: 'ok',
    }
  }
}
