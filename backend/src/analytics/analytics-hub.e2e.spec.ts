import { Test } from '@nestjs/testing'
import { AgentPresenceStatus, MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { resolvePeriod } from '../dashboard/dashboard.service'
import { AnalyticsService } from './analytics.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

function filters30d(boutiqueIds: string[] | null = null) {
  const period = resolvePeriod('30d')
  return {
    preset: '30d' as const,
    from: period.from,
    to: period.to,
    dateBase: 'created' as const,
    memberIds: [] as string[],
    connectionId: null,
    provider: null,
    boutiqueIds,
  }
}

describe('Analytique overview (hub)', () => {
  let close: () => Promise<void>
  let analytics: AnalyticsService
  let tenantId = ''
  let ownerId = ''
  let agentId = ''
  const emails = [`hub-owner-${stamp}@hub.test`, `hub-agent-${stamp}@hub.test`]

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    const app = moduleRef.createNestApplication()
    await app.init()
    close = () => app.close()
    analytics = app.get(AnalyticsService)

    tenantId = (await prisma.tenant.create({ data: { name: `Hub ${stamp}`, slug: `hub-${stamp}` } })).id
    const [owner, agent] = await Promise.all(
      emails.map((email) =>
        prisma.user.create({ data: { email, passwordHash: 'x', status: UserStatus.ACTIVE, tenantId } }),
      ),
    )
    ownerId = owner!.id
    agentId = agent!.id
    await prisma.membership.createMany({
      data: [
        { userId: ownerId, tenantId, role: MembershipRole.OWNER },
        { userId: agentId, tenantId, role: MembershipRole.AGENT },
      ],
    })
    await prisma.order.createMany({
      data: [1, 2, 3].map((n) => ({
        tenantId,
        source: 'manual',
        externalId: `hub-${n}-${stamp}`,
        externalNumber: `#HB${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 10,
        customerName: 'Client Test',
        customerPhone: '+21690000000',
        lines: [],
        assignedUserId: n === 1 ? agentId : null,
      })),
    })
    await prisma.agentPresence.createMany({
      data: [
        { tenantId, userId: ownerId, status: AgentPresenceStatus.ONLINE },
        { tenantId, userId: agentId, status: AgentPresenceStatus.OFFLINE },
      ],
    })
  })

  afterAll(async () => {
    await prisma.agentPresence.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: { in: emails } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await close()
    await prisma.$disconnect()
  })

  it('returns a dashboard payload with KPIs, series, prep and timing', async () => {
    const hub = (await analytics.hub({
      tenantId,
      actorUserId: ownerId,
      actorRole: 'OWNER',
      filters: filters30d(),
    })) as Record<string, unknown>
    expect(hub.restricted).toBe(false)
    expect(hub.orderCount).toBe(3)
    expect(hub.onlineNow).toBe(1)
    expect(hub.prep).toEqual(expect.objectContaining({ parcels: expect.any(Number), gap: expect.any(Number) }))
    expect(Array.isArray(hub.series)).toBe(true)
    expect(typeof hub.timingMs).toBe('number')
    expect(hub.timingMs as number).toBeLessThan(8000)
    const period = hub.period as { from: string; to: string }
    expect(new Date(period.to).getTime() - new Date(period.from).getTime()).toBeGreaterThan(29 * 86_400_000)
  })

  it('an agent only gets numbers about their own work', async () => {
    const hub = (await analytics.hub({
      tenantId,
      actorUserId: agentId,
      actorRole: 'AGENT',
      filters: filters30d(),
    })) as Record<string, unknown>
    expect(hub.restricted).toBe(true)
    expect(hub.orderCount).toBe(1)
    expect(hub.onlineNow).toBe(0)
  })
})
