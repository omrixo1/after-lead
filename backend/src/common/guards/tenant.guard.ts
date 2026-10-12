import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { SKIP_TENANT_KEY } from '../decorators/skip-tenant.decorator'

function requestPath(req: Request): string {
  const raw = req.originalUrl || req.url || req.path || ''
  return raw.split('?')[0] || ''
}

/**
 * Hors routes @Public(), exige `tenantId` dans le JWT pour toute route données
 * (y compris super-admin org). Seuls /auth/me et /auth/logout acceptent tenantId null.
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
    // Profil / déconnexion : JWT suffit (ex. compte Google sans tenant assigné).
    if (path === '/auth/me' || path === '/auth/logout') return true
    // Préférences et profil du compte connecté (owner sans org).
    if (path.startsWith('/users/me/')) return true

    const user = req.user
    if (!user) return true

    // L’équipe plateforme n’a pas de tenant. Audience admin vérifiée par AudienceGuard.
    if (path.startsWith('/platform')) {
      if (
        (user.platformRole === 'SUPER_ADMIN' ||
          user.platformRole === 'PLATFORM_ADMIN' ||
          user.isSuperAdmin) &&
        user.aud === 'admin'
      ) {
        return true
      }
      throw new ForbiddenException('Accès réservé à l’équipe After Lead (admin.afterlead.io).')
    }

    // Console owner : routes cross-tenant réservées aux super admins sans org.
    if (user.isSuperAdmin && (path.startsWith('/admin/') || path.startsWith('/wallet/'))) {
      return true
    }

    if (!user.tenantId?.trim()) {
      throw new ForbiddenException(
        'Aucune organisation assignée à ce compte — contactez un administrateur.',
      )
    }
    return true
  }
}
