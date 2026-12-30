import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { OWNER_ONLY_KEY } from '../decorators/owner-only.decorator'
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator'
import { TENANT_ROLES_KEY } from '../decorators/tenant-roles.decorator'
import { TenantContextService } from '../tenant/tenant-context.service'

@Injectable()
export class TenantRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContext: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic) return true

    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      REQUIRE_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    )
    const ownerOnly = this.reflector.getAllAndOverride<string | undefined>(OWNER_ONLY_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    // Team keys are the authority once a handler is stamped.
    if (required?.length || ownerOnly) return true

    const roles = this.reflector.getAllAndOverride<MembershipRole[] | undefined>(
      TENANT_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    )
    if (!roles?.length) return true

    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayloadUser }>()
    const user = req.user
    if (!user) throw new ForbiddenException()

    const membership = await this.tenantContext.requireActiveMembership(user)
    if (!roles.includes(membership.role)) {
      throw new ForbiddenException(
        `Rôle ${membership.role} insuffisant — requis : ${roles.join(' | ')}.`,
      )
    }
    return true
  }
}
