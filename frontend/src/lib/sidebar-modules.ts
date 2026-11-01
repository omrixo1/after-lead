import { getSidebarModules, type SidebarModules } from '@/lib/me-api'

export type { SidebarModules }

export const SIDEBAR_MODULE_KEYS = [
  'analytics',
  'finance',
  'orders',
  'products',
  'procurement',
  'pos',
] as const

export type SidebarModuleKey = (typeof SIDEBAR_MODULE_KEYS)[number]

export const DEFAULT_SIDEBAR_MODULES: SidebarModules = {
  analytics: true,
  finance: true,
  orders: true,
  products: true,
  procurement: true,
  pos: true,
}

export const SIDEBAR_MODULES_CHANGED = 'erp-sidebar-modules-changed'

const CACHE_KEY = 'erp_sidebar_modules_v1'

export function sanitizeSidebarModules(input: unknown): SidebarModules {
  const out: SidebarModules = { ...DEFAULT_SIDEBAR_MODULES }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out
  const raw = input as Record<string, unknown>
  for (const key of SIDEBAR_MODULE_KEYS) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key]
  }
  return out
}

export function readCachedSidebarModules(): SidebarModules {
  if (typeof window === 'undefined') return { ...DEFAULT_SIDEBAR_MODULES }
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return { ...DEFAULT_SIDEBAR_MODULES }
    return sanitizeSidebarModules(JSON.parse(raw) as unknown)
  } catch {
    return { ...DEFAULT_SIDEBAR_MODULES }
  }
}

export function persistSidebarModulesCache(modules: SidebarModules) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(sanitizeSidebarModules(modules)))
  } catch {
    /* ignore quota */
  }
}

export function notifySidebarModulesChanged(modules: SidebarModules) {
  persistSidebarModulesCache(modules)
  window.dispatchEvent(new CustomEvent(SIDEBAR_MODULES_CHANGED, { detail: modules }))
}

const inflight = new Map<string, Promise<SidebarModules>>()

/** Charge (ou réutilise) la config tenant et met à jour le cache local. */
export function ensureSidebarModulesLoaded(token: string): Promise<SidebarModules> {
  const existing = inflight.get(token)
  if (existing) return existing
  const pending = (async () => {
    try {
      const res = await getSidebarModules(token)
      const modules = sanitizeSidebarModules(res.modules)
      persistSidebarModulesCache(modules)
      return modules
    } catch {
      return readCachedSidebarModules()
    } finally {
      inflight.delete(token)
    }
  })()
  inflight.set(token, pending)
  return pending
}
