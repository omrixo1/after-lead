import { MembershipRole } from '@prisma/client'

import { AiToolsService } from './ai-tools.service'

describe('AiToolsService permissions', () => {
  const dashboard = { getOverview: jest.fn() }
  const prisma = {}
  const svc = new AiToolsService(prisma as never, dashboard as never)

  it('n’expose pas getFinanceSnapshot aux agents', () => {
    const tools = svc.toolDefinitions({
      tenantId: 't1',
      userId: 'u1',
      role: MembershipRole.AGENT,
      permissions: ['orders.view', 'finance.view'],
    })
    expect(tools.some((t) => t.name === 'getFinanceSnapshot')).toBe(false)
  })

  it('expose getFinanceSnapshot aux OWNER', () => {
    const tools = svc.toolDefinitions({
      tenantId: 't1',
      userId: 'u1',
      role: MembershipRole.OWNER,
      permissions: [],
    })
    expect(tools.some((t) => t.name === 'getFinanceSnapshot')).toBe(true)
  })

  it('refuse getFinanceSnapshot pour un agent à l’exécution', async () => {
    const result = await svc.execute(
      {
        tenantId: 't1',
        userId: 'u1',
        role: MembershipRole.AGENT,
        permissions: ['orders.view'],
      },
      'getFinanceSnapshot',
      {},
    )
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/Finance|OWNER|ADMIN/i)
  })
})
