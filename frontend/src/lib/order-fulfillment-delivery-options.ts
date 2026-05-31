import type { DeliveryUiOption } from '@/lib/cod-confirm-draft'

/** Prisma `FulfillmentConfig.type` — options livraison COD alignées sur la config liée à la commande. */
export type OrderFulfillmentConfigType =
  | 'FULFILLMENT_CENTER'
  | 'LIVRAISON_INTERNE'
  | 'LIVRAISON_EXTERNE'

export type OrderFulfillmentDeliveryContext = {
  fulfillmentActiveModesSnapshot?: string[] | null
  fulfillmentConfigType?: string | null | undefined
}

export function orderFulfillmentDeliveryContext(order: {
  fulfillmentActiveModesSnapshot?: string[] | null
  fulfillmentConfigType?: string | null
}): OrderFulfillmentDeliveryContext {
  return {
    fulfillmentActiveModesSnapshot: order.fulfillmentActiveModesSnapshot,
    fulfillmentConfigType: order.fulfillmentConfigType,
  }
}

export function deliveryUiOptionsFromActiveModes(
  modes: string[] | null | undefined,
): DeliveryUiOption[] {
  const set = new Set((modes ?? []).map((m) => m.trim().toUpperCase()))
  const out: DeliveryUiOption[] = []
  if (set.has('LIVRAISON_INTERNE')) out.push('internal')
  if (set.has('LIVRAISON_EXTERNE')) out.push('externe')
  if (set.has('FULFILLMENT_CENTER')) out.push('fulfillment')
  return out
}

