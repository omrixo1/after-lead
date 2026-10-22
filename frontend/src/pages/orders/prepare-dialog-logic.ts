/**
 * Logique pure du dialogue « Envoyer en préparation » :
 * choix d’entrepôt par défaut, transporteur par défaut (jamais vide),
 * résumé du pré-contrôle de stock. Testé unitairement.
 */

/** Choix explicite « Sans transporteur (bordereau After Lead) ». */
export const PREPARE_NO_CARRIER = 'none'

/** Valeur du select : entrepôt assigné à chaque commande. */
export const PREPARE_ASSIGNED = 'assigned'

export type PreparePreviewOrder = {
  orderId: string
  externalNumber: string | null
  assignedWarehouseId: string | null
  assignedWarehouseName: string | null
  effectiveWarehouseId: string | null
  stockOk: boolean
  reason: string | null
  shipperRouted: boolean
}

export type PrepareWarehouseLike = { id: string; name: string }

export type PrepareCarrierLike = {
  id: string
  warehouseId?: string | null
  isDefault?: boolean
  active?: boolean
}

/**
 * Choix d’entrepôt initial :
 * - un seul entrepôt actif → cet entrepôt (affiché en lecture seule) ;
 * - toutes les commandes locales partagent le même entrepôt assigné → lui ;
 * - sinon « Entrepôt assigné à chaque commande ».
 */
export function initialWarehouseChoice(
  activeWarehouses: PrepareWarehouseLike[],
  previewOrders: PreparePreviewOrder[],
): string {
  if (activeWarehouses.length === 1) return activeWarehouses[0]!.id
  const assigned = new Set(
    previewOrders
      .filter((o) => !o.shipperRouted)
      .map((o) => o.assignedWarehouseId)
      .filter((id): id is string => Boolean(id)),
  )
  if (assigned.size === 1) return [...assigned][0]!
  return PREPARE_ASSIGNED
}

/** Répartition « 3 · Tunis, 2 · Sfax » des entrepôts assignés (hors Shipper). */
export function assignedWarehouseChips(
  previewOrders: PreparePreviewOrder[],
): Array<{ warehouseId: string | null; name: string | null; count: number }> {
  const map = new Map<string, { warehouseId: string | null; name: string | null; count: number }>()
  for (const o of previewOrders) {
    if (o.shipperRouted) continue
    const key = o.assignedWarehouseId ?? '__none__'
    const prev = map.get(key)
    if (prev) prev.count += 1
    else
      map.set(key, {
        warehouseId: o.assignedWarehouseId,
        name: o.assignedWarehouseName,
        count: 1,
      })
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
}

/**
 * Transporteur par défaut — jamais vide :
 * défaut de l’entrepôt effectif → compte de l’entrepôt → défaut des
 * réglages → compte par défaut → premier compte → « Sans transporteur ».
 */
export function defaultCarrierId(opts: {
  accounts: PrepareCarrierLike[]
  settingsDefaultId?: string | null
  warehouseId?: string | null
}): string {
  const accounts = opts.accounts.filter((a) => a.active !== false)
  if (opts.warehouseId) {
    const forWarehouse = accounts.filter((a) => a.warehouseId === opts.warehouseId)
    const whDefault = forWarehouse.find((a) => a.isDefault)
    if (whDefault) return whDefault.id
    if (forWarehouse[0]) return forWarehouse[0].id
  }
  if (opts.settingsDefaultId && accounts.some((a) => a.id === opts.settingsDefaultId)) {
    return opts.settingsDefaultId
  }
  const globalDefault = accounts.find((a) => a.isDefault)
  if (globalDefault) return globalDefault.id
  if (accounts[0]) return accounts[0].id
  return PREPARE_NO_CARRIER
}

/** Résumé du pré-contrôle : prêtes / sans stock / exclues Shipper. */
export function summarizePreview(previewOrders: PreparePreviewOrder[]) {
  const local = previewOrders.filter((o) => !o.shipperRouted)
  return {
    ready: local.filter((o) => o.stockOk).length,
    noStock: local.filter((o) => !o.stockOk).length,
    shipperExcluded: previewOrders.length - local.length,
    total: previewOrders.length,
  }
}
