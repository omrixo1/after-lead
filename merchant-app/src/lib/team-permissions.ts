/**
 * Miroir frontend du catalogue serveur (backend/src/team/permissions.ts).
 * Une permission = une clé ici + une ligne côté serveur.
 * Libellés et descriptions : clés i18n `teamPerm.*` (fr/en/ar).
 */
import type { MessageKey } from '@/lib/i18n'

export type PermissionDef = {
  key: string
}

export type PermissionModule = {
  id: string
  permissions: PermissionDef[]
}

export function permissionModuleLabelKey(moduleId: string): MessageKey {
  return `teamPerm.module.${moduleId}` as MessageKey
}

export function permissionLabelKey(key: string): MessageKey {
  return `teamPerm.${key}` as MessageKey
}

export function permissionDescKey(key: string): MessageKey {
  return `teamPerm.${key}.desc` as MessageKey
}

export const PERMISSION_MODULES: PermissionModule[] = [
  {
    id: 'orders',
    permissions: [
      { key: 'orders.view' },
      { key: 'orders.view_assigned' },
      { key: 'orders.manage' },
      { key: 'orders.delete' },
      { key: 'orders.assign' },
      { key: 'orders.settings' },
    ],
  },
  {
    id: 'confirmation',
    permissions: [
      { key: 'confirmation.view' },
      { key: 'confirmation.view_assigned' },
      { key: 'confirmation.act' },
      { key: 'confirmation.edit_quantity' },
      { key: 'confirmation.settings' },
    ],
  },
  {
    id: 'supervision',
    permissions: [
      { key: 'supervision.view' },
    ],
  },
  {
    id: 'returns',
    permissions: [
      { key: 'returns.view' },
      { key: 'returns.manage' },
    ],
  },
  {
    id: 'manifests',
    permissions: [
      { key: 'manifests.view' },
      { key: 'manifests.create' },
      { key: 'manifests.manage' },
    ],
  },
  {
    id: 'products',
    permissions: [
      { key: 'products.view' },
      { key: 'products.manage' },
      { key: 'products.delete' },
      { key: 'products.settings' },
    ],
  },
  {
    id: 'inventory',
    permissions: [
      { key: 'inventory.view' },
      { key: 'inventory.adjust' },
      { key: 'internal_release.create' },
      { key: 'internal_release.approve' },
      { key: 'internal_release.handover' },
    ],
  },
  {
    id: 'wms',
    permissions: [
      { key: 'wms.view' },
      { key: 'wms.putaway' },
      { key: 'wms.pick' },
      { key: 'wms.pack' },
      { key: 'wms.pack.manual_confirm' },
      { key: 'wms.labels' },
      { key: 'wms.move' },
      { key: 'wms.counts' },
      { key: 'wms.all_warehouses' },
      { key: 'wms.team.view' },
      { key: 'wms.handouts.manage' },
      { key: 'wms.layout' },
    ],
  },
  {
    id: 'delivery',
    permissions: [
      { key: 'delivery.view' },
      { key: 'delivery.manage' },
    ],
  },
  {
    id: 'users',
    permissions: [
      { key: 'users.manage' },
    ],
  },
  {
    id: 'settings',
    permissions: [
      { key: 'settings.manage' },
      { key: 'activity.view' },
    ],
  },
  {
    id: 'analytics',
    permissions: [{ key: 'analytics.view' }],
  },
  {
    id: 'procurement',
    permissions: [{ key: 'procurement.view' }, { key: 'procurement.manage' }],
  },
  {
    id: 'finance',
    permissions: [{ key: 'finance.view' }, { key: 'finance.manage' }],
  },
  {
    id: 'pos',
    permissions: [
      { key: 'pos.sell' },
      { key: 'pos.settings' },
      { key: 'pos.price_edit' },
      { key: 'pos.discount' },
      { key: 'pos.cancel' },
    ],
  },
]

export const ALL_PERMISSION_KEYS: string[] = PERMISSION_MODULES.flatMap((module) =>
  module.permissions.map((permission) => permission.key),
)

/** Ticking a key also ticks these by default; each stays removable on its own. */
export const PERMISSION_DEFAULTS_WITH: Record<string, string[]> = {
  'wms.all_warehouses': ['wms.pack.manual_confirm', 'wms.team.view', 'wms.handouts.manage'],
}

export function grantPermission(current: string[], key: string): string[] {
  return [...new Set([...current, key, ...(PERMISSION_DEFAULTS_WITH[key] ?? [])])]
}
