/**
 * Logique pure du dialogue « Envoyer en préparation » :
 * choix d’entrepôt par défaut, transporteur par défaut (jamais vide),
 * résumé du pré-contrôle de stock. Testé unitairement.
 */

import { matchStoredReason } from '@afterlead/shared'

import { storageGet, storageSet } from '@/lib/storage'
import { operationalWarehouses } from '@/lib/wms-warehouse'

/** Choix explicite « Sans transporteur (étiquette After Lead) ». */
export const PREPARE_NO_CARRIER = 'none'

/** Auto : règles d’affectation puis défaut tenant (ne pas envoyer carrierAccountId). */
export const PREPARE_AUTO = 'auto'

/** Valeur du select : entrepôt assigné à chaque commande. */
export const PREPARE_ASSIGNED = 'assigned'

export type PreparePreviewShortage = {
  variantId: string
  title: string
  sku: string | null
  need: number
  available: number
}

export type PreparePreviewOrder = {
  orderId: string
  externalNumber: string | null
  assignedWarehouseId: string | null
  assignedWarehouseName: string | null
  effectiveWarehouseId: string | null
  stockOk: boolean
  reason: string | null
  shortages?: PreparePreviewShortage[]
  shipperRouted: boolean
  fulfillmentProvider?: string | null
  /** No governorate on the order: no delivery fee, carriers may refuse it. */
  missingGovernorate?: boolean
}

export type PrepareWarehouseLike = { id: string; name: string }

/** Warehouses the dialog may offer: active, not archived, not provider-managed. */
export function prepareWarehouseOptions<
  T extends { active: boolean; archivedAt: string | null; kind?: string | null; providerManaged?: boolean },
>(rows: T[]): T[] {
  return operationalWarehouses(rows).filter((w) => w.active && !w.archivedAt)
}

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

/**
 * True when a preview made on the assigned warehouses already answers for `warehouseId`:
 * every locally prepared order is assigned to it and was checked there.
 */
