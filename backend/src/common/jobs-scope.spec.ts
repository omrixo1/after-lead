import { Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import {
  jobTenantConnectionSql,
  jobTenantIdFilter,
  jobTenantIds,
  jobTenantIdSql,
  noteJobsScope,
  resetJobsScopeState,
  scopeJobTenants,
} from './jobs-scope'
import { runScheduledJob } from './run-job'

const TENANTS = [
  { id: 't-vea', slug: 'vea' },
  { id: 't-demo', slug: 'wms-demo-test' },
  { id: 't-acme', slug: 'acme' },
]

function fakePrisma() {
  return {
    tenant: {
      findMany: jest.fn(async (args: { where: { slug?: { in: string[] }; id?: { in: string[] } } }) => {
        if (args.where.slug) return TENANTS.filter((t) => args.where.slug!.in.includes(t.slug))
        if (args.where.id) return TENANTS.filter((t) => args.where.id!.in.includes(t.id))
        return TENANTS
      }),
    },
  }
}

describe('jobs scope (allowlist)', () => {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    DISABLE: process.env.DISABLE_BACKGROUND_JOBS,
    ALLOW: process.env.JOBS_TENANT_ALLOWLIST,
  }
  let logSpy: jest.SpyInstance

  beforeEach(() => {
    resetJobsScopeState()
    process.env.DISABLE_BACKGROUND_JOBS = 'false'
    process.env.JOBS_TENANT_ALLOWLIST = 'vea,wms-demo-test'
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
  })

  afterEach(() => {
    logSpy.mockRestore()
    jest.restoreAllMocks()
    for (const [key, name] of [
      ['NODE_ENV', 'NODE_ENV'],
      ['DISABLE', 'DISABLE_BACKGROUND_JOBS'],
      ['ALLOW', 'JOBS_TENANT_ALLOWLIST'],
    ] as const) {
      const v = saved[key]
      if (v === undefined) delete process.env[name]
      else process.env[name] = v
    }
  })

  it('jobTenantIds resolves slugs → ids, unknown slugs are ignored (cached)', async () => {
    process.env.JOBS_TENANT_ALLOWLIST = 'vea,ghost'
    const prisma = fakePrisma()
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
    expect(await jobTenantIds(prisma as never)).toEqual(['t-vea'])
    expect(await jobTenantIds(prisma as never)).toEqual(['t-vea'])
    expect(prisma.tenant.findMany).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"ghost"'))
  })

  it('jobTenantIds is null (no restriction) when there is no allowlist', async () => {
    delete process.env.JOBS_TENANT_ALLOWLIST
    const prisma = fakePrisma()
    expect(await jobTenantIds(prisma as never)).toBeNull()
    expect(prisma.tenant.findMany).not.toHaveBeenCalled()
  })

  it('scopeJobTenants keeps allowlisted tenants and logs every skipped one (throttled)', async () => {
    const prisma = fakePrisma()
    const rows = [
      { tenantId: 't-vea', n: 1 },
      { tenantId: 't-acme', n: 2 },
      { tenantId: 't-demo', n: 3 },
      { tenantId: 't-acme', n: 4 },
    ]
    const kept = await scopeJobTenants(prisma as never, 'shipper', rows, (r) => r.tenantId)
    expect(kept.map((r) => r.n)).toEqual([1, 3])
    expect(logSpy).toHaveBeenCalledWith(
      'skip job=shipper tenant=acme (not in JOBS_TENANT_ALLOWLIST)',
    )
    expect(logSpy).toHaveBeenCalledTimes(1)

    // Same skip again within the throttle window → no second line.
    await scopeJobTenants(prisma as never, 'shipper', rows, (r) => r.tenantId)
    expect(logSpy).toHaveBeenCalledTimes(1)
    // Other job → logged separately.
    await scopeJobTenants(prisma as never, 'intigo.poll', rows, (r) => r.tenantId)
    expect(logSpy).toHaveBeenCalledTimes(2)
  })

  it('scopeJobTenants is a no-op without an allowlist', async () => {
    delete process.env.JOBS_TENANT_ALLOWLIST
    const prisma = fakePrisma()
    const rows = [{ tenantId: 't-acme' }]
    expect(await scopeJobTenants(prisma as never, 'x', rows, (r) => r.tenantId)).toBe(rows)
    expect(logSpy).not.toHaveBeenCalled()
  })

  it('query helpers', () => {
    expect(jobTenantIdFilter(null)).toEqual({})
    expect(jobTenantIdFilter(['a'])).toEqual({ tenantId: { in: ['a'] } })

    expect(jobTenantIdSql(null, '"tenantId"')).toBe(Prisma.empty)
    const some = jobTenantIdSql(['a', 'b'], 'ap."tenantId"')
    expect(some.sql).toContain('ap."tenantId" IN (')
    expect(some.values).toEqual(['a', 'b'])
    expect(jobTenantIdSql([], '"tenantId"').sql).toBe('AND FALSE')
    expect(() => jobTenantIdSql(['a'], '"tenantId"; DROP TABLE x')).toThrow(/unsafe/)

    const conn = jobTenantConnectionSql(['a'])
    expect(conn.sql).toContain('"AppConnection"')
    expect(conn.values).toEqual(['a'])
    expect(jobTenantConnectionSql([]).sql).toBe('AND FALSE')
    expect(jobTenantConnectionSql(null)).toBe(Prisma.empty)
  })

  it('noteJobsScope logs one throttled restriction line per job', () => {
    noteJobsScope('order.sla')
    noteJobsScope('order.sla')
    expect(logSpy).toHaveBeenCalledTimes(1)
    expect(logSpy.mock.calls[0]![0]).toMatch(
      /job=order\.sla restricted to JOBS_TENANT_ALLOWLIST=\[vea, wms-demo-test\] — all other tenants skipped/,
    )
  })

  it('runScheduledJob: off → body not run; allowlist → body runs', async () => {
    const body = jest.fn(async () => undefined)
    process.env.DISABLE_BACKGROUND_JOBS = 'true'
    delete process.env.JOBS_TENANT_ALLOWLIST
    await runScheduledJob('t.off', body)
    expect(body).not.toHaveBeenCalled()

    process.env.DISABLE_BACKGROUND_JOBS = 'true'
    process.env.JOBS_TENANT_ALLOWLIST = 'vea'
    await runScheduledJob('t.off-allowlist', body)
    expect(body).not.toHaveBeenCalled()

    process.env.DISABLE_BACKGROUND_JOBS = 'false'
    process.env.JOBS_TENANT_ALLOWLIST = 'vea'
    await runScheduledJob('t.allow', body)
    expect(body).toHaveBeenCalledTimes(1)
  })
})
