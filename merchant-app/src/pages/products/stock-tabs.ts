export const STOCK_TABS = ['disponible', 'mouvements', 'comptage', 'endommage'] as const
export type StockTab = (typeof STOCK_TABS)[number]

/** Old `?tab=` / `?vue=` values → the merged Stock tabs (`warehouses` = Réglages › Entrepôts). */
export function legacyStockTab(params: URLSearchParams): StockTab | 'warehouses' | null {
  const tab = params.get('tab')
  if (tab === 'historique') return 'mouvements'
  if (tab === 'emplacements') return 'warehouses'
  if (params.get('vue') === 'qc') return 'endommage'
  return null
}
