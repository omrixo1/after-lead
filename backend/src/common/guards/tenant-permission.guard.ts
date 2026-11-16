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
import { PrismaService } from '../../prisma/prisma.service'
import { sanitizePermissionKeys } from '../../team/permissions'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator'
import { TenantContextService } from '../tenant/tenant-context.service'

/**
 * Enforcement serveur des permissions d’équipe (décision produit : pas seulement l’UI).
 * - Aucun @RequirePermission → laisse passer (les autres guards s’appliquent).
 * - OWNER / TENANT_ADMIN → bypass total.
 * - Sinon : permissions effectives = union des équipes du membre (WorkTeamMember).
 *   Une seule des clés demandées suffit (sémantique OU du décorateur).
 */
@Injectable()
export class TenantPermissionGuard implements CanActivate {
  /** Short TTL — hot confirmation paths must not hit WorkTeam every request. */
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

    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      REQUIRE_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    )
    if (!required?.length) return true

    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayloadUser }>()
    const user = req.user
    if (!user) throw new ForbiddenException('Vous n’avez pas la permission requise.')

    const membership = await this.tenantContext.requireActiveMembership(user)
    if (membership.role === MembershipRole.OWNER || membership.role === MembershipRole.TENANT_ADMIN) {
      return true
    }
    // Préparateur WMS : inventaire sol + permissions wms.* sans équipe dédiée.
    const preparateurOk = new Set([
      'inventory.view',
      'inventory.adjust',
      'wms.view',
      'wms.putaway',
      'wms.pick',
      'wms.pack',
      'wms.labels',
      'wms.move',
      'wms.counts',
    ])
    if (
      membership.role === MembershipRole.PREPARATEUR &&
      required.every((k) => preparateurOk.has(k))
    ) {
      return true
    }

    const cacheKey = `${user.sub}:${membership.tenantId}`
    let effective = this.permCache.get(cacheKey)
    if (!effective || Date.now() - effective.at >= TenantPermissionGuard.PERM_TTL_MS) {
      const rows = await this.prisma.workTeamMember.findMany({
        where: { userId: user.sub, team: { tenantId: membership.tenantId } },
        select: { team: { select: { permissions: true } } },
      })
      effective = {
        at: Date.now(),
        keys: new Set(rows.flatMap((row) => sanitizePermissionKeys(row.team.permissions))),
      }
      this.permCache.set(cacheKey, effective)
    }
    if (required.some((key) => effective!.keys.has(key))) return true

    throw new ForbiddenException(
      `Vous n’avez pas la permission requise (${required.join(' ou ')}).`,
    )
  }
}
