import { AgentPresenceStatus } from '@prisma/client'

import { PRESENCE_TOUCH_MS } from './confirmation.types'
import {
  ConfirmationService,
  resetPresenceTouchMemoryForTests,
} from './confirmation.service'

/**
 * AgentPresence touch throttle: memory only after a real DB write (same bug class
 * as Membership.lastSeenAt — skip must not refresh the map).
 */
describe('ConfirmationService.touchPresence throttle', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-12-18T12:00:00.000Z'))
    resetPresenceTouchMemoryForTests()
  })

  afterEach(() => {
    jest.useRealTimers()
    resetPresenceTouchMemoryForTests()
  })

  function makeService(state: { updatedAt: Date }) {
    const counter = { writes: 0 }
    const presence = {
      id: 'p1',
      tenantId: 't1',
      userId: 'u1',
      status: AgentPresenceStatus.ONLINE,
      get updatedAt() {
        return state.updatedAt
      },
    }
    const prisma = {
      agentPresence: {
        findUnique: jest.fn(async () => ({ ...presence, updatedAt: state.updatedAt })),
        updateMany: jest.fn(async ({ data }: { data: { updatedAt: Date } }) => {
          counter.writes += 1
          state.updatedAt = data.updatedAt
          return { count: 1 }
        }),
      },
    }
    const svc = new ConfirmationService(
      prisma as never,
      { notifyPresence: () => undefined } as never,
      {} as never,
      {} as never,
    )
    return { svc, counter, state }
  }

  it('touches every 15s for 5 min → exactly 5 DB writes; updatedAt never older than 60s', async () => {
    const start = new Date('2026-12-18T12:00:00.000Z')
    const { svc, counter, state } = makeService({ updatedAt: new Date(0) })
    const intervalMs = 15_000
    const durationMs = 5 * 60_000 - intervalMs

    for (let t = 0; t <= durationMs; t += intervalMs) {
      jest.setSystemTime(start.getTime() + t)
      await svc.touchPresence('t1', 'u1', { pausedAt: null })
      const age = Date.now() - state.updatedAt.getTime()
      expect(age).toBeLessThanOrEqual(PRESENCE_TOUCH_MS)
    }

    expect(counter.writes).toBe(5)
  })

  it('skip path does not refresh memory — write again 60s after the last WRITE', async () => {
    const { svc, counter, state } = makeService({
      updatedAt: new Date('2026-12-18T12:00:00.000Z'),
    })
    // First call: DB already "fresh" relative to epoch write? Force a stale updatedAt.
    state.updatedAt = new Date(0)
    await svc.touchPresence('t1', 'u1', { pausedAt: null })
    expect(counter.writes).toBe(1)
    const firstWrite = state.updatedAt.getTime()

    for (const offset of [15_000, 30_000, 45_000]) {
      jest.setSystemTime(firstWrite + offset)
      await svc.touchPresence('t1', 'u1', { pausedAt: null })
      expect(counter.writes).toBe(1)
      expect(state.updatedAt.getTime()).toBe(firstWrite)
    }

    jest.setSystemTime(firstWrite + 60_000)
    await svc.touchPresence('t1', 'u1', { pausedAt: null })
    expect(counter.writes).toBe(2)
    expect(state.updatedAt.getTime()).toBe(firstWrite + 60_000)
  })
})
