import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_ADMIN, TOKEN_AUDIENCE_APP } from '../../auth/token-audience'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { SKIP_TENANT_KEY } from '../decorators/skip-tenant.decorator'

function requestPath(req: Request): string {
  const raw = req.originalUrl || req.url || req.path || ''
  return raw.split('?')[0] || ''
}

/**
 * Routes marchandes : JWT aud=app + tenantId (Membership).
 * Routes /platform : aud=admin + platformRole (pas de tenant).
 * User.tenantId n’est plus lu.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic) return true

    const skipTenant = this.reflector.getAllAndOverride<boolean>(SKIP_TENANT_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (skipTenant) return true

    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayloadUser }>()
    const path = requestPath(req)
    if (path === '/auth/me' || path === '/auth/logout') return true
    if (path.startsWith('/users/me/')) return true

    const user = req.user
    if (!user) return true

    if (path.startsWith('/platform')) {
      if (
        user.aud === TOKEN_AUDIENCE_ADMIN &&
        (user.platformRole === 'SUPER_ADMIN' ||
          user.platformRole === 'PLATFORM_ADMIN' ||
          user.isSuperAdmin)
      ) {
        return true
      }
      throw new ForbiddenException('Accès réservé à l’équipe After Lead (admin.afterlead.io).')
    }

    if (user.aud !== TOKEN_AUDIENCE_APP || !user.tenantId?.trim() || !user.membershipRole) {
      throw new ForbiddenException(
        'Aucune organisation assignée à ce compte — contactez un administrateur.',
      )
    }
    return true
  }
}
