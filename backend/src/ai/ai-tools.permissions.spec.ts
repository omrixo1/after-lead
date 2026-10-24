import { MembershipRole } from '@prisma/client'

import { defaultScopesForRole, defaultSubjectForRole } from './ai-access.types'
import { AiToolsService } from './ai-tools.service'

describe('AiToolsService permissions / scopes', () => {
  const dashboard = { getOverview: jest.fn() }
  const prisma = {
    order: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
  }
  const svc = new AiToolsService(prisma as never, dashboard as never)

  function actor(opts: {
    role: MembershipRole
    scopes?: ReturnType<typeof defaultScopesForRole>
    permissions?: string[]
  }) {
    const base = defaultSubjectForRole(opts.role).scopes
    return {
      tenantId: 't1',
      userId: 'u1',
      role: opts.role,
      permissions: opts.permissions ?? ['orders.view'],
      scopes: opts.scopes ?? base,
    }
  }

  it('n’expose pas getFinanceSnapshot sans scope finance', () => {
    const tools = svc.toolDefinitions(
      actor({
        role: MembershipRole.AGENT,
        scopes: {
          ...defaultScopesForRole(MembershipRole.AGENT),
          finance: false,
        },
      }),
    )
    expect(tools.some((t) => t.name === 'getFinanceSnapshot')).toBe(false)
  })

  it('expose getFinanceSnapshot aux OWNER avec scope finance', () => {
    const tools = svc.toolDefinitions(actor({ role: MembershipRole.OWNER }))
    expect(tools.some((t) => t.name === 'getFinanceSnapshot')).toBe(true)
  })

  it('refuse getFinanceSnapshot à l’exécution sans scope', async () => {
    const result = await svc.execute(
      actor({
        role: MembershipRole.AGENT,
        scopes: {
          ...defaultScopesForRole(MembershipRole.AGENT),
          finance: false,
        },
      }),
      'getFinanceSnapshot',
      {},
    )
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/droits actuels|administrateur/i)
  })

  it('mes commandes : filtre assignedUserId', async () => {
    prisma.order.findMany.mockResolvedValue([])
    await svc.execute(
      actor({
        role: MembershipRole.AGENT,
        scopes: {
          ...defaultScopesForRole(MembershipRole.AGENT),
          orders: 'mine',
        },
      }),
      'searchOrders',
      { q: 'CMD' },
    )
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ assignedUserId: 'u1' }),
      }),
    )
  })

  it('getOrder d’une autre assignation → introuvable (mes commandes)', async () => {
    prisma.order.findFirst.mockResolvedValue(null)
    const result = await svc.execute(
      actor({
        role: MembershipRole.AGENT,
        scopes: {
          ...defaultScopesForRole(MembershipRole.AGENT),
          orders: 'mine',
        },
      }),
      'getOrder',
      { orderId: 'other-agent-order' },
    )
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/introuvable/i)
    expect(prisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'other-agent-order',
          assignedUserId: 'u1',
        }),
      }),
    )
  })

  it('clients masqués : téléphone toujours masqué', async () => {
    prisma.order.findFirst.mockResolvedValue({
      id: 'o1',
      externalNumber: 'A1',
      customerName: 'Ali Ben',
      customerPhone: '20123456',
      status: 'CONFIRMED',
      total: 10,
      shippingGov: null,
      shippingCity: null,
      shippingAddress: null,
      deliveryNote: null,
      internalNote: null,
      createdAt: new Date(),
      confirmedAt: null,
      carrierAccountId: null,
      trackingNumber: null,
      carrierStatusRaw: null,
      statusHistory: [],
    })
    const result = await svc.execute(
      actor({
        role: MembershipRole.AGENT,
        scopes: {
          ...defaultScopesForRole(MembershipRole.AGENT),
          orders: 'mine',
          clients: 'masked',
        },
      }),
      'getOrder',
      { orderId: 'o1' },
      { revealPhone: true },
    )
    expect(result.ok).toBe(true)
    const data = result.data as { customerPhone: string; customerName: string }
    expect(data.customerPhone).toMatch(/masqué|\*\*\*/)
    expect(data.customerName).not.toBe('Ali Ben')
  })
})
