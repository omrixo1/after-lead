import type { Prisma } from '@prisma/client'

/**
 * Utilisateurs ERP rattachés à un tenant (frontend).
 * Exclut les owners plateforme (super admin sans organisation).
 */
export const tenantErpUserWhere: Prisma.UserWhereInput = {
  tenantId: { not: null },
}
