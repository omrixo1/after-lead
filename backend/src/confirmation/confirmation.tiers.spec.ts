import {
  DEFAULT_CONFIRMATION_SETTINGS,
  DEFAULT_PRIORITY_ORDER,
  computeClaimTier,
  shouldKeepPrefetch,
  sortClaimCandidates,
  type PriorityOrderItem,
} from './confirmation.types'

describe('computeClaimTier + sortClaimCandidates', () => {
  const now = new Date('2026-10-14T12:00:00.000Z')
  const settings = {
    ...DEFAULT_CONFIRMATION_SETTINGS,
    slaHours: 24,
    callbackLatenessCapHours: 2,
    prioritizeEnabled: true,
    priorityOrder: DEFAULT_PRIORITY_ORDER.map((i) => ({ ...i, params: { ...i.params } })),
  }

  const orders = [
    {
      letter: 'A',
      status: 'PENDING',
      createdAt: new Date('2026-10-14T07:00:00.000Z'),
      callbackAt: new Date('2026-10-14T10:30:00.000Z'), // 90m before now
      attemptCount: 1,
      total: 50,
    },
    {
      letter: 'B',
      status: 'PENDING',
      createdAt: new Date('2026-10-14T08:00:00.000Z'),
      callbackAt: new Date('2026-10-14T11:30:00.000Z'), // 30m before
      attemptCount: 1,
      total: 200,
    },
    {
      letter: 'C',
      status: 'PENDING',
      createdAt: new Date('2026-10-13T06:00:00.000Z'), // >24h
      callbackAt: null,
      attemptCount: 2,
      total: 80,
    },
    {
      letter: 'D',
      status: 'PENDING',
      createdAt: new Date('2026-10-14T11:10:00.000Z'),
      callbackAt: null,
      attemptCount: 0,
      total: 40,
    },
    {
      letter: 'E',
      status: 'PENDING',
      createdAt: new Date('2026-10-14T11:20:00.000Z'),
      callbackAt: null,
      attemptCount: 0,
      total: 90,
    },
    {
      letter: 'F',
      status: 'PENDING',
      createdAt: new Date('2026-10-14T11:35:00.000Z'),
      callbackAt: null,
      attemptCount: 0,
      total: 70,
    },
    {
      letter: 'H',
      status: 'PENDING',
      createdAt: new Date('2026-10-14T11:50:00.000Z'),
      callbackAt: null,
      attemptCount: 0,
      total: 300,
    },
  ]

  it('assigns tiers 1–4 per default ranking', () => {
    expect(computeClaimTier(orders[0], settings, now)).toBe(1) // A callbacks
    expect(computeClaimTier(orders[1], settings, now)).toBe(1) // B
    expect(computeClaimTier(orders[2], settings, now)).toBe(3) // C sla
    expect(computeClaimTier(orders[3], settings, now)).toBe(2) // D new
  })

  it('default ranking ON: A,B → D,E,F,H → C', () => {
    const sorted = sortClaimCandidates(orders, settings, now)
    expect(sorted.map((o) => o.letter).join('')).toBe('ABDEFHC')
  })

  it('amount #1: biggest totals first, then tiers', () => {
    const amountFirst: PriorityOrderItem[] = [
      { key: 'amount', enabled: true },
      { key: 'callbacks', enabled: true, params: { lateCapHours: 2 } },
      { key: 'new_orders', enabled: true },
      { key: 'sla_waiting', enabled: true, params: { slaHours: 24 } },
      { key: 'retries', enabled: true },
      { key: 'store', enabled: true },
    ]
    const sorted = sortClaimCandidates(
      orders,
      { ...settings, priorityOrder: amountFirst },
      now,
    )
    // H300, B200, E90, C80, F70, A50, D40
    expect(sorted.map((o) => o.letter).join('')).toBe('HBECFAD')
  })

  it('OFF: pure FIFO on COALESCE(callbackAt, createdAt)', () => {
    const sorted = sortClaimCandidates(
      orders,
      { ...settings, prioritizeEnabled: false },
      now,
    )
    expect(sorted[0].letter).toBe('C')
    const times = sorted.map((o) => (o.callbackAt ?? o.createdAt).getTime())
    for (let i = 1; i < times.length; i++) {
      expect(times[i]).toBeGreaterThanOrEqual(times[i - 1])
    }
  })

  it('prefetch: release when pool has better (lower) tier', () => {
    expect(shouldKeepPrefetch(3, 1)).toBe(false)
    expect(shouldKeepPrefetch(1, 2)).toBe(true)
    expect(shouldKeepPrefetch(2, null)).toBe(true)
  })
})
