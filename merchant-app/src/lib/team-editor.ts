import {
  ALL_MERCHANT_NAV_GROUPS,
  MERCHANT_TOP_NAV,
  type MerchantNavItem,
} from '@/lib/merchant-nav'
import {
  PERMISSION_MODULES,
  PERMISSION_PRESETS,
  PERMISSIONS,
  persistPermissionKeys,
  type PermissionPresetId,
} from '@/lib/team-permissions'

export type ModuleLevel = 'none' | 'view' | 'full' | 'custom'

const PRESET_IDS = Object.keys(PERMISSION_PRESETS) as PermissionPresetId[]

export function keysEqual(a: string[], b: string[]): boolean {
  const left = [...persistPermissionKeys(a)].sort()
  const right = [...persistPermissionKeys(b)].sort()
  return left.length === right.length && left.every((key, i) => key === right[i])
}

export function matchingPreset(permissions: string[]): PermissionPresetId | null {
  const keys = persistPermissionKeys(permissions)
  for (const id of PRESET_IDS) {
    if (keysEqual(keys, [...PERMISSION_PRESETS[id]])) return id
  }
  return null
}

export function moduleKeys(moduleId: string): string[] {
  const module = PERMISSION_MODULES.find((row) => row.id === moduleId)
  if (!module) return []
  return module.pages.flatMap((page) => [page.viewKey, ...page.actions].filter(Boolean))
}

export function moduleViewKeys(moduleId: string): string[] {
  const module = PERMISSION_MODULES.find((row) => row.id === moduleId)
  if (!module) return []
  return module.pages.map((page) => page.viewKey).filter(Boolean)
}

export function moduleLevel(moduleId: string, granted: Set<string>): ModuleLevel {
  const keys = moduleKeys(moduleId)
  const views = new Set(moduleViewKeys(moduleId))
  const on = keys.filter((key) => granted.has(key))
  if (on.length === 0) return 'none'
  if (on.length === keys.length) return 'full'
  const onlyViews = on.every((key) => views.has(key) || key.endsWith('.view_assigned'))
  if (onlyViews && on.some((key) => views.has(key) || key.endsWith('.view_assigned'))) return 'view'
  return 'custom'
}

export function moduleActionCounts(moduleId: string, granted: Set<string>): { on: number; total: number } {
  const module = PERMISSION_MODULES.find((row) => row.id === moduleId)
  if (!module) return { on: 0, total: 0 }
  const actions = module.pages.flatMap((page) => page.actions)
  return { on: actions.filter((key) => granted.has(key)).length, total: actions.length }
}

export function applyModuleLevel(current: string[], moduleId: string, level: 'none' | 'view' | 'full'): string[] {
  const granted = new Set(persistPermissionKeys(current))
  for (const key of moduleKeys(moduleId)) granted.delete(key)
  if (level === 'view') {
    for (const key of moduleViewKeys(moduleId)) granted.add(key)
  } else if (level === 'full') {
    for (const key of moduleKeys(moduleId)) granted.add(key)
  }
  return [...granted]
}

export function permissionDiff(before: string[], after: string[]): { added: string[]; removed: string[] } {
  const prev = new Set(persistPermissionKeys(before))
  const next = new Set(persistPermissionKeys(after))
  return {
    added: [...next].filter((key) => !prev.has(key)),
    removed: [...prev].filter((key) => !next.has(key)),
  }
}

export function visibleModules(granted: Set<string>): string[] {
  return PERMISSION_MODULES.filter((module) => moduleKeys(module.id).some((key) => granted.has(key))).map(
    (module) => module.id,
  )
}

function canSeeNav(granted: Set<string>, permission?: string | readonly string[]): boolean {
  if (!permission) return true
  const keys = typeof permission === 'string' ? [permission] : permission
  return keys.some((key) => {
    if (granted.has(key)) return true
    if (key === 'orders.view' && granted.has('orders.view_assigned')) return true
    if (key === 'confirmation.view' && granted.has('confirmation.view_assigned')) return true
    return false
  })
}

export type SidebarPreviewItem = { id: string; labelKey: string; on: boolean }

export function sidebarPreview(granted: Set<string>): SidebarPreviewItem[] {
  const items: SidebarPreviewItem[] = [
    { id: 'home', labelKey: 'nav.home', on: canSeeNav(granted, 'home.view') },
    { id: 'calendar', labelKey: 'nav.calendar', on: canSeeNav(granted, 'calendar.view') },
  ]
  const push = (nav: MerchantNavItem) => {
    items.push({ id: nav.id, labelKey: nav.labelKey, on: canSeeNav(granted, nav.viewPermission) })
  }
  for (const group of ALL_MERCHANT_NAV_GROUPS) {
    for (const nav of group.items) push(nav)
  }
  for (const nav of MERCHANT_TOP_NAV) {
    if (nav.id === 'home' || nav.id === 'settings') continue
    push(nav)
  }
  items.push({
    id: 'settings',
    labelKey: 'nav.settings',
    on: [...granted].some((key) => key.startsWith('settings.')),
  })
  return items
}

export function moduleAddsDanger(current: string[], moduleId: string, level: 'none' | 'view' | 'full'): string[] {
  if (level !== 'full') return []
  const next = new Set(applyModuleLevel(current, moduleId, level))
  const before = new Set(persistPermissionKeys(current))
  return [...dangerousKeys()].filter((key) => next.has(key) && !before.has(key) && moduleKeys(moduleId).includes(key))
}

const COST_KEYS = new Set(['home.view_amounts', 'analytics.view_costs'])
const SALARY_KEYS = new Set(['finance.payroll', 'hr.payroll'])
const CANCEL_KEYS = new Set(['orders.cancel', 'orders.delete', 'products.delete', 'pos.cancel', 'shipping.retry_cancel'])

export function teamWarnings(granted: Set<string>): Array<'settings' | 'cancel' | 'costs' | 'salaries'> {
  const out: Array<'settings' | 'cancel' | 'costs' | 'salaries'> = []
  if ([...granted].some((key) => key.startsWith('settings.'))) out.push('settings')
  if ([...granted].some((key) => CANCEL_KEYS.has(key))) out.push('cancel')
  if ([...granted].some((key) => COST_KEYS.has(key))) out.push('costs')
  if ([...granted].some((key) => SALARY_KEYS.has(key))) out.push('salaries')
  return out
}

export function dangerousKeys(): Set<string> {
  return new Set(PERMISSIONS.filter((row) => row.dangerous).map((row) => row.key))
}
