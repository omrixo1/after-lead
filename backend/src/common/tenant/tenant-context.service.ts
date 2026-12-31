import { ForbiddenException, Injectable } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../../auth/token-audience'
import { PrismaService } from '../../prisma/prisma.service'

/**
 * Résolution unique du tenant marchand : JWT.tenantId vérifié contre une Membership active.
 * Cache en mémoire courte par (userId, tenantId) pour éviter N+1 dans la même requête.
 */
@Injectable()
export class TenantContextService {
  private readonly cache = new Map<string, { tenantId: string; role: MembershipRole; at: number }>()

  constructor(private readonly prisma: PrismaService) {}

  async requireActiveMembership(user: JwtPayloadUser): Promise<{
    tenantId: string
    role: MembershipRole
  }> {
    if (user.aud !== TOKEN_AUDIENCE_APP) {
      throw new ForbiddenException('Jeton admin refusé sur cette route marchand.')
    }
    const tenantId = user.tenantId?.trim()
    if (!tenantId) {
      throw new ForbiddenException('Aucune organisation active sur ce compte.')
    }

    // JwtStrategy a déjà vérifié la membership pour cette requête — pas de 2e RTT.
    if (user.membershipRole) {
      const key = `${user.sub}:${tenantId}`
      this.cache.set(key, { tenantId, role: user.membershipRole, at: Date.now() })
      return { tenantId, role: user.membershipRole }
    }

    const key = `${user.sub}:${tenantId}`
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < 30_000) {
      return { tenantId: hit.tenantId, role: hit.role }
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

    this.cache.set(key, { tenantId: membership.tenantId, role: membership.role, at: Date.now() })
    return { tenantId: membership.tenantId, role: membership.role }
  }

  /** Alias — tenantId JWT uniquement, jamais User.tenantId ni hint query. */
  async resolveTenantId(user: JwtPayloadUser): Promise<string> {
    const { tenantId } = await this.requireActiveMembership(user)
    return tenantId
  }

  /** Après changement de rôle / disable membership. */
  invalidateUser(userId: string): void {
    const prefix = `${userId}:`
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) this.cache.delete(key)
    }
  }
}
