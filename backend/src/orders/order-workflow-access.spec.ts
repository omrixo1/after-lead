import { BadRequestException, ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { OrderWorkflowService } from './order-workflow.service'

/**
 * Étape 2 des décisions Utilisateurs & Équipes :
 * un déplacement vers une étape non gérable par les équipes du membre
 * doit renvoyer 403 (ForbiddenException), pas 400.
 */
describe('OrderWorkflowService — accès étape (403)', () => {
  function makeService(teamRows: unknown[]) {
    const prisma = {
      workTeamMember: { findMany: async () => teamRows },
    }
    return new OrderWorkflowService(prisma as never, {} as never) as unknown as {
      assertCanManageStage: (
        tenantId: string,
        actor: { userId?: string; role?: MembershipRole },
        stageId: string,
      ) => Promise<void>
    }
  }

  const restrictedTeamNoManage = [
    {
      team: {
        id: 't1',
        permissions: ['orders.view'],
        restrictStages: true,
        stageAccess: [{ stageId: 's-view', canView: true, canManage: false }],
      },
    },
  ]

  it('refuse en 403 le déplacement vers une étape seulement visible', async () => {
    const svc = makeService(restrictedTeamNoManage)
    const err = await svc
      .assertCanManageStage('tenant', { userId: 'u1', role: MembershipRole.AGENT }, 's-view')
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ForbiddenException)
    expect(err).not.toBeInstanceOf(BadRequestException)
  })

  it('autorise le déplacement vers une étape gérable', async () => {
    const svc = makeService([
      {
        team: {
          id: 't1',
          permissions: ['orders.view'],
          restrictStages: true,
          stageAccess: [{ stageId: 's-manage', canView: true, canManage: true }],
        },
      },
    ])
    await expect(
      svc.assertCanManageStage('tenant', { userId: 'u1', role: MembershipRole.AGENT }, 's-manage'),
    ).resolves.toBeUndefined()
  })

  it('admin et équipe non restreinte : jamais bloqués', async () => {
    const svc = makeService(restrictedTeamNoManage)
    await expect(
      svc.assertCanManageStage('tenant', { userId: 'u1', role: MembershipRole.TENANT_ADMIN }, 's-view'),
    ).resolves.toBeUndefined()

    const svcFree = makeService([
      { team: { id: 't2', permissions: [], restrictStages: false, stageAccess: [] } },
    ])
    await expect(
      svcFree.assertCanManageStage('tenant', { userId: 'u1', role: MembershipRole.AGENT }, 's-view'),
    ).resolves.toBeUndefined()
  })
})
