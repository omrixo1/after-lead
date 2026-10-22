import {
  assignAgentTiers,
  canClaimOrder,
  computeAgentScore,
  effectiveAgentTier,
  isPriorityOrder,
  pickWithAgentPriority,
  resolveAgentPrioritySettings,
  DEFAULT_AGENT_CRITERIA,
  type AgentMetrics,
  type AgentPrioritySettings,
} from './agent-priority'
import type { MemberStat } from './assignment'

function settings(patch: Partial<AgentPrioritySettings> = {}): AgentPrioritySettings {
  return {
    ...resolveAgentPrioritySettings({ enabled: true }),
    ...patch,
    criteria: patch.criteria ?? DEFAULT_AGENT_CRITERIA.map((c) => ({ ...c })),
  }
}

function metrics(patch: Partial<AgentMetrics> = {}): AgentMetrics {
  return {
    handled: 100,
    confirmed: 50,
    deliveredDenominator: 40,
    delivered: 30,
    avgHandleMs: 60_000,
    callbacksDue: 20,
    callbacksOnTime: 16,
    ...patch,
  }
}

function member(userId: string, patch: Partial<MemberStat> = {}): MemberStat {
  return {
    userId,
    online: true,
    onLeave: false,
    openCount: 0,
    assignedCount: 0,
    weight: 1,
    confirmRate: 0,
    ...patch,
  }
}

describe('resolveAgentPrioritySettings', () => {
  it('retourne les défauts sûrs sans entrée', () => {
    const s = resolveAgentPrioritySettings(null)
    expect(s.enabled).toBe(false)
    expect(s.windowDays).toBe(30)
    expect(s.minHandled).toBe(30)
    expect(s.fallbackSeconds).toBe(30)
    expect(s.fairnessMinSharePct).toBe(20)
    expect(s.criteria.map((c) => c.key)).toEqual([
      'delivery_rate',
      'confirmation_rate',
      'callbacks',
      'speed',
    ])
  })

  it('sanitise les bornes et complète les critères manquants', () => {
    const s = resolveAgentPrioritySettings({
      enabled: true,
      windowDays: 7,
      minHandled: 9999,
      fallbackSeconds: 1,
      fairnessMinSharePct: 90,
      criteria: [{ key: 'speed', enabled: true }, { key: 'bogus', enabled: true }],
      channelIds: ['c1', 42, ''],
    })
    expect(s.windowDays).toBe(7)
    expect(s.minHandled).toBe(500)
    expect(s.fallbackSeconds).toBe(5)
    expect(s.fairnessMinSharePct).toBe(50)
    expect(s.criteria[0]).toEqual({ key: 'speed', enabled: true })
    expect(s.criteria).toHaveLength(4)
    expect(s.channelIds).toEqual(['c1'])
  })
})

describe('computeAgentScore', () => {
  it('pondère la livraison plus fort que la confirmation (anti « tout confirmer »)', () => {
    const criteria = DEFAULT_AGENT_CRITERIA.map((c) => ({ ...c }))
    // Agent qui confirme tout mais ne livre presque rien.
    const confirmeTout = computeAgentScore(
      metrics({ confirmed: 100, delivered: 4, deliveredDenominator: 80 }),
      criteria,
    )
    // Agent qui confirme moins mais livre très bien.
    const livreBien = computeAgentScore(
      metrics({ confirmed: 60, delivered: 38, deliveredDenominator: 40 }),
      criteria,
    )
    expect(confirmeTout.score).not.toBeNull()
    expect(livreBien.score).not.toBeNull()
    expect(livreBien.score!).toBeGreaterThan(confirmeTout.score!)
  })

  it('calcule les taux et respecte l’ordre des critères actifs', () => {
    const res = computeAgentScore(metrics(), DEFAULT_AGENT_CRITERIA.map((c) => ({ ...c })))
    expect(res.confirmRate).toBeCloseTo(0.5)
    expect(res.deliveryRate).toBeCloseTo(0.75)
    expect(res.callbackRate).toBeCloseTo(0.8)
    // speed désactivé par défaut ; delivery 45, confirmation 30, callbacks 15.
    const expected = (45 * 0.75 + 30 * 0.5 + 15 * 0.8) / 90
    expect(res.score).toBeCloseTo(expected * 100, 0)
    expect(res.usedCriteria).toEqual(['delivery_rate', 'confirmation_rate', 'callbacks'])
  })

  it('ignore les composantes sans assez d’observations', () => {
    const res = computeAgentScore(
      metrics({ deliveredDenominator: 3, delivered: 3, callbacksDue: 2, callbacksOnTime: 2 }),
      DEFAULT_AGENT_CRITERIA.map((c) => ({ ...c })),
    )
    expect(res.deliveryRate).toBeNull()
    expect(res.callbackRate).toBeNull()
    expect(res.usedCriteria).toEqual(['confirmation_rate'])
    expect(res.score).toBeCloseTo(50, 0)
  })

  it('retourne un score null sans aucune donnée', () => {
    const res = computeAgentScore(
      metrics({ handled: 0, confirmed: 0, deliveredDenominator: 0, delivered: 0, callbacksDue: 0, callbacksOnTime: 0, avgHandleMs: null }),
      DEFAULT_AGENT_CRITERIA.map((c) => ({ ...c })),
    )
    expect(res.score).toBeNull()
    expect(res.confirmRate).toBeNull()
  })

  it('composante vitesse : 0 à 5 minutes, 1 à 0 ms', () => {
    const fast = computeAgentScore(metrics({ avgHandleMs: 0 }), [
      { key: 'speed', enabled: true },
    ])
    const slow = computeAgentScore(metrics({ avgHandleMs: 600_000 }), [
      { key: 'speed', enabled: true },
    ])
    expect(fast.speedRate).toBe(1)
    expect(slow.speedRate).toBe(0)
  })
})

