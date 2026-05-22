import { BadRequestException, ForbiddenException } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'

/**
 * Détermine l’identifiant tenant pour une requête authentifiée.
 * Les utilisateurs classiques ont toujours `user.tenantId` dans le jeton (JWT stratégie + login).
 * Un super-admin sans tenant assigné doit fournir `tenantId` (query ou body selon endpoint).
 */
export function resolveRequestTenantId(
  user: JwtPayloadUser,
  tenantIdHint?: string | null,
): string {
  const fromUser = user.tenantId?.trim()
  if (fromUser) return fromUser

  if (!user.isSuperAdmin) {
    throw new ForbiddenException(
      'Aucune organisation assignée à ce compte — contactez un administrateur.',
    )
  }

  const q = tenantIdHint?.trim()
  if (!q) {
    throw new BadRequestException(
      'Super-admin sans tenant dans le jeton : renseignez le query param `tenantId` (identifiant du tenant ERP).',
    )
  }

  return q
}
