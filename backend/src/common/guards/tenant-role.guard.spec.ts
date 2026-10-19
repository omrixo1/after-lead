import { ForbiddenException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { MembershipRole } from '@prisma/client'

import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { TENANT_ROLES_KEY } from '../decorators/tenant-roles.decorator'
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

  function mockMeta(opts: {
    isPublic?: boolean
    roles?: MembershipRole[]
  }) {
    ;(reflector.getAllAndOverride as jest.Mock).mockImplementation((key: unknown) => {
      if (key === IS_PUBLIC_KEY) return opts.isPublic ?? false
      if (key === TENANT_ROLES_KEY) return opts.roles
      return undefined
    })
  }

  it('laisse passer si aucun rôle requis', async () => {
    mockMeta({})
    await expect(guard.canActivate(ctx({ sub: 'u1' }))).resolves.toBe(true)
  })

  it('accepte OWNER pour apps', async () => {
    mockMeta({
      roles: [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN],
    })
    ;(tenantContext.requireActiveMembership as jest.Mock).mockResolvedValue({
      tenantId: 't1',
      role: MembershipRole.OWNER,
    })
    await expect(guard.canActivate(ctx({ sub: 'u1', aud: 'app' }))).resolves.toBe(true)
  })

  it('refuse AGENT pour apps', async () => {
    // Test outdated: mockait getAllAndOverride sans distinguer IS_PUBLIC_KEY
    // → le tableau de rôles était pris pour isPublic=true et short-circuitait.
    mockMeta({
      roles: [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN],
    })
    ;(tenantContext.requireActiveMembership as jest.Mock).mockResolvedValue({
      tenantId: 't1',
      role: MembershipRole.AGENT,
    })
    await expect(guard.canActivate(ctx({ sub: 'u1', aud: 'app' }))).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })
})
