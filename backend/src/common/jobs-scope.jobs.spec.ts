import { Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { ActivityRetentionCron } from '../activity/activity-retention.cron'
import { PiiPurgeService } from '../apps/core/pii-purge.service'
import { OrderOutboxService } from '../orders/order-outbox.service'
import { ShipmentPrepareQueueService } from '../shipping/shipment-prepare-queue.service'

import { resetJobsScopeState } from './jobs-scope'

const isSql = (v: unknown): v is Prisma.Sql =>
  !!v && typeof v === 'object' && typeof (v as Prisma.Sql).sql === 'string' && Array.isArray((v as Prisma.Sql).values)

/**
 * Job-level behaviour of JOBS_TENANT_ALLOWLIST with fake Prisma clients
 * (no database): non-allowlisted tenants are skipped, an empty id list fails closed.
 */
describe('background jobs honour the tenant allowlist', () => {
  const saved = {
    d: process.env.DISABLE_BACKGROUND_JOBS,
    a: process.env.JOBS_TENANT_ALLOWLIST,
  }

  beforeEach(() => {
    resetJobsScopeState()
    process.env.DISABLE_BACKGROUND_JOBS = 'false'
    process.env.JOBS_TENANT_ALLOWLIST = 'vea,wms-demo-test'
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    for (const [k, v] of [
      ['DISABLE_BACKGROUND_JOBS', saved.d],
      ['JOBS_TENANT_ALLOWLIST', saved.a],
    ] as const) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  })

  it('activity retention purges allowlisted tenants only and logs the skip', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
    const tenants = [
      { id: 't-vea', slug: 'vea', activityLogRetentionMonths: 12 },
      { id: 't-acme', slug: 'acme', activityLogRetentionMonths: 12 },
    ]
    const prisma = {
      tenant: {
        findMany: jest.fn(async (args: { where?: { slug?: { in: string[] }; id?: { in: string[] } } }) => {
          if (args.where?.slug) return tenants.filter((t) => args.where!.slug!.in.includes(t.slug))
          if (args.where?.id) return tenants.filter((t) => args.where!.id!.in.includes(t.id))
          return tenants
        }),
      },
    }
    const activity = { purgeOlderThan: jest.fn(async () => 0) }
    const cron = new ActivityRetentionCron(prisma as never, activity as never)

    await cron.run()

    expect(activity.purgeOlderThan).toHaveBeenCalledTimes(1)
    expect(activity.purgeOlderThan).toHaveBeenCalledWith('t-vea', expect.any(Date), null)
    expect(log).toHaveBeenCalledWith('skip job=activity.retention tenant=acme (not in JOBS_TENANT_ALLOWLIST)')
  })

  it('with DISABLE_BACKGROUND_JOBS and no allowlist, nothing runs', async () => {
    process.env.DISABLE_BACKGROUND_JOBS = 'true'
    delete process.env.JOBS_TENANT_ALLOWLIST
    const prisma = { tenant: { findMany: jest.fn() } }
    const activity = { purgeOlderThan: jest.fn() }
    await new ActivityRetentionCron(prisma as never, activity as never).run()
    expect(prisma.tenant.findMany).not.toHaveBeenCalled()
    expect(activity.purgeOlderThan).not.toHaveBeenCalled()
  })

  it('with DISABLE_BACKGROUND_JOBS and an allowlist, nothing runs', async () => {
    process.env.DISABLE_BACKGROUND_JOBS = 'true'
    process.env.JOBS_TENANT_ALLOWLIST = 'vea,wms-demo-test'
    const prisma = { tenant: { findMany: jest.fn() } }
    const activity = { purgeOlderThan: jest.fn() }
    await new ActivityRetentionCron(prisma as never, activity as never).run()
    expect(prisma.tenant.findMany).not.toHaveBeenCalled()
    expect(activity.purgeOlderThan).not.toHaveBeenCalled()
  })

  it('order outbox: empty id list claims nothing; ids are pushed into the claim SQL', async () => {
    const queryRaw = jest.fn(async (..._args: unknown[]) => [])
    const prisma = { $queryRaw: queryRaw }
    const svc = new OrderOutboxService(prisma as never, {} as never)

    expect(await svc.dispatchBatch(25, [])).toBe(0)
    expect(queryRaw).not.toHaveBeenCalled()

    await svc.dispatchBatch(25, ['t-vea'])
    const sql = queryRaw.mock.calls[0]![0] as unknown as Prisma.Sql
    expect(sql.sql).toContain('"tenantId" IN (')
    expect(sql.values).toContain('t-vea')

    await svc.dispatchBatch(25, null)
    const open = queryRaw.mock.calls[1]![0] as unknown as Prisma.Sql
    expect(open.sql).not.toContain('"tenantId" IN (')
  })

  it('webhook payload purge is scoped through the tenant connections', async () => {
    const executeRaw = jest.fn(async () => 0)
    const svc = new PiiPurgeService({ $executeRaw: executeRaw } as never)

    await svc.purgeWebhookPayloads(new Date(), ['t-vea'])
    expect(executeRaw).toHaveBeenCalledTimes(2)
    for (const call of executeRaw.mock.calls as unknown as unknown[][]) {
      const fragments = call.slice(1).filter(isSql) as Prisma.Sql[]
      expect(fragments.some((f) => f.sql.includes('"AppConnection"') && f.values.includes('t-vea'))).toBe(true)
    }

    executeRaw.mockClear()
    await svc.purgeWebhookPayloads(new Date(), [])
    for (const call of executeRaw.mock.calls as unknown as unknown[][]) {
      const fragments = call.slice(1).filter(isSql) as Prisma.Sql[]
      expect(fragments.some((f) => f.sql === 'AND FALSE')).toBe(true)
    }
  })

  it('shipment prepare queue: empty id list drains nothing and never touches the DB', async () => {
    const prisma = { $queryRaw: jest.fn(), $executeRaw: jest.fn() }
    const svc = new ShipmentPrepareQueueService(prisma as never, {} as never)
    expect(await svc.drain(4, [])).toBe(0)
    expect(prisma.$queryRaw).not.toHaveBeenCalled()
    expect(prisma.$executeRaw).not.toHaveBeenCalled()
  })
})
