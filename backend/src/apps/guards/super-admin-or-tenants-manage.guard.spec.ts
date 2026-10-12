import { ForbiddenException } from '@nestjs/common'
import { PlatformPermission, PlatformRole } from '@prisma/client'

import { SuperAdminOrTenantsManageGuard } from './super-admin-or-tenants-manage.guard'

function ctx(user: unknown) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as never
}

describe('SuperAdminOrTenantsManageGuard', () => {
  it('autorise SUPER_ADMIN', async () => {
    const guard = new SuperAdminOrTenantsManageGuard({ platformAdminPermission: { findUnique: jest.fn() } } as never)
    await expect(
      guard.canActivate(ctx({ sub: 'u1', platformRole: PlatformRole.SUPER_ADMIN })),
    ).resolves.toBe(true)
  })

  it('autorise TENANTS_MANAGE', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 'g1' })
    const guard = new SuperAdminOrTenantsManageGuard({ platformAdminPermission: { findUnique } } as never)
    await expect(
      guard.canActivate(ctx({ sub: 'u1', platformRole: PlatformRole.PLATFORM_ADMIN })),
    ).resolves.toBe(true)
    expect(findUnique).toHaveBeenCalledWith({
      where: { userId_permission: { userId: 'u1', permission: PlatformPermission.TENANTS_MANAGE } },
      select: { id: true },
    })
  })

  it('refuse sans rôle ni permission', async () => {
    const guard = new SuperAdminOrTenantsManageGuard({
      platformAdminPermission: { findUnique: jest.fn().mockResolvedValue(null) },
    } as never)
    await expect(guard.canActivate(ctx({ sub: 'u1', platformRole: PlatformRole.PLATFORM_ADMIN }))).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })
})
