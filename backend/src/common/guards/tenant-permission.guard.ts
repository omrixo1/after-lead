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
import { TOKEN_AUDIENCE_ADMIN } from '../../auth/token-audience'
import { PrismaService } from '../../prisma/prisma.service'
import { sanitizePermissionKeys } from '../../team/permissions'
import { OWNER_ONLY_KEY } from '../decorators/owner-only.decorator'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator'
import { TenantContextService } from '../tenant/tenant-context.service'

/**
 * Tenant permission enforcement.
 * - @Public skips the check.
 * - Platform admin tokens are gated by the platform guards, not tenant keys.
 * - @OwnerOnly is tenant OWNER only.
 * - Missing @RequirePermission is 403 (fail closed).
 * - OWNER and TENANT_ADMIN bypass permission keys.
 * - A restricted admin is a normal member on the Sous-admin preset team.
 * - Every member gets home.view.
 */
@Injectable()
export class TenantPermissionGuard implements CanActivate {
  private readonly permCache = new Map<string, { at: number; keys: Set<string> }>()
  private static readonly PERM_TTL_MS = 30_000

  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContext: TenantContextService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic) return true

    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayloadUser }>()
    const user = req.user
    if (!user) throw new ForbiddenException('Vous n’avez pas la permission requise.')

    if (user.aud === TOKEN_AUDIENCE_ADMIN) {
      if (
        user.platformRole === 'SUPER_ADMIN' ||
        user.platformRole === 'PLATFORM_ADMIN' ||
        user.isSuperAdmin
      ) {
        return true
      }
      throw new ForbiddenException('Accès réservé à l’équipe After Lead (admin.afterlead.io).')
    }

    const ownerOnly = this.reflector.getAllAndOverride<string | undefined>(OWNER_ONLY_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      REQUIRE_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    )

    const membership = await this.tenantContext.requireActiveMembership(user)
    if (ownerOnly) {
      if (membership.role === MembershipRole.OWNER) return true
      throw new ForbiddenException('Vous n’avez pas la permission requise.')
    }
    if (!required?.length) {
      throw new ForbiddenException('Vous n’avez pas la permission requise.')
    }
    if (membership.role === MembershipRole.OWNER || membership.role === MembershipRole.TENANT_ADMIN) {
      return true
    }
    const cacheKey = `${user.sub}:${membership.tenantId}:${membership.role}`
    let effective = this.permCache.get(cacheKey)
    if (user.teamPermissions) {
      const keys = new Set(user.teamPermissions)
      keys.add('home.view')
      effective = { at: Date.now(), keys }
      this.permCache.set(cacheKey, effective)
    } else if (!effective || Date.now() - effective.at >= TenantPermissionGuard.PERM_TTL_MS) {
      const rows = await this.prisma.workTeamMember.findMany({
        where: { userId: user.sub, team: { tenantId: membership.tenantId } },
        select: { team: { select: { permissions: true } } },
      })
      const keys = new Set(rows.flatMap((row) => sanitizePermissionKeys(row.team.permissions)))
      keys.add('home.view')
      effective = { at: Date.now(), keys }
      this.permCache.set(cacheKey, effective)
    }
    if (required.some((key) => effective!.keys.has(key))) return true

    const key = required.join(' ou ')
    throw new ForbiddenException({
      message: `Vous n’avez pas la permission requise (${key}).`,
      messageParams: { key },
    })
  }
}
