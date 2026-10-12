import { ForbiddenException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { PlatformRole } from '@prisma/client'
import type { ExecutionContext } from '@nestjs/common'

import { PLATFORM_ROLES_KEY } from '../decorators/platform-roles.decorator'
import { PlatformRoleGuard } from './platform-role.guard'

function httpContext(user: { platformRole?: PlatformRole | null } | undefined): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as ExecutionContext
}

describe('PlatformRoleGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as Reflector
  const guard = new PlatformRoleGuard(reflector)

  it('laisse passer sans décorateur', () => {
    ;(reflector.getAllAndOverride as jest.Mock).mockReturnValue(undefined)
    expect(guard.canActivate(httpContext(undefined))).toBe(true)
  })

  it('refuse un admin sur une route super admin', () => {
    ;(reflector.getAllAndOverride as jest.Mock).mockReturnValue([PlatformRole.SUPER_ADMIN])
    expect(() =>
      guard.canActivate(httpContext({ platformRole: PlatformRole.PLATFORM_ADMIN })),
    ).toThrow(ForbiddenException)
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(PLATFORM_ROLES_KEY, expect.any(Array))
  })

  it('accepte le super admin', () => {
    ;(reflector.getAllAndOverride as jest.Mock).mockReturnValue([PlatformRole.SUPER_ADMIN])
    expect(guard.canActivate(httpContext({ platformRole: PlatformRole.SUPER_ADMIN }))).toBe(true)
  })
})
