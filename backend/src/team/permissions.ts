/**
 * Catalogue unique des permissions d’équipe.
 * Source of truth: packages/shared/src/team-permissions.ts
 */
export {
  PERMISSIONS,
  PERMISSION_KEYS,
  PERMISSION_PAGES,
  PERMISSION_MODULES,
  PERMISSION_PRESETS,
  OLD_TO_NEW_PERMISSIONS,
  NEW_TO_OLD_PERMISSIONS,
  sanitizePermissionKeys,
  persistPermissionKeys,
  expandPermissionKeys,
  mapStoredPermissionKeys,
  applyPermissionToggle,
  type PermissionDef,
  type PermissionPresetId,
} from '@afterlead/shared'

import {
  PERMISSION_KEYS,
  expandPermissionKeys,
} from '@afterlead/shared'

/** Packers with no team keep today's floor permissions until they are put on a team. */
export const PREPARATEUR_FALLBACK_PERMISSIONS = expandPermissionKeys([
  'inventory.view',
  'inventory.adjust',
  'warehouse.locations.view',
  'warehouse.putaway.view',
  'warehouse.prep.view',
  'warehouse.prep.pick',
  'warehouse.prep.pack',
  'warehouse.counts.view',
  'warehouse.movements.view',
  'warehouse.movements.move',
  'shipping.print',
])

export type TeamAccessInput = {
  id: string
  permissions: string[]
  restrictStages: boolean
  stageAccess: Array<{ stageId: string; canView: boolean; canManage: boolean }>
}

export type EffectiveAccess = {
  isAdmin: boolean
  permissions: string[]
  /** true = aucune restriction d’étapes (toutes visibles/gérables). */
  stagesUnrestricted: boolean
  /** Quand restreint : étapes visibles (Gérer implique Voir). null si non restreint. */
  stageView: string[] | null
  stageManage: string[] | null
  /** orders.view_assigned sans orders.view : listes limitées aux assignées. */
  viewAssignedOnly: boolean
}

/** Permissions effectives = union des équipes. Admin = tout, sans restriction. */
export function computeEffectiveAccess(isAdmin: boolean, teams: TeamAccessInput[]): EffectiveAccess {
  if (isAdmin) {
    return {
      isAdmin: true,
      permissions: [...PERMISSION_KEYS],
      stagesUnrestricted: true,
      stageView: null,
      stageManage: null,
      viewAssignedOnly: false,
    }
  }
  const permissions = [...new Set(teams.flatMap((team) => expandPermissionKeys(team.permissions)))]
  const hasRestrictedTeam = teams.some((team) => team.restrictStages)
  const hasUnrestrictedTeam = teams.some((team) => !team.restrictStages)
  const viewAssignedOnly = permissions.includes('orders.view_assigned') && !permissions.includes('orders.view')
  if (!hasRestrictedTeam || hasUnrestrictedTeam) {
    return {
      isAdmin: false,
      permissions,
      stagesUnrestricted: true,
      stageView: null,
      stageManage: null,
      viewAssignedOnly,
    }
  }
  const view = new Set<string>()
  const manage = new Set<string>()
  for (const team of teams) {
    if (!team.restrictStages) continue
    for (const row of team.stageAccess) {
      if (row.canManage) {
        manage.add(row.stageId)
        view.add(row.stageId)
      } else if (row.canView) {
        view.add(row.stageId)
      }
    }
  }
  return {
    isAdmin: false,
    permissions,
    stagesUnrestricted: false,
    stageView: [...view],
    stageManage: [...manage],
    viewAssignedOnly,
  }
}
