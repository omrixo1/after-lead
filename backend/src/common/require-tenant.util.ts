import { ForbiddenException } from '@nestjs/common'

/** Exige un tenant explicite avant toute requête Prisma scoping données. */
export function requireTenantId(
  tenantId: string | null | undefined,
  message = 'Aucune organisation assignée à ce compte — contactez un administrateur.',
): string {
  const t = tenantId?.trim()
  if (!t) throw new ForbiddenException(message)
  return t
}
