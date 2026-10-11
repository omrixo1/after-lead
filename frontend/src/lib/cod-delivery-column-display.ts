import { codDeliveryTypeUiLabel } from '@/lib/cod-delivery-ui-labels'
import type { DeliveryUiOption } from '@/lib/cod-confirm-draft'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import type {
  CodConfirmationStatus,
  CodDeliveryType,
  CodOrderConfirmation,
  ShopifyOrder,
} from '@/lib/shopify-api'

const COD_FROZEN_STATUSES = new Set<CodConfirmationStatus>(['confirmed', 'shipped', 'returned'])

export function getOrderActiveFulfillmentModes(order: ShopifyOrder): string[] {
  const snap = order.fulfillmentActiveModesSnapshot?.filter((m) => String(m).trim()) ?? []
  if (snap.length > 0) return snap
  const live = order.fulfillmentActiveModes?.filter((m) => String(m).trim()) ?? []
  return live
}

function tenantNavOptionsToFulfillmentModes(
  tenantNavOptions: DeliveryUiOption[] | undefined,
): string[] {
  if (!tenantNavOptions?.length) return []
  const out: string[] = []
  if (tenantNavOptions.includes('internal')) out.push('LIVRAISON_INTERNE')
  if (tenantNavOptions.includes('externe')) out.push('LIVRAISON_EXTERNE')
  if (tenantNavOptions.includes('fulfillment')) out.push('FULFILLMENT_CENTER')
  return out
}

function uniqueFulfillmentModes(modes: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const m of modes) {
    const u = m.trim().toUpperCase()
    if (!u || seen.has(u)) continue
    seen.add(u)
    out.push(u)
  }
  return out
}

/** Mappe un type logistique ERP vers `CodDeliveryType` (affichage colonne). */
export function mapFulfillmentTypeToCodDeliveryType(
  type: string | null | undefined,
): CodDeliveryType | null {
  if (!type) return null
  const u = type.trim().toUpperCase()
  if (u === 'LIVRAISON_INTERNE') return 'internal'
  if (u === 'LIVRAISON_EXTERNE' || u === 'FULFILLMENT_CENTER') return 'shipper'
  return null
}

/** @deprecated Alias — préférer mapFulfillmentTypeToCodDeliveryType */
export function executionTypeToCodDeliveryType(
  execution: string | null | undefined,
): CodDeliveryType | null {
  return mapFulfillmentTypeToCodDeliveryType(execution)
}

function isCodConfirmationFrozen(conf: CodOrderConfirmation | undefined): boolean {
  if (!conf?.status) return false
  return COD_FROZEN_STATUSES.has(conf.status)
}

function tenantActiveFulfillmentModes(
  tenantNavOptions?: DeliveryUiOption[],
): string[] {
  return uniqueFulfillmentModes(tenantNavOptionsToFulfillmentModes(tenantNavOptions))
}

function resolveActiveModesForColumn(
  order: ShopifyOrder,
  tenantNavOptions?: DeliveryUiOption[],
): string[] {
  const tenantModes = tenantActiveFulfillmentModes(tenantNavOptions)
  const fromOrder = uniqueFulfillmentModes(getOrderActiveFulfillmentModes(order))

  /** Tenant multi-modes : ne pas se fier à un snapshot obsolète (ex. seul INTERNE). */
  if (tenantModes.length > 1) return tenantModes
  if (fromOrder.length > 0) return fromOrder
  return tenantModes
}

/** Valeur affichée dans la colonne Livraison (lecture seule, sans dropdown). */
export function getCodDeliveryColumnDisplay(
  order: ShopifyOrder,
  conf: CodOrderConfirmation | undefined,
  tenantNavOptions?: DeliveryUiOption[],
): CodDeliveryType | null {
  const tenantModes = tenantActiveFulfillmentModes(tenantNavOptions)
  const codFrozen = isCodConfirmationFrozen(conf)
  const hasExecution = Boolean(order.executionFulfillmentType)

  if (codFrozen && hasExecution) {
    return mapFulfillmentTypeToCodDeliveryType(order.executionFulfillmentType)
  }

  /** Confirmée mais exécution reportée (multi-modes → choix Pack & Pick). */
  if (codFrozen && tenantModes.length > 1) {
    return null
  }

  if (codFrozen && conf?.deliveryType) {
    return conf.deliveryType
  }

  if (tenantModes.length > 1) {
    return null
  }

  const unique = resolveActiveModesForColumn(order, tenantNavOptions)
  if (unique.length > 1) return null
  if (unique.length === 1) {
    return mapFulfillmentTypeToCodDeliveryType(unique[0]!)
  }

  if (conf?.deliveryType) return conf.deliveryType
  return mapFulfillmentTypeToCodDeliveryType(order.fulfillmentConfigType)
}

export function orderFulfillmentConfigTypeForLabels(
  order: ShopifyOrder,
  conf?: CodOrderConfirmation,
): string | null {
  return (
    order.executionFulfillmentType ??
    order.fulfillmentConfigType ??
    conf?.fulfillmentConfigType ??
    null
  )
}

export function isCodDeliveryFulfillmentCenter(
  order: ShopifyOrder,
  d: CodDeliveryType | null,
  tenantNavOptions?: DeliveryUiOption[],
): boolean {
  if (order.executionFulfillmentType === 'FULFILLMENT_CENTER') return true
  if (d !== 'shipper') return false
  const unique = resolveActiveModesForColumn(order, tenantNavOptions)
  return unique.length === 1 && unique[0] === 'FULFILLMENT_CENTER'
}

export function codDeliveryColumnUiLabel(
  d: CodDeliveryType | null,
  order: ShopifyOrder,
  conf: CodOrderConfirmation | undefined,
  fulfillmentSettings: FulfillmentAppSettings | null,
): string {
  if (d == null) return 'À définir'
  const configType = orderFulfillmentConfigTypeForLabels(order, conf)
  return codDeliveryTypeUiLabel(
    d,
    fulfillmentSettings,
    configType,
    order.executionFulfillmentType ?? null,
  )
}
