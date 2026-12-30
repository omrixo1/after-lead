import { SetMetadata } from '@nestjs/common'

export const REQUIRE_PERMISSION_KEY = 'require_permission'

/**
 * Permission(s) d’équipe requises pour cet endpoint (catalogue : team/permissions.ts).
 * Sémantique « OU » : une seule des clés listées suffit.
 * OWNER passes. Other members need the key on a team (see TenantPermissionGuard).
 */
export const RequirePermission = (...keys: string[]) =>
  SetMetadata(REQUIRE_PERMISSION_KEY, keys)

/** Alias used by the step-2 catalogue lint (`@Permission`). */
export const Permission = RequirePermission