describe('assignAgentTiers', () => {
  it('répartit top 30 % / milieu / bas parmi les agents classés', () => {
    const entries = Array.from({ length: 10 }, (_, i) => ({
      userId: `u${i}`,
      score: 100 - i * 10,
      handled: 100,
    }))
    const tiers = assignAgentTiers(entries, 30)
    expect(tiers.get('u0')).toBe('A')
    expect(tiers.get('u2')).toBe('A')
    expect(tiers.get('u3')).toBe('B')
    expect(tiers.get('u6')).toBe('B')
    expect(tiers.get('u7')).toBe('C')
    expect(tiers.get('u9')).toBe('C')
  })

  it('volume minimum : un excellent score sans volume reste neutre', () => {
    const tiers = assignAgentTiers(
      [
        { userId: 'new', score: 99, handled: 12 },
        { userId: 'veteran', score: 40, handled: 200 },
      ],
      30,
    )
    expect(tiers.get('new')).toBe('N')
    expect(tiers.get('veteran')).toBe('A')
  })

  it('score null = neutre, jamais classé', () => {
    const tiers = assignAgentTiers([{ userId: 'x', score: null, handled: 500 }], 30)
    expect(tiers.get('x')).toBe('N')
  })

  it('épinglage manuel prioritaire sur le tier calculé', () => {
    expect(effectiveAgentTier('C', 'A')).toBe('A')
    expect(effectiveAgentTier('A', null)).toBe('A')
    expect(effectiveAgentTier(null, null)).toBe('N')
    expect(effectiveAgentTier('N', 'B')).toBe('B')
  })
})

describe('isPriorityOrder + canClaimOrder (file partagée)', () => {
  const now = new Date('2026-10-22T10:00:00Z')
  const fresh = { total: 100, createdAt: new Date(now.getTime() - 5_000), connectionId: null }
  const bigOld = { total: 900, createdAt: new Date(now.getTime() - 3_600_000), connectionId: null }

  it('détecte forte valeur, nouveauté et canal selon les règles activées', () => {
    expect(isPriorityOrder(settings(), bigOld, now)).toBe(true)
    expect(isPriorityOrder(settings(), fresh, now)).toBe(false)
    expect(isPriorityOrder(settings({ freshEnabled: true, freshMinutes: 10 }), fresh, now)).toBe(true)
    const byChannel = { total: 10, createdAt: new Date(now.getTime() - 3_600_000), connectionId: 'c9' }
    expect(isPriorityOrder(settings({ channelsEnabled: true, channelIds: ['c9'] }), byChannel, now)).toBe(true)
    expect(isPriorityOrder(settings({ channelsEnabled: true, channelIds: ['autre'] }), byChannel, now)).toBe(false)
    expect(isPriorityOrder(settings({ enabled: false }), bigOld, now)).toBe(false)
  })

  it('A d’abord : B/C/neutre exclus pendant le délai de repli', () => {
    const s = settings({ fallbackSeconds: 30 })
    expect(canClaimOrder(s, 'A', bigOld, new Date(bigOld.createdAt.getTime() + 1_000))).toBe(true)
    expect(canClaimOrder(s, 'B', bigOld, new Date(bigOld.createdAt.getTime() + 1_000))).toBe(false)
    expect(canClaimOrder(s, 'C', bigOld, new Date(bigOld.createdAt.getTime() + 29_000))).toBe(false)
    expect(canClaimOrder(s, 'N', bigOld, new Date(bigOld.createdAt.getTime() + 1_000))).toBe(false)
  })

  it('aucune commande n’attend au-delà du délai de repli', () => {
    const s = settings({ fallbackSeconds: 30 })
    for (const tier of ['A', 'B', 'C', 'N'] as const) {
      expect(canClaimOrder(s, tier, bigOld, new Date(bigOld.createdAt.getTime() + 30_000))).toBe(true)
      expect(canClaimOrder(s, tier, bigOld, new Date(bigOld.createdAt.getTime() + 3_600_000))).toBe(true)
    }
  })

  it('les commandes non prioritaires ne sont jamais restreintes', () => {
    const s = settings()
    const normal = { total: 50, createdAt: new Date(now.getTime() - 1_000), connectionId: null }
    for (const tier of ['A', 'B', 'C', 'N'] as const) {
      expect(canClaimOrder(s, tier, normal, now)).toBe(true)
    }
    expect(canClaimOrder(settings({ enabled: false }), 'C', bigOld, now)).toBe(true)
  })
})

