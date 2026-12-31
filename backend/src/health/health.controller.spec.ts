import { GUARDS_METADATA } from '@nestjs/common/constants'
import { ServiceUnavailableException } from '@nestjs/common'

import { SuperAdminOrTenantsManageGuard } from '../apps/guards/super-admin-or-tenants-manage.guard'
import { TOKEN_AUDIENCE_ADMIN } from '../auth/token-audience'
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator'
import { REQUIRE_AUDIENCE_KEY } from '../common/decorators/require-audience.decorator'

import { HealthController } from './health.controller'

function noticeStub() {
  return { snapshot: () => ({ deploying: false, startedAt: null, event: null }) }
}

describe('HealthController', () => {
  const prisma = {
    $queryRaw: jest.fn(),
    logPoolTimeout: jest.fn(),
  }

  beforeEach(() => {
    prisma.$queryRaw.mockReset()
    prisma.logPoolTimeout.mockReset()
  })

  it('returns ok when the SELECT 1 probe succeeds', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }])
    const ctrl = new HealthController(prisma as never, {} as never, noticeStub() as never)
    const res = await ctrl.check()
    expect(res.ok).toBe(true)
    expect(res.db).toBe('ok')
    expect(res).toHaveProperty('version')
    expect(prisma.$queryRaw).toHaveBeenCalled()
  })

  describe('jobs scope', () => {
    const saved = {
      d: process.env.DISABLE_BACKGROUND_JOBS,
      a: process.env.JOBS_TENANT_ALLOWLIST,
    }
    afterEach(() => {
      for (const [k, v] of [
        ['DISABLE_BACKGROUND_JOBS', saved.d],
        ['JOBS_TENANT_ALLOWLIST', saved.a],
      ] as const) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
    })

    it('reports jobsScope "allowlist" + slugs when jobs are enabled', async () => {
      process.env.DISABLE_BACKGROUND_JOBS = 'false'
      process.env.JOBS_TENANT_ALLOWLIST = 'vea,wms-demo-test'
      prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }])
      const res = await new HealthController(prisma as never, {} as never, noticeStub() as never).check()
      expect(res).toMatchObject({
        jobsScope: 'allowlist',
        jobsAllowlist: ['vea', 'wms-demo-test'],
        backgroundJobsDisabled: false,
      })
    })

    it('reports jobsScope "off" when DISABLE_BACKGROUND_JOBS is set, even with an allowlist', async () => {
      process.env.DISABLE_BACKGROUND_JOBS = 'true'
      process.env.JOBS_TENANT_ALLOWLIST = 'vea,wms-demo-test'
      prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }])
      const res = await new HealthController(prisma as never, {} as never, noticeStub() as never).check()
      expect(res).toMatchObject({ jobsScope: 'off', jobsAllowlist: [], backgroundJobsDisabled: true })
    })

    it('reports jobsScope "off" by default when jobs are disabled', async () => {
      process.env.DISABLE_BACKGROUND_JOBS = 'true'
      delete process.env.JOBS_TENANT_ALLOWLIST
      prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }])
      const res = await new HealthController(prisma as never, {} as never, noticeStub() as never).check()
      expect(res).toMatchObject({ jobsScope: 'off', jobsAllowlist: [], backgroundJobsDisabled: true })
    })
  })

  it('throws 503 when the DB probe fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('Can\'t reach database server'))
    const ctrl = new HealthController(prisma as never, {} as never, noticeStub() as never)
    await expect(ctrl.check()).rejects.toBeInstanceOf(ServiceUnavailableException)
  })

  it('/health/print is admin-only (admin token + SUPER_ADMIN or TENANTS_MANAGE), never public', () => {
    const handler = HealthController.prototype.print
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined()
    expect(Reflect.getMetadata(REQUIRE_AUDIENCE_KEY, handler)).toEqual([TOKEN_AUDIENCE_ADMIN])
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([SuperAdminOrTenantsManageGuard])
  })

  it('/health/print returns the print check', async () => {
    const check = jest.fn().mockResolvedValue({ ok: true, ms: 12 })
    const ctrl = new HealthController(prisma as never, { check } as never, noticeStub() as never)
    await expect(ctrl.print()).resolves.toEqual({ ok: true, ms: 12 })
  })
})
