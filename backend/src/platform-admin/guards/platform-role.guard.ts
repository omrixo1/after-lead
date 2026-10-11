import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { PlatformRole } from '@prisma/client'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { PLATFORM_ROLES_KEY } from '../decorators/platform-roles.decorator'

@Injectable()
export class PlatformRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(PLATFORM_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (!roles?.length) return true

    const req = context.switchToHttp().getRequest<{ user?: JwtPayloadUser }>()
    const role = req.user?.platformRole
    if (role && roles.includes(role)) return true
    throw new ForbiddenException('Action réservée à un autre rôle plateforme.')
  }
}
