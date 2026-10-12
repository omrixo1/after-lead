import { ForbiddenException, Injectable, Scope } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../../auth/token-audience'
import { PrismaService } from '../../prisma/prisma.service'

/**
 * Résolution unique du tenant marchand : JWT.tenantId vérifié contre une Membership active.
 * Mis en cache pour la durée de la requête HTTP.
 */
@Injectable({ scope: Scope.REQUEST })
export class TenantContextService {
  private cached: { tenantId: string; role: MembershipRole } | null = null

  constructor(private readonly prisma: PrismaService) {}

  async requireActiveMembership(user: JwtPayloadUser): Promise<{
    tenantId: string
    role: MembershipRole
  }> {
    if (this.cached) return this.cached

    if (user.aud !== TOKEN_AUDIENCE_APP) {
      throw new ForbiddenException('Jeton admin refusé sur cette route marchand.')
    }
    const tenantId = user.tenantId?.trim()
    if (!tenantId) {
      throw new ForbiddenException('Aucune organisation active sur ce compte.')
    }

    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: user.sub,
        tenantId,
        disabledAt: null,
      },
      select: { role: true, tenantId: true },
    })
    if (!membership) {
      throw new ForbiddenException('Membership inactive ou introuvable.')
    }

    this.cached = { tenantId: membership.tenantId, role: membership.role }
    return this.cached
  }

  /** Alias — tenantId JWT uniquement, jamais User.tenantId ni hint query. */
  async resolveTenantId(user: JwtPayloadUser): Promise<string> {
    const { tenantId } = await this.requireActiveMembership(user)
    return tenantId
  }
}
