import { ForbiddenException } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'

/**
 * Tenant ERP pour une requête utilisateur classique : toujours celui du JWT.
 * Ne pas utiliser de `tenantId` passé en query/body sur les routes métier
 * (accès cross-tenant réservé à de futures routes `/admin/*`).
 */
export function resolveRequestTenantId(
  user: JwtPayloadUser,
  _tenantIdHint?: string | null,
): string {
  const fromUser = user.tenantId?.trim()
  if (!fromUser) {
    throw new ForbiddenException(
      'Aucune organisation assignée à ce compte — contactez un administrateur.',
    )
  }
  return fromUser
}