export function previewMatchesWarehouse(
  previewOrders: PreparePreviewOrder[],
  warehouseId: string,
): boolean {
  const local = previewOrders.filter((o) => !o.shipperRouted)
  return local.every(
    (o) =>
      o.assignedWarehouseId === warehouseId &&
      (o.effectiveWarehouseId ?? o.assignedWarehouseId) === warehouseId,
  )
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
 * Transporteur initial du dialogue : « Auto (règles) » pour laisser
 * resolveForOrder appliquer les règles d’affectation. Les comptes liés
 * à l’entrepôt restent disponibles dans le select si l’agent force un choix.
 */
export function defaultCarrierId(_opts?: {
  accounts?: PrepareCarrierLike[]
  settingsDefaultId?: string | null
  warehouseId?: string | null
}): string {
  return PREPARE_AUTO
}

/** Body carrier for prepare API: omit when Auto so server rules run. */
export function prepareCarrierAccountIdForApi(carrierId: string | null | undefined): string | undefined {
  if (!carrierId || carrierId === PREPARE_AUTO) return undefined
  return carrierId
}

/** Résumé du pré-contrôle : prêtes / sans stock / envoyées au fulfillment (par provider). */
export function summarizePreview(previewOrders: PreparePreviewOrder[]) {
  const local = previewOrders.filter((o) => !o.shipperRouted)
  const byProvider = new Map<string, number>()
  for (const o of previewOrders) {
    if (!o.shipperRouted) continue
    const provider = o.fulfillmentProvider ?? 'shipper'
    byProvider.set(provider, (byProvider.get(provider) ?? 0) + 1)
  }
  return {
    ready: local.filter((o) => o.stockOk).length,
    noStock: local.filter((o) => !o.stockOk).length,
    providerRouted: [...byProvider].map(([provider, count]) => ({ provider, count })),
    total: previewOrders.length,
  }
}

/** Order refs (#1027) of the previewed orders without a governorate. */
export function missingGovernorateRefs(previewOrders: PreparePreviewOrder[]): string[] {
  return previewOrders
    .filter((o) => o.missingGovernorate)
    .map((o) => (o.externalNumber ? `#${o.externalNumber.replace(/^#/, '')}` : o.orderId.slice(-6)))
}

/** Agrège les manques des commandes bloquées (qty = need − available). */
export function aggregatePrepareShortages(
  previewOrders: PreparePreviewOrder[],
): Array<PreparePreviewShortage & { qty: number }> {
  const map = new Map<string, PreparePreviewShortage & { qty: number }>()
  for (const o of previewOrders) {
    if (o.shipperRouted || o.stockOk || !o.shortages?.length) continue
    for (const s of o.shortages) {
      const missing = Math.max(0, s.need - s.available)
      if (missing <= 0) continue
      const prev = map.get(s.variantId)
      if (prev) prev.qty += missing
      else map.set(s.variantId, { ...s, qty: missing })
    }
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty)
}

/** Regroupe les échecs identiques (ex. N× infos Entreprise). */
export function groupPrepareFailures(
  failed: Array<{ orderId: string; reason: string; externalNumber?: string | null }>,
  emptyReasonLabel = '—',
): Array<{ reason: string; count: number; samples: string[] }> {
  const map = new Map<string, { reason: string; count: number; samples: string[] }>()
  for (const f of failed) {
    const reason = f.reason.trim() || emptyReasonLabel
    const label = f.externalNumber || f.orderId.slice(-8)
    const prev = map.get(reason)
    if (prev) {
      prev.count += 1
      if (prev.samples.length < 4) prev.samples.push(label)
    } else {
      map.set(reason, { reason, count: 1, samples: [label] })
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
}

export function isCompanyPrepareFailure(reason: string): boolean {
  return /infos Entreprise|Réglages\s*→\s*Entreprise|settings\/entreprise/i.test(reason)
}

export const RECONNECT_APPS_HREF = '/app/apps'

/** Credentials the server cannot decrypt: the shop / app connection must be reconnected. */
export function isReconnectPrepareFailure(reason: string | null | undefined): boolean {
  return matchStoredReason(reason)?.code === 'credentialsReconnect'
}

export function isWarehousePrepareFailure(reason: string): boolean {
  return /entrepôt|warehouse/i.test(reason) && !isCompanyPrepareFailure(reason)
}

export function isCarrierPrepareFailure(reason: string): boolean {
  return /transporteur|livreur|carrier/i.test(reason) && !isCompanyPrepareFailure(reason)
}

export const PREPARE_RESUME_KEY = 'erp_prepare_resume_v1'

export type PrepareResumeState = {
  ids: string[]
  warehouseChoice: string
  carrierId: string
  printLabels: boolean
  printPicking: boolean
  returnPath: string
}

export type PreparePrintPrefs = { printLabels: boolean; printPicking: boolean }

const PREPARE_PRINT_PREFS_KEY = 'erp_prepare_print_v1'
const DEFAULT_PRINT_PREFS: PreparePrintPrefs = { printLabels: true, printPicking: true }

type PrefsStorage = Pick<Storage, 'getItem' | 'setItem'>

function printPrefsKey(userId: string | null | undefined) {
  return `${PREPARE_PRINT_PREFS_KEY}:${userId || 'anon'}`
}

/** Last « imprimer étiquettes / bon de préparation » choice of this user (both on by default). */
export function readPreparePrintPrefs(
  userId: string | null | undefined,
  storage?: PrefsStorage | null,
): PreparePrintPrefs {
  try {
    let v: Partial<PreparePrintPrefs> | null = null
    if (storage) {
      const raw = storage.getItem(printPrefsKey(userId))
      v = raw ? (JSON.parse(raw) as Partial<PreparePrintPrefs>) : null
    } else {
      v =
        storageGet<PreparePrintPrefs>('preparePrint', {
          identity: { userId: userId ?? 'anon' },
        }) ?? null
    }
    if (!v) return DEFAULT_PRINT_PREFS
    return {
      printLabels: typeof v.printLabels === 'boolean' ? v.printLabels : DEFAULT_PRINT_PREFS.printLabels,
      printPicking: typeof v.printPicking === 'boolean' ? v.printPicking : DEFAULT_PRINT_PREFS.printPicking,
    }
  } catch {
    return DEFAULT_PRINT_PREFS
  }
}

export function writePreparePrintPrefs(
  userId: string | null | undefined,
  prefs: PreparePrintPrefs,
  storage?: PrefsStorage | null,
) {
  try {
    if (storage) {
      storage.setItem(printPrefsKey(userId), JSON.stringify(prefs))
      return
    }
    storageSet('preparePrint', prefs, { identity: { userId: userId ?? 'anon' } })
  } catch {
    /* quota / private mode */
  }
}
