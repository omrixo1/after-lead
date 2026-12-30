import { SetMetadata } from '@nestjs/common'

export const REQUIRE_PERMISSION_KEY = 'require_permission'

/**
 * Permission(s) d’équipe requises pour cet endpoint (catalogue : team/permissions.ts).
 * Sémantique « OU » : une seule des clés listées suffit.
 * OWNER and TENANT_ADMIN pass. Other members need the key on a team (see TenantPermissionGuard).
 */
export const RequirePermission = (...keys: string[]) =>
  SetMetadata(REQUIRE_PERMISSION_KEY, keys)

/**
 * GET reads that operational pages load (settings payload, carriers, warehouses,
 * channel options, AI status). Any of these page-view keys is enough.
 * Settings keys stay on settings pages and on writes.
 */
export const PAGE_VIEW_READ_KEYS = [
  'home.view',
  'confirmation.view',
  'confirmation.view_assigned',
  'orders.view',
  'orders.view_assigned',
  'warehouse.prep.view',
  'warehouse.ready.view',
  'warehouse.locations.view',
  'warehouse.reception.view',
  'warehouse.putaway.view',
  'warehouse.movements.view',
  'warehouse.counts.view',
  'shipping.view',
  'returns.view',
  'products.view',
  'inventory.view',
] as const

/** Alias used by the step-2 catalogue lint (`@Permission`). */
export const Permission = RequirePermission
