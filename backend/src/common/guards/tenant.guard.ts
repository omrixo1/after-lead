import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'

/**
 * Hors routes @Public(), exige une organisation ERP pour tout utilisateur non super-admin.
 * Les super-admins peuvent encore agir avec `tenantId` passé aux services (voir resolveRequestTenantId).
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

    const req = context.switchToHttp().getRequest<{
      user?: JwtPayloadUser
      url?: string
    }>()
    const path = req.url?.split('?')[0] ?? ''
    // Profil / déconnexion : JWT suffit (ex. compte Google sans tenant assigné).
    if (path === '/auth/me' || path === '/auth/logout') return true

    const user = req.user
    if (!user) return true

    if (user.isSuperAdmin) return true

    if (!user.tenantId?.trim()) {
      throw new ForbiddenException(
        'Aucune organisation assignée à ce compte — contactez un administrateur.',
      )
    }
    return true
  }
}
