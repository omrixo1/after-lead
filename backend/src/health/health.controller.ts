import { readFileSync } from 'fs'

import { Controller, Get, ServiceUnavailableException, UseGuards } from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'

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
  readEffectiveRuntimeConnectionLimit,
  resolveRuntimeDatabaseUrl,
} from '../prisma/db-url'
import { PrismaService } from '../prisma/prisma.service'
import { PrintHealthService } from '../shipping/print-health.service'
import { DeployNoticeService } from '../deploy-notice/deploy-notice.service'

type HealthOkBody = {
  ok: true
  remoteDb: boolean
  dbMode: ReturnType<typeof describeDatabaseMode>['mode']
  backgroundJobsDisabled: boolean
  jobsScope: 'off' | 'all' | 'allowlist'
  jobsAllowlist: string[]
  connectionLimit: number | null
  db: 'ok'
  version: string | null
  deploying: boolean
  deployStartedAt: string | null
  cached?: boolean
}

/** Git SHA currently deployed. Prod writes `/var/www/after-lead/DEPLOYED_SHA`. */
export function readDeployedVersion(): string | null {
  const fromEnv = process.env.DEPLOYED_SHA?.trim()
  if (fromEnv) return fromEnv
  const paths = [
    process.env.DEPLOYED_SHA_FILE,
    '/app/DEPLOYED_SHA',
    '/var/www/after-lead/DEPLOYED_SHA',
  ]
  for (const path of paths) {
    if (!path) continue
    try {
      const value = readFileSync(path, 'utf8').trim()
      if (value) return value
    } catch {
      // Missing file is normal in local dev.
    }
  }
  return null
}

@Controller('health')
export class HealthController {
  /** Avoid stacking SELECT 1 on a saturated 5-conn pool (1s TTL). */
  private okCache: { at: number; body: HealthOkBody } | null = null

  constructor(
    private readonly prisma: PrismaService,
    private readonly printHealth: PrintHealthService,
    private readonly deployNotice: DeployNoticeService,
  ) {}

  /** Admin console Monitoring: renders one small label through the live PDF renderer. */
  @OwnerOnly('platform print health')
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
  async check(): Promise<HealthOkBody> {
    const url = resolveRuntimeDatabaseUrl()
    const info = describeDatabaseMode(url)
    const remoteDb = !isLocalDbHost(info.host)
    const connectionLimit = readEffectiveRuntimeConnectionLimit(url)
    const jobs = describeJobsScope()
    const backgroundJobsDisabled = jobs.jobsScope === 'off'
    const version = readDeployedVersion()
    const notice = this.deployNotice.snapshot()
    const cached = this.okCache
    if (cached && Date.now() - cached.at < 1000) {
      return {
        ...cached.body,
        version,
        deploying: notice.deploying,
        deployStartedAt: notice.startedAt,
        cached: true,
      }
    }

    try {
      // Cheap liveness probe (no table scan). Docker/compose healthcheck interval must stay ≥ 30s.
      await this.prisma.$queryRaw`SELECT 1`
    } catch (err) {
      this.okCache = null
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
        version,
        deploying: notice.deploying,
        deployStartedAt: notice.startedAt,
        error: message.slice(0, 200),
      })
    }

    const body: HealthOkBody = {
      ok: true,
      remoteDb,
      dbMode: info.mode,
      backgroundJobsDisabled,
      ...jobs,
      connectionLimit,
      db: 'ok',
      version,
      deploying: notice.deploying,
      deployStartedAt: notice.startedAt,
    }
    this.okCache = { at: Date.now(), body }
    return body
  }
}
