import { AgentScoreService } from './agent-score.service'

type AnyRow = Record<string, unknown>

function makeFakePrisma(seed: {
  attempts: AnyRow[]
  orders: Array<{ id: string; status: string }>
  agentPriority?: Record<string, unknown>
}) {
  const scoreRows = new Map<string, AnyRow>()
  const prisma = {
    tenantConfirmationSettings: {
      findUnique: async () => ({ agentPriority: seed.agentPriority ?? {} }),
    },
    membership: {
      findMany: async () => [{ userId: 'agent-a' }, { userId: 'agent-b' }],
      findFirst: async ({ where }: AnyRow) => {
        const w = where as { userId: string }
        return ['agent-a', 'agent-b'].includes(w.userId) ? { userId: w.userId } : null
      },
    },
    confirmationAttempt: {
      findMany: async () => seed.attempts,
    },
    order: {
      findMany: async () => seed.orders,
    },
    agentScore: {
      upsert: async ({ where, create, update }: AnyRow) => {
        const w = where as { tenantId_userId: { tenantId: string; userId: string } }
        const key = `${w.tenantId_userId.tenantId}:${w.tenantId_userId.userId}`
        const existing = scoreRows.get(key)
        const row = existing
          ? { ...existing, ...(update as AnyRow) }
          : { id: `s-${key}`, ...((create as AnyRow) ?? {}) }
        scoreRows.set(key, row)
        return row
      },
      deleteMany: async () => ({ count: 0 }),
      findMany: async () => [...scoreRows.values()],
    },
    tenant: { findMany: async () => [] },
  }
  return { prisma, scoreRows }
}

function attempt(agentUserId: string, orderId: string, outcome: string, daysAgo = 2): AnyRow {
  return {
    agentUserId,
    orderId,
    outcome,
    createdAt: new Date(Date.now() - daysAgo * 86_400_000),
    handleTimeMs: 60_000,
    callbackAt: null,
  }
}

