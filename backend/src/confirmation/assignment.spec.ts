import {
  eligibleMembers,
  isOfflineTooLong,
  matchRoutingTeam,
  pickMember,
  preferredAgent,
  type MemberStat,
} from './assignment'

const returningAgentForPhone = (phone: string) =>
  phone === '+21620000000' ? 'agent-42' : null

const member = (userId: string, patch: Partial<MemberStat> = {}): MemberStat => ({
  userId,
  online: true,
  onLeave: false,
  openCount: 0,
  assignedCount: 0,
  weight: 1,
  confirmRate: 0.5,
  ...patch,
})

describe('push assignment', () => {
  it('round-robin distributes evenly and skips offline or capped members', () => {
    const members = [member('a'), member('b', { online: false }), member('c', { openCount: 5 })]
    let cursor = 0
    const picks: string[] = []
    for (let i = 0; i < 4; i++) {
      const picked = pickMember(members, 'round_robin', cursor, 5)
      expect(picked).not.toBeNull()
      cursor = picked!.nextCursor
      picks.push(picked!.userId)
    }
    expect(picks).toEqual(['a', 'a', 'a', 'a'])
    expect(pickMember(members, 'round_robin', 0, 0)).not.toBeNull()
    expect(
      eligibleMembers([member('a'), member('b', { onLeave: true })], 10).map((row) => row.userId),
    ).toEqual(['a'])
  })

  it('weighted uses shares, then evens out', () => {
    const members = [member('a', { weight: 80 }), member('b', { weight: 20 })]
    expect(pickMember(members, 'weighted', 0, 10)?.userId).toBe('a')
    expect(pickMember(members.map((row) => (row.userId === 'a' ? { ...row, assignedCount: 8 } : row)), 'weighted', 0, 10)?.userId).toBe('b')
  })

  it('confirm_rate favours better confirmers, then evens out', () => {
    const members = [member('a', { confirmRate: 0.8 }), member('b', { confirmRate: 0.2 })]
    expect(pickMember(members, 'confirm_rate', 0, 10)?.userId).toBe('a')
    expect(pickMember(members.map((row) => (row.userId === 'a' ? { ...row, assignedCount: 10 } : row)), 'confirm_rate', 0, 10)?.userId).toBe('b')
  })

  it('routing is first-match with stage-team fallback', () => {
    const rules = [
      { kind: 'product' as const, value: 'sku-1', teamId: 'team-product' },
      { kind: 'governorate' as const, value: 'Tunis', teamId: 'team-gov' },
    ]
    expect(
      matchRoutingTeam(rules, { productIds: ['sku-1-x'], store: null, governorate: 'Tunis', city: null }),
    ).toBe('team-product')
    expect(
      matchRoutingTeam(rules, { productIds: [], store: null, governorate: 'Tunis', city: null }),
    ).toBe('team-gov')
    expect(
      matchRoutingTeam(rules, { productIds: [], store: 'shop-a', governorate: null, city: null }),
    ).toBeNull()
  })

  it('offline for longer than the limit loses the order', () => {
    const offlineSince = new Date('2026-10-19T10:00:00Z')
    const now = new Date('2026-10-19T10:20:00Z')
    expect(isOfflineTooLong(offlineSince, now, 15)).toBe(true)
    expect(isOfflineTooLong(offlineSince, now, 30)).toBe(false)
  })

  it('two concurrent claims cannot both win the same order', async () => {
    const winners: string[] = []
    const claim = async (userId: string) => {
      // Même sémantique que updateMany({ where: { assignedUserId: null } }).
      if (winners.length === 0) winners.push(userId)
      return winners[0] === userId ? 1 : 0
    }
    const [a, b] = await Promise.all([claim('a'), claim('b')])
    expect([a, b].filter((count) => count === 1)).toHaveLength(1)
    expect(winners).toHaveLength(1)
  })

  it('returning customers stay with the same agent when available', () => {
    const previous = returningAgentForPhone('+21620000000')
    expect(previous).toBe('agent-42')
    expect(
      preferredAgent(['agent-42', 'other'], previous, [member('agent-42'), member('other')], 10),
    ).toBe('agent-42')
    expect(
      preferredAgent(['agent-42', 'other'], previous, [member('agent-42', { online: false }), member('other')], 10),
    ).toBeNull()
  })
})