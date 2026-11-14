import { MembershipRole } from '@prisma/client'

import { sanitizePermissionKeys } from '../team/permissions'
import { ALL_WAREHOUSES_PERMISSION } from './warehouse-access.service'

/** Roles that work the pick floor (same as the pick/pack endpoints). */
export const PICKER_ROLES = new Set<MembershipRole>([
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.PREPARATEUR,
])

export type PickerCandidate = {
  userId: string
  role: MembershipRole
  name: string
  /** WarehouseStaff rows of the member (non-archived warehouses). */
  warehouseIds: string[]
  teamPermissions: unknown[]
}

/**
 * Members who may pick in `warehouseId`, mirroring WarehouseAccessService.scopeFor:
 * admins and `wms.all_warehouses` everywhere, staff without rows tenant-wide, else their rows.
 */
export function eligiblePickers(candidates: PickerCandidate[], warehouseId: string) {
  return candidates
    .filter((c) => {
      if (!PICKER_ROLES.has(c.role)) return false
      if (c.role === MembershipRole.OWNER || c.role === MembershipRole.TENANT_ADMIN) return true
      if (c.teamPermissions.some((p) => sanitizePermissionKeys(p).includes(ALL_WAREHOUSES_PERMISSION))) return true
      return c.warehouseIds.length === 0 || c.warehouseIds.includes(warehouseId)
    })
    .map((c) => ({ id: c.userId, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function pickLineProgress(
  lines: Array<{ qtyExpected: number; qtyPicked: number; shortReason: string | null }>,
) {
  return {
    done: lines.filter((l) => l.qtyPicked >= l.qtyExpected || Boolean(l.shortReason)).length,
    total: lines.length,
  }
}
