import { ForbiddenException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { MembershipRole } from '@prisma/client'

import { TenantContextService } from '../tenant/tenant-context.service'
import { TenantRoleGuard } from './tenant-role.guard'

describe('TenantRoleGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as Reflector

  const tenantContext = {
    requireActiveMembership: jest.fn(),
  } as unknown as TenantContextService

  const guard = new TenantRoleGuard(reflector, tenantContext)

  function ctx(user: Record<string, unknown>) {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as never
  }

  it('laisse passer si aucun rôle requis', async () => {
    ;(reflector.getAllAndOverride as jest.Mock).mockReturnValue(undefined)
    await expect(guard.canActivate(ctx({ sub: 'u1' }))).resolves.toBe(true)
  })

  it('accepte OWNER pour apps', async () => {
    ;(reflector.getAllAndOverride as jest.Mock).mockReturnValue([
      MembershipRole.OWNER,
      MembershipRole.TENANT_ADMIN,
    ])
    ;(tenantContext.requireActiveMembership as jest.Mock).mockResolvedValue({
      tenantId: 't1',
      role: MembershipRole.OWNER,
    })
    await expect(guard.canActivate(ctx({ sub: 'u1', aud: 'app' }))).resolves.toBe(true)
  })

  it('refuse AGENT pour apps', async () => {
    ;(reflector.getAllAndOverride as jest.Mock).mockReturnValue([
      MembershipRole.OWNER,
      MembershipRole.TENANT_ADMIN,
    ])
    ;(tenantContext.requireActiveMembership as jest.Mock).mockResolvedValue({
      tenantId: 't1',
      role: MembershipRole.AGENT,
    })
    await expect(guard.canActivate(ctx({ sub: 'u1', aud: 'app' }))).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })
})