describe('pickWithAgentPriority (attribution automatique)', () => {
  const tiers = new Map([
    ['a1', 'A' as const],
    ['b1', 'B' as const],
    ['c1', 'C' as const],
  ])

  it('commande prioritaire : servie à un agent A libre', () => {
    const picked = pickWithAgentPriority([member('c1'), member('b1'), member('a1')], {
      split: 'round_robin',
      cursor: 0,
      maxOpen: 20,
      orderIsPriority: true,
      tiers,
      fairnessMinSharePct: 0,
    })
    expect(picked?.userId).toBe('a1')
  })

  it('repli immédiat si aucun A libre : B, puis tout le monde (aucune attente)', () => {
    const aBusy = member('a1', { openCount: 25 })
    const pickedB = pickWithAgentPriority([aBusy, member('b1'), member('c1')], {
      split: 'round_robin',
      cursor: 0,
      maxOpen: 20,
      orderIsPriority: true,
      tiers,
      fairnessMinSharePct: 0,
    })
    expect(pickedB?.userId).toBe('b1')
    const pickedC = pickWithAgentPriority([aBusy, member('b1', { online: false }), member('c1')], {
      split: 'round_robin',
      cursor: 0,
      maxOpen: 20,
      orderIsPriority: true,
      tiers,
      fairnessMinSharePct: 0,
    })
    expect(pickedC?.userId).toBe('c1')
  })

  it('commande normale : pas de restriction de tier', () => {
    const picked = pickWithAgentPriority([member('c1'), member('a1')], {
      split: 'round_robin',
      cursor: 0,
      maxOpen: 20,
      orderIsPriority: false,
      tiers,
      fairnessMinSharePct: 0,
    })
    expect(picked?.userId).toBe('c1')
  })

  it('équité : l’agent en ligne sous sa part minimale reçoit la commande', () => {
    const members = [
      member('a1', { assignedCount: 90 }),
      member('b1', { assignedCount: 90 }),
      member('c1', { assignedCount: 5 }),
    ]
    const picked = pickWithAgentPriority(members, {
      split: 'round_robin',
      cursor: 0,
      maxOpen: 20,
      orderIsPriority: false,
      tiers,
      fairnessMinSharePct: 20,
    })
    expect(picked?.userId).toBe('c1')
  })

  it('équité inactive quand les parts sont équilibrées', () => {
    const members = [
      member('a1', { assignedCount: 40 }),
      member('b1', { assignedCount: 35 }),
      member('c1', { assignedCount: 35 }),
    ]
    const picked = pickWithAgentPriority(members, {
      split: 'round_robin',
      cursor: 1,
      maxOpen: 20,
      orderIsPriority: false,
      tiers,
      fairnessMinSharePct: 20,
    })
    expect(picked?.userId).toBe('b1')
  })

  it('retourne null si personne n’est éligible', () => {
    const picked = pickWithAgentPriority([member('a1', { online: false })], {
      split: 'round_robin',
      cursor: 0,
      maxOpen: 20,
      orderIsPriority: true,
      tiers,
      fairnessMinSharePct: 20,
    })
    expect(picked).toBeNull()
  })
})
