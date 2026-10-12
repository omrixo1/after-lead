import { SetMetadata } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

export const TENANT_ROLES_KEY = 'tenant_roles'

/** Rôles Membership autorisés (JWT aud=app). */
export const TenantRoles = (...roles: MembershipRole[]) =>
  SetMetadata(TENANT_ROLES_KEY, roles)
