import type {
  IntegrationCatalogEntry,
  IntegrationUiCategory,
} from '@/lib/integrations-api'

/**
 * Logique d’affichage du catalogue Réglages → Intégrations :
 * section « Connectées », chips de catégories et recherche.
 * Fonctions pures — testées dans integrations.test.ts.
 */

export const INTEGRATION_CATEGORIES: IntegrationUiCategory[] = [
  'boutiques',
  'livraison',
  'fulfillment',
  'messagerie',
  'outils',
]

/**
 * Toujours proposées même sans compte connecté (le reste n’apparaît
 * que si `connectedCount > 0`).
 */
export const ALWAYS_VISIBLE_INTEGRATION_KEYS = new Set(['custom_api', 'internal', 'shipper', 'intigo'])

/** Intégrations dont les réglages métier vivent dans Réglages → Livraison / {provider}. */
export const SHIPPING_SETTINGS_KEYS = new Set(['shipper', 'intigo'])

/** Catalogue réduit : apps actives + API personnalisée, livraison interne, Shipper, Intigo. */
export function visibleCatalogEntries(
  entries: IntegrationCatalogEntry[],
): IntegrationCatalogEntry[] {
  return entries.filter(
    (entry) =>
      entry.connectedCount > 0 || ALWAYS_VISIBLE_INTEGRATION_KEYS.has(entry.key),
  )
}

export type CatalogFilter = {
  category: IntegrationUiCategory | 'all'
  query: string
}

function matchesQuery(entry: IntegrationCatalogEntry, needle: string): boolean {
  if (!needle) return true
  const haystack = `${entry.displayName} ${entry.description} ${entry.key}`.toLowerCase()
  return haystack.includes(needle)
}

export function filterCatalog(
  entries: IntegrationCatalogEntry[],
  filter: CatalogFilter,
): IntegrationCatalogEntry[] {
  const needle = filter.query.trim().toLowerCase()
  return entries.filter((entry) => {
    if (filter.category !== 'all' && entry.uiCategory !== filter.category) return false
    return matchesQuery(entry, needle)
  })
}

/** Section « Connectées » : au moins un compte actif. */
export function connectedEntries(entries: IntegrationCatalogEntry[]): IntegrationCatalogEntry[] {
  return entries.filter((entry) => entry.connectedCount > 0)
}

/** Groupes par catégorie (dans l’ordre d’affichage), catégories vides omises. */
export function groupByCategory(
  entries: IntegrationCatalogEntry[],
): Array<{ category: IntegrationUiCategory; entries: IntegrationCatalogEntry[] }> {
  return INTEGRATION_CATEGORIES.map((category) => ({
    category,
    entries: entries.filter((entry) => entry.uiCategory === category),
  })).filter((group) => group.entries.length > 0)
}
