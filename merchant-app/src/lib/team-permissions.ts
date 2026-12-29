/**
 * Frontend mirror of the shared permission catalogue.
 * Labels: i18n `teamPerm.*`.
 */
import type { MessageKey } from '@/lib/i18n'
import {
  PERMISSION_KEYS,
  PERMISSION_MODULES as SHARED_MODULES,
  PERMISSION_PAGES,
  PERMISSION_PRESETS,
  PERMISSIONS,
  applyPermissionToggle,
  persistPermissionKeys,
  type PermissionDef,
  type PermissionPage,
  type PermissionPresetId,
} from '@afterlead/shared'

export type { PermissionDef, PermissionPage, PermissionPresetId }
export {
  PERMISSION_KEYS as ALL_PERMISSION_KEYS,
  PERMISSION_PAGES,
  PERMISSION_PRESETS,
  PERMISSIONS,
  applyPermissionToggle,
  persistPermissionKeys,
}

export type PermissionModule = {
  id: string
  pages: PermissionPage[]
  permissions: PermissionDef[]
}

export function permissionModuleLabelKey(moduleId: string): MessageKey {
  return `teamPerm.module.${moduleId}` as MessageKey
}

export function permissionPageLabelKey(moduleId: string, pageId: string): MessageKey {
  return `teamPerm.page.${moduleId}.${pageId}` as MessageKey
}

export function permissionLabelKey(key: string): MessageKey {
  return `teamPerm.${key}` as MessageKey
}

export function permissionDescKey(key: string): MessageKey {
  return `teamPerm.${key}.desc` as MessageKey
}

export function permissionPresetLabelKey(id: PermissionPresetId): MessageKey {
  return `teamPerm.preset.${id}` as MessageKey
}

export const PERMISSION_MODULES: PermissionModule[] = SHARED_MODULES.map((module) => ({
  id: module.id,
  pages: module.pages,
  permissions: PERMISSIONS.filter((row) => row.module === module.id),
}))

export const PERMISSION_DEFAULTS_WITH: Record<string, string[]> = {
  'warehouse.all_warehouses': ['warehouse.prep.manual_confirm', 'analytics.warehouse', 'warehouse.ready.plan'],
}

export function grantPermission(current: string[], key: string): string[] {
  let next = applyPermissionToggle(current, key, true)
  for (const extra of PERMISSION_DEFAULTS_WITH[key] ?? []) {
    next = applyPermissionToggle(next, extra, true)
  }
  return next
}

export function permissionByKey(key: string): PermissionDef | undefined {
  return PERMISSIONS.find((row) => row.key === key)
}
