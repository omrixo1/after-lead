/**
 * État ouvert/replié des groupes de navigation (sidebar principale et
 * nav Réglages). Objet id de groupe → booléen ; un id absent vaut
 * « ouvert » (défaut). Seuls les ids connus et les booléens survivent.
 */
export const NAV_GROUP_IDS = [
  'orders',
  'products',
  'settings.channels',
  'settings.workflow',
  'settings.inventory',
  'settings.teams',
] as const

export type NavGroupId = (typeof NAV_GROUP_IDS)[number]
export type NavState = Partial<Record<NavGroupId, boolean>>

export function sanitizeNavState(input: unknown): NavState {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const out: NavState = {}
  for (const id of NAV_GROUP_IDS) {
    const value = (input as Record<string, unknown>)[id]
    if (typeof value === 'boolean') out[id] = value
  }
  return out
}
