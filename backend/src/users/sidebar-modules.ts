/**
 * Catalogue des modules optionnels de la sidebar principale.
 * Accueil et Réglages ne sont pas configurables (toujours visibles).
 */
export const SIDEBAR_MODULE_KEYS = [
  'analytics',
  'finance',
  'orders',
  'products',
  'procurement',
  'pos',
] as const

export type SidebarModuleKey = (typeof SIDEBAR_MODULE_KEYS)[number]

export type SidebarModules = Record<SidebarModuleKey, boolean>

export const DEFAULT_SIDEBAR_MODULES: SidebarModules = {
  analytics: true,
  finance: true,
  orders: true,
  products: true,
  procurement: true,
  pos: true,
}

/** Fusionne un JSON partiel avec les défauts (tout activé). */
export function sanitizeSidebarModules(input: unknown): SidebarModules {
  const out: SidebarModules = { ...DEFAULT_SIDEBAR_MODULES }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out
  const raw = input as Record<string, unknown>
  for (const key of SIDEBAR_MODULE_KEYS) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key]
  }
  return out
}
