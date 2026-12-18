import { PresenceCron } from './presence.cron'
import {
  MEMBERSHIP_LAST_SEEN_WRITE_MS,
  resetMembershipLastSeenMemoryForTests,
  TeamService,
} from './team.service'

/**
 * Heartbeat throttle: memory is set only after a DB write. Skip paths must not
 * refresh the map or lastSeenAt goes stale and markIdleMembersAbsent flaps.
 */
describe('TeamService.heartbeat throttle', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-12-18T12:00:00.000Z'))
    resetMembershipLastSeenMemoryForTests()
  })

  afterEach(() => {
    jest.useRealTimers()
    resetMembershipLastSeenMemoryForTests()
  })

  function makeTeam(state: {
    lastSeenAt: Date | null
    available?: boolean
    absentAuto?: boolean
  }) {
    const counter = { writes: 0 }
    const prisma = {
      membership: {
        findFirst: jest.fn(async () => ({
          id: 'm1',
          available: state.available ?? true,
          absentAuto: state.absentAuto ?? false,
          lastSeenAt: state.lastSeenAt,
        })),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          counter.writes += 1
          if (data.lastSeenAt instanceof Date) state.lastSeenAt = data.lastSeenAt
          if (typeof data.available === 'boolean') state.available = data.available
          if (typeof data.absentAuto === 'boolean') state.absentAuto = data.absentAuto
          return { id: 'm1', ...data }
        }),
        updateMany: jest.fn(async ({ data }: { data: { lastSeenAt: Date } }) => {
          counter.writes += 1
          state.lastSeenAt = data.lastSeenAt
          return { count: 1 }
        }),
      },
    }
    const team = new TeamService(
      prisma as never,
      {} as never,
      {} as never,
      { invalidateUser: () => undefined } as never,
      { invalidateUser: () => undefined } as never,
      {} as never,
    )
    return { team, prisma, counter, state }
  }

  it('heartbeats every 15s for 5 min → exactly 5 DB writes; lastSeenAt never older than 60s', async () => {
    const { team, state, counter } = makeTeam({ lastSeenAt: null })
    const start = new Date('2026-12-18T12:00:00.000Z').getTime()
    const intervalMs = 15_000
    // 5 minutes exclusive of the endpoint: t=0..4:45 → writes at 0,60,120,180,240 = 5
    const durationMs = 5 * 60_000 - intervalMs

    for (let t = 0; t <= durationMs; t += intervalMs) {
      jest.setSystemTime(start + t)
      await team.heartbeat('u1', 't1')
      expect(state.lastSeenAt).not.toBeNull()
      const age = Date.now() - state.lastSeenAt!.getTime()
      expect(age).toBeLessThanOrEqual(MEMBERSHIP_LAST_SEEN_WRITE_MS)
    }

    expect(counter.writes).toBe(5)
  })

  it('markIdleMembersAbsent idleMinutes=2 never marks an agent who heartbeats every 15s', async () => {
    const h = makeTeam({ lastSeenAt: null, available: true, absentAuto: false })
    const start = new Date('2026-12-18T12:00:00.000Z').getTime()
    const intervalMs = 15_000
    const durationMs = 5 * 60_000

    const cronPrisma = {
      tenantPresenceSetting: {
        findMany: async () => [{ tenantId: 't1', idleMinutes: 2 }],
      },
      membership: {
        updateMany: jest.fn(async (args: { where: { lastSeenAt: { lt: Date } } }) => {
          const cutoff = args.where.lastSeenAt.lt
          if (h.state.lastSeenAt && h.state.lastSeenAt < cutoff) {
            h.state.available = false
            h.state.absentAuto = true
            return { count: 1 }
          }
          return { count: 0 }
        }),
      },
    }
    const cron = new PresenceCron(cronPrisma as never)

    for (let t = 0; t <= durationMs; t += intervalMs) {
      jest.setSystemTime(start + t)
      await h.team.heartbeat('u1', 't1')
      if (t % 60_000 === 0) {
        const marked = await cron.markIdleMembersAbsent(new Date())
        expect(marked).toBe(0)
      }
      expect(h.state.available).toBe(true)
      expect(h.state.absentAuto).toBe(false)
    }

    expect(cronPrisma.membership.updateMany).toHaveBeenCalled()
  })

  it('skip path does not refresh memory — write again 60s after the last WRITE', async () => {
    const h = makeTeam({ lastSeenAt: null })
    await h.team.heartbeat('u1', 't1')
    expect(h.counter.writes).toBe(1)
    const firstWrite = h.state.lastSeenAt!.getTime()

    for (const offset of [15_000, 30_000, 45_000]) {
      jest.setSystemTime(firstWrite + offset)
      await h.team.heartbeat('u1', 't1')
      expect(h.counter.writes).toBe(1)
      expect(h.state.lastSeenAt!.getTime()).toBe(firstWrite)
    }

    jest.setSystemTime(firstWrite + 60_000)
    await h.team.heartbeat('u1', 't1')
    expect(h.counter.writes).toBe(2)
    expect(h.state.lastSeenAt!.getTime()).toBe(firstWrite + 60_000)
  })
})