/** Options nav tenant pour une commande : snapshot figé si présent, sinon config boutique courante. */
export function orderDeliveryNavOptions(
  ctx: OrderFulfillmentDeliveryContext,
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption[] {
  const tenantMulti = tenantMultiModeCodOptions(tenantNavOptions)
  if (tenantMulti) return tenantMulti

  const snap = ctx.fulfillmentActiveModesSnapshot?.filter(Boolean) ?? []
  if (snap.length > 0) {
    const fromSnap = deliveryUiOptionsFromActiveModes(snap)
    if (tenantNavOptions.length > 0) {
      return fromSnap.filter((o) => tenantNavOptions.includes(o))
    }
    return fromSnap
  }
  return tenantNavOptions
}

/** Tenant avec plusieurs modes COD (hors report interne/externe → Pack & Pick). */
function tenantMultiModeCodOptions(
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption[] | null {
  if (tenantDefersInterneExterneChoiceToPackPick(tenantNavOptions)) {
    return null
  }
  const opts = tenantNavOptions.filter(Boolean)
  return opts.length > 1 ? opts : null
}

export function deliveryUiOptionsForOrderFulfillmentConfig(
  fulfillmentConfigType: string | null | undefined,
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption[] {
  if (fulfillmentConfigType === 'FULFILLMENT_CENTER') return ['fulfillment']
  if (fulfillmentConfigType === 'LIVRAISON_INTERNE') return ['internal']
  if (fulfillmentConfigType === 'LIVRAISON_EXTERNE') return ['externe']
  return tenantNavOptions
}

/** Interne + externe actifs : le choix se fait dans Pack & Pick, pas à la confirmation COD. */
export function tenantDefersInterneExterneChoiceToPackPick(
  tenantNavOptions: DeliveryUiOption[],
): boolean {
  return tenantNavOptions.includes('internal') && tenantNavOptions.includes('externe')
}

/**
 * Entrepôt / stock interne à la confirmation COD.
 * Fulfillment center et livraison externe n’utilisent pas l’entrepôt tenant.
 */
export function codConfirmRequiresInternalPrep(
  selectedDeliveryUi: DeliveryUiOption | null | undefined,
  modalDeliveryUiOptions: DeliveryUiOption[],
  tenantDeliveryUiOptions: DeliveryUiOption[],
): boolean {
  const selected = selectedDeliveryUi ?? null
  if (selected === 'fulfillment' || selected === 'externe') return false
  if (selected === 'internal') return true
  return (
    tenantDefersInterneExterneChoiceToPackPick(tenantDeliveryUiOptions) &&
    modalDeliveryUiOptions.length === 0 &&
    tenantDeliveryUiOptions.includes('internal')
  )
}

/** @deprecated Alias — préférer tenantDefersInterneExterneChoiceToPackPick */
export function tenantHasMultipleCodDeliveryChoices(tenantNavOptions: DeliveryUiOption[]): boolean {
  return tenantDefersInterneExterneChoiceToPackPick(tenantNavOptions)
}

/** Options affichées dans la modale de confirmation COD (sans interne/externe si report Pack & Pick). */
export function codConfirmDeliveryUiOptions(tenantNavOptions: DeliveryUiOption[]): DeliveryUiOption[] {
  if (!tenantDefersInterneExterneChoiceToPackPick(tenantNavOptions)) {
    return tenantNavOptions
  }
  if (tenantNavOptions.includes('fulfillment')) {
    return tenantNavOptions.filter((o) => o === 'fulfillment')
  }
  return []
}

function normalizeOrderCtx(
  orderCtx: OrderFulfillmentDeliveryContext | string | null | undefined,
): OrderFulfillmentDeliveryContext {
  if (typeof orderCtx === 'string' || orderCtx == null) {
    return { fulfillmentConfigType: orderCtx ?? undefined }
  }
  return orderCtx
}

/** Options modale COD quand interne+externe sont reportés à Pack & Pick (tenant, pas snapshot seul). */
function codConfirmOptionsWhenDeferredToPackPick(
  ctx: OrderFulfillmentDeliveryContext,
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption[] {
  const deferred = codConfirmDeliveryUiOptions(tenantNavOptions)
  const snap = ctx.fulfillmentActiveModesSnapshot?.filter(Boolean) ?? []
  if (snap.length === 0) return deferred
  const orderNav = orderDeliveryNavOptions(ctx, tenantNavOptions)
  return deferred.filter((o) => orderNav.includes(o))
}

export function codConfirmDeliveryUiOptionsForOrder(
  orderCtx: OrderFulfillmentDeliveryContext | string | null | undefined,
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption[] {
  const ctx = normalizeOrderCtx(orderCtx)
  if (tenantDefersInterneExterneChoiceToPackPick(tenantNavOptions)) {
    return codConfirmOptionsWhenDeferredToPackPick(ctx, tenantNavOptions)
  }
  const tenantMulti = tenantMultiModeCodOptions(tenantNavOptions)
  if (tenantMulti) return tenantMulti

  const orderNav = orderDeliveryNavOptions(ctx, tenantNavOptions)
  if ((ctx.fulfillmentActiveModesSnapshot?.length ?? 0) > 0) {
    return orderNav.length > 0 ? orderNav : tenantNavOptions
  }
  const fromConfig = deliveryUiOptionsForOrderFulfillmentConfig(
    ctx.fulfillmentConfigType,
    tenantNavOptions,
  )
  if (fromConfig.length > 0 && tenantNavOptions.length <= 1) {
    return fromConfig
  }
  return tenantNavOptions.length > 0 ? tenantNavOptions : fromConfig
}

export function codConfirmForcedUiOptionForOrder(
  orderCtx: OrderFulfillmentDeliveryContext | string | null | undefined,
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption | null {
  const opts = codConfirmDeliveryUiOptionsForOrder(orderCtx, tenantNavOptions)
  return opts.length === 1 ? opts[0]! : null
}

/** Mode imposé dans le tableau COD (hors report interne/externe vers Pack & Pick). */
export function codDeliveryForcedUiOptionForOrder(
  orderCtx: OrderFulfillmentDeliveryContext | string | null | undefined,
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption | null {
  return codConfirmForcedUiOptionForOrder(orderCtx, tenantNavOptions)
}
