import {
  clipSessionMs,
  collapseAgentEvents,
  computeAht,
  computeAgentPeriodMetrics,
  HEARTBEAT_STALE_MS,
  ordersPerHour,
  sumSessionMs,
} from '@afterlead/shared'

const TZ = 'Africa/Tunis'
const PAUSE_MS = 20 * 60 * 1000

function at(iso: string) {
  return new Date(iso).getTime()
}

describe('agent AHT and session metrics', () => {
  it('keeps only the last consecutive edit of the same order', () => {
    const events = collapseAgentEvents([
      { orderId: 'A', outcome: 'no_answer', atMs: at('2026-12-29T09:00:00+01:00') },
      { orderId: 'A', outcome: 'recall', atMs: at('2026-12-29T09:02:00+01:00') },
      { orderId: 'A', outcome: 'confirmed', atMs: at('2026-12-29T09:04:00+01:00') },
      { orderId: 'B', outcome: 'cancelled', atMs: at('2026-12-29T09:07:00+01:00') },
    ])
    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({ orderId: 'A', outcome: 'confirmed' })
    const aht = computeAht(events, { timeZone: TZ, implicitPauseMs: PAUSE_MS, spans: [] })
    expect(aht.ahtMs).toBe(3 * 60 * 1000)
  })

  it('excludes a gap that overlaps Pause and counts it as idle', () => {
    const events = collapseAgentEvents([
      { orderId: 'A', outcome: 'confirmed', atMs: at('2026-12-29T10:00:00+01:00') },
      { orderId: 'B', outcome: 'confirmed', atMs: at('2026-12-29T10:12:00+01:00') },
      { orderId: 'C', outcome: 'cancelled', atMs: at('2026-12-29T10:15:00+01:00') },
    ])
    const aht = computeAht(events, {
      timeZone: TZ,
      implicitPauseMs: PAUSE_MS,
      spans: [
        {
          status: 'PAUSE',
          startMs: at('2026-12-29T10:03:00+01:00'),
          endMs: at('2026-12-29T10:10:00+01:00'),
        },
      ],
    })
    expect(aht.gaps[0]?.reason).toBe('pause')
    expect(aht.idleMs).toBe(12 * 60 * 1000)
    expect(aht.ahtMs).toBe(3 * 60 * 1000)
  })

  it('excludes a 25-minute gap as implicit pause', () => {
    const events = collapseAgentEvents([
      { orderId: 'A', outcome: 'confirmed', atMs: at('2026-12-29T11:00:00+01:00') },
      { orderId: 'B', outcome: 'confirmed', atMs: at('2026-12-29T11:25:00+01:00') },
    ])
    const aht = computeAht(events, { timeZone: TZ, implicitPauseMs: PAUSE_MS, spans: [] })
    expect(aht.gaps[0]?.reason).toBe('implicit')
    expect(aht.ahtMs).toBeNull()
    expect(aht.idleMs).toBe(25 * 60 * 1000)
  })

  it('excludes a gap that crosses midnight', () => {
    const events = collapseAgentEvents([
      { orderId: 'A', outcome: 'confirmed', atMs: at('2026-12-28T23:50:00+01:00') },
      { orderId: 'B', outcome: 'confirmed', atMs: at('2026-12-29T00:10:00+01:00') },
    ])
    const aht = computeAht(events, { timeZone: TZ, implicitPauseMs: PAUSE_MS, spans: [] })
    expect(aht.gaps[0]?.reason).toBe('midnight')
    expect(aht.ahtMs).toBeNull()
  })

  it('computes Commandes/h from traitées ÷ online time and never 0 when traitées > 0', () => {
    expect(ordersPerHour(10, 2 * 3_600_000)).toBe(5)
    expect(ordersPerHour(3, 0)).toBeGreaterThan(0)
    expect(ordersPerHour(0, 3_600_000)).toBe(0)
  })

  it('clips each session to the selected period and closes stale open sessions', () => {
    const periodFrom = at('2026-12-29T00:00:00+01:00')
    const periodTo = at('2026-12-30T00:00:00+01:00')
    const now = at('2026-12-29T12:00:00+01:00')
    const startedYesterday = at('2026-12-28T22:00:00+01:00')
    const clipped = clipSessionMs(
      {
        userId: 'u1',
        status: 'ONLINE',
        startedAtMs: startedYesterday,
        endedAtMs: at('2026-12-29T02:00:00+01:00'),
      },
      periodFrom,
      periodTo,
      now,
      null,
    )
    expect(clipped).toBe(2 * 3_600_000)

    const staleBeat = now - HEARTBEAT_STALE_MS - 60_000
    const stale = clipSessionMs(
      {
        userId: 'u1',
        status: 'ONLINE',
        startedAtMs: at('2026-12-29T08:00:00+01:00'),
        endedAtMs: null,
      },
      periodFrom,
      periodTo,
      now,
      staleBeat,
    )
    expect(stale).toBe(staleBeat - at('2026-12-29T08:00:00+01:00'))

    const online = sumSessionMs(
      [
        {
          userId: 'u1',
          status: 'ONLINE',
          startedAtMs: startedYesterday,
          endedAtMs: at('2026-12-29T02:00:00+01:00'),
        },
      ],
      'ONLINE',
      periodFrom,
      periodTo,
      now,
      null,
    )
    expect(online).toBe(2 * 3_600_000)
  })

  it('counts traitées with the Commandes helper on last outcomes', () => {
    const metrics = computeAgentPeriodMetrics(
      [
        { orderId: 'A', outcome: 'no_answer', atMs: at('2026-12-29T09:00:00+01:00') },
        { orderId: 'A', outcome: 'confirmed', atMs: at('2026-12-29T09:03:00+01:00') },
        { orderId: 'B', outcome: 'cancelled', atMs: at('2026-12-29T09:06:00+01:00') },
        { orderId: 'C', outcome: 'recall', atMs: at('2026-12-29T09:09:00+01:00') },
      ],
      [
        {
          userId: 'u1',
          status: 'ONLINE',
          startedAtMs: at('2026-12-29T08:00:00+01:00'),
          endedAtMs: at('2026-12-29T10:00:00+01:00'),
        },
      ],
      {
        timeZone: TZ,
        implicitPauseMs: PAUSE_MS,
        periodFromMs: at('2026-12-29T00:00:00+01:00'),
        periodToMs: at('2026-12-30T00:00:00+01:00'),
        nowMs: at('2026-12-29T12:00:00+01:00'),
        lastHeartbeatMs: at('2026-12-29T11:59:00+01:00'),
      },
    )
    expect(metrics.handled).toBe(3)
    expect(metrics.treated).toBe(2)
    expect(metrics.confirmed).toBe(1)
    expect(metrics.confirmationRate).toBe(50)
    expect(metrics.ordersPerHour).toBe(1)
  })
})