describe('AgentScoreService.computeForTenant', () => {
  it('attribue la livraison au confirmateur et pénalise le « tout confirmer »', async () => {
    const attempts: AnyRow[] = []
    const orders: Array<{ id: string; status: string }> = []
    // Agent A : 20 confirmées, toutes expédiées, 18 livrées.
    for (let i = 0; i < 20; i++) {
      attempts.push(attempt('agent-a', `oa-${i}`, 'confirmed'))
      orders.push({ id: `oa-${i}`, status: i < 18 ? 'DELIVERED' : 'SHIPPED' })
    }
    // Agent B : 20 confirmées, toutes expédiées, 4 livrées seulement.
    for (let i = 0; i < 20; i++) {
      attempts.push(attempt('agent-b', `ob-${i}`, 'confirmed'))
      orders.push({ id: `ob-${i}`, status: i < 4 ? 'DELIVERED' : 'SHIPPED' })
    }
    const { prisma, scoreRows } = makeFakePrisma({
      attempts,
      orders,
      agentPriority: { enabled: true, windowDays: 30, minHandled: 10 },
    })
    const service = new AgentScoreService(prisma as never)
    const dtos = await service.computeForTenant('t1')
    const a = dtos.find((d) => d.userId === 'agent-a')!
    const b = dtos.find((d) => d.userId === 'agent-b')!
    expect(a.confirmRate).toBeCloseTo(1)
    expect(a.deliveryRate).toBeCloseTo(0.9)
    expect(b.deliveryRate).toBeCloseTo(0.2)
    expect(a.score!).toBeGreaterThan(b.score!)
    expect(a.effectiveTier).toBe('A')
    expect(a.ranked).toBe(true)
    expect(scoreRows.get('t1:agent-b')?.tier).toBe('B')
  })

  it('agent sous le volume minimum : neutre même avec un taux parfait', async () => {
    const attempts: AnyRow[] = []
    const orders: Array<{ id: string; status: string }> = []
    for (let i = 0; i < 5; i++) {
      attempts.push(attempt('agent-a', `oa-${i}`, 'confirmed'))
      orders.push({ id: `oa-${i}`, status: 'DELIVERED' })
    }
    for (let i = 0; i < 40; i++) {
      attempts.push(attempt('agent-b', `ob-${i}`, 'confirmed'))
      orders.push({ id: `ob-${i}`, status: 'DELIVERED' })
    }
    const { prisma } = makeFakePrisma({
      attempts,
      orders,
      agentPriority: { enabled: true, windowDays: 30, minHandled: 30 },
    })
    const service = new AgentScoreService(prisma as never)
    const dtos = await service.computeForTenant('t1')
    const a = dtos.find((d) => d.userId === 'agent-a')!
    expect(a.handled).toBe(5)
    expect(a.tier).toBe('N')
    expect(a.ranked).toBe(false)
    expect(a.effectiveTier).toBe('N')
  })

  it('le dernier confirmateur gagne la commande', async () => {
    const attempts: AnyRow[] = [
      attempt('agent-a', 'shared-1', 'confirmed', 5),
      attempt('agent-b', 'shared-1', 'confirmed', 1),
    ]
    for (let i = 0; i < 9; i++) {
      attempts.push(attempt('agent-b', `ob-${i}`, 'confirmed'))
    }
    const orders = [
      { id: 'shared-1', status: 'DELIVERED' },
      ...Array.from({ length: 9 }, (_, i) => ({ id: `ob-${i}`, status: 'DELIVERED' })),
    ]
    const { prisma, scoreRows } = makeFakePrisma({
      attempts,
      orders,
      agentPriority: { enabled: true, windowDays: 30, minHandled: 10 },
    })
    const service = new AgentScoreService(prisma as never)
    await service.computeForTenant('t1')
    expect(scoreRows.get('t1:agent-b')?.deliveredDenominator).toBe(10)
    expect(scoreRows.get('t1:agent-a')?.deliveredDenominator).toBe(0)
  })

  it('rappels honorés : un rappel dans la fenêtre promise compte', async () => {
    const due = new Date(Date.now() - 2 * 3_600_000)
    const attempts: AnyRow[] = []
    for (let i = 0; i < 10; i++) {
      attempts.push(attempt('agent-a', `oa-${i}`, 'confirmed'))
    }
    // Rappel promis il y a 2 h, honoré 20 min après l'heure.
    attempts.push({
      agentUserId: 'agent-a',
      orderId: 'oa-0',
      outcome: 'recall',
      createdAt: new Date(due.getTime() - 3_600_000),
      handleTimeMs: 30_000,
      callbackAt: due,
    })
    attempts.push({
      agentUserId: 'agent-a',
      orderId: 'oa-0',
      outcome: 'confirmed',
      createdAt: new Date(due.getTime() + 20 * 60_000),
      handleTimeMs: 30_000,
      callbackAt: null,
    })
    const orders = Array.from({ length: 10 }, (_, i) => ({ id: `oa-${i}`, status: 'DELIVERED' }))
    const { prisma, scoreRows } = makeFakePrisma({
      attempts,
      orders,
      agentPriority: { enabled: true, windowDays: 30, minHandled: 10 },
    })
    const service = new AgentScoreService(prisma as never)
    await service.computeForTenant('t1')
    expect(scoreRows.get('t1:agent-a')?.callbacksDue).toBe(1)
    expect(scoreRows.get('t1:agent-a')?.callbacksOnTime).toBe(1)
  })

  it('épinglage manuel : survit au recalcul et prime sur le tier calculé', async () => {
    const attempts: AnyRow[] = []
    const orders: Array<{ id: string; status: string }> = []
    for (let i = 0; i < 20; i++) {
      attempts.push(attempt('agent-a', `oa-${i}`, 'confirmed'))
      orders.push({ id: `oa-${i}`, status: 'DELIVERED' })
    }
    const { prisma } = makeFakePrisma({
      attempts,
      orders,
      agentPriority: { enabled: true, windowDays: 30, minHandled: 10 },
    })
    const service = new AgentScoreService(prisma as never)
    await service.computeForTenant('t1')
    const pinned = await service.setPinnedTier('t1', 'agent-a', 'C')
    expect(pinned.effectiveTier).toBe('C')
    const dtos = await service.computeForTenant('t1')
    const a = dtos.find((d) => d.userId === 'agent-a')!
    expect(a.tier).toBe('A')
    expect(a.pinnedTier).toBe('C')
    expect(a.effectiveTier).toBe('C')
    const unpinned = await service.setPinnedTier('t1', 'agent-a', null)
    expect(unpinned.effectiveTier).toBe('A')
  })
})
