import { MembershipRole } from '@prisma/client'

import { defaultScopesForRole } from './ai-access.types'
import { AiToolsService } from './ai-tools.service'

/**
 * Isolation tenant + résolution mentions : l’AGENT ne voit que ses commandes,
 * le filtre tenantId est toujours appliqué.
 */
describe('AiToolsService tenant isolation', () => {
  it('restreint searchOrders à assignedUserId pour AGENT', async () => {
    const findMany = jest.fn().mockResolvedValue([])
    const prisma = { order: { findMany } }
    const svc = new AiToolsService(prisma as never, { getOverview: jest.fn() } as never)

    await svc.execute(
      {
        tenantId: 'tenant-A',
        userId: 'agent-1',
        role: MembershipRole.AGENT,
        permissions: ['orders.view'],
        scopes: defaultScopesForRole(MembershipRole.AGENT),
      },
      'searchOrders',
      { q: 'CMD' },
    )

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-A',
          assignedUserId: 'agent-1',
        }),
      }),
    )
  })

  it('ne force pas assignedUserId pour OWNER', async () => {
    const findMany = jest.fn().mockResolvedValue([])
    const prisma = { order: { findMany } }
    const svc = new AiToolsService(prisma as never, { getOverview: jest.fn() } as never)

    await svc.execute(
      {
        tenantId: 'tenant-B',
        userId: 'owner-1',
        role: MembershipRole.OWNER,
        permissions: [],
        scopes: defaultScopesForRole(MembershipRole.OWNER),
      },
      'searchOrders',
      { q: 'CMD' },
    )

    const where = findMany.mock.calls[0][0].where as Record<string, unknown>
    expect(where.tenantId).toBe('tenant-B')
    expect(where.assignedUserId).toBeUndefined()
  })
})
