import type { DeliveryUiOption } from '@/lib/cod-confirm-draft'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import type { CodDeliveryType } from '@/lib/shopify-api'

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
 * Fulfillment center et livraison externe seuls n’utilisent pas l’entrepôt tenant.
 *
 * Si interne + externe sont reportés à Pack & Pick mais que le mode interne reste actif,
 * l’entrepôt et le précontrôle stock restent obligatoires à la confirmation (même si la modale
 * n’impose que Fulfillment).
 */
export function codConfirmRequiresInternalPrep(
  selectedDeliveryUi: DeliveryUiOption | null | undefined,
  _modalDeliveryUiOptions: DeliveryUiOption[],
  tenantDeliveryUiOptions: DeliveryUiOption[],
): boolean {
  const selected = selectedDeliveryUi ?? null
  if (
    tenantDefersInterneExterneChoiceToPackPick(tenantDeliveryUiOptions) &&
    tenantDeliveryUiOptions.includes('internal')
  ) {
    if (selected === 'fulfillment' || selected === 'externe') return false
    return true
  }
  if (selected === 'fulfillment' || selected === 'externe') return false
  if (selected === 'internal') return true
  return false
}

/** Entrepôt + stock à la confirmation quand livraison externe est active et choisie (hors report Pack & Pick). */
export function codConfirmRequiresExternalPrep(
  selectedDeliveryUi: DeliveryUiOption | null | undefined,
  _modalDeliveryUiOptions: DeliveryUiOption[],
  tenantDeliveryUiOptions: DeliveryUiOption[],
): boolean {
  if (!tenantDeliveryUiOptions.includes('externe')) return false
  if (tenantDefersInterneExterneChoiceToPackPick(tenantDeliveryUiOptions)) {
    return false
  }
  return (selectedDeliveryUi ?? null) === 'externe'
}

export function codConfirmRequiresWarehousePrepAtConfirm(
  selectedDeliveryUi: DeliveryUiOption | null | undefined,
  modalDeliveryUiOptions: DeliveryUiOption[],
  tenantDeliveryUiOptions: DeliveryUiOption[],
): boolean {
  return (
    codConfirmRequiresInternalPrep(
      selectedDeliveryUi,
      modalDeliveryUiOptions,
      tenantDeliveryUiOptions,
    ) ||
    codConfirmRequiresExternalPrep(
      selectedDeliveryUi,
      modalDeliveryUiOptions,
      tenantDeliveryUiOptions,
    )
  )
}

/** Affiche le bloc entrepôt sous la ligne du mode (interne ou externe). */
export function codConfirmShowsWarehousePrepOnRow(
  option: DeliveryUiOption,
  selectedDeliveryUi: DeliveryUiOption | null | undefined,
  tenantDeliveryUiOptions: DeliveryUiOption[],
): boolean {
  if (option === 'internal') {
    return codConfirmRequiresInternalPrep(selectedDeliveryUi, [], tenantDeliveryUiOptions)
  }
  if (option === 'externe') {
    return codConfirmRequiresExternalPrep(selectedDeliveryUi, [], tenantDeliveryUiOptions)
  }
  return false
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

const DELIVERY_METHOD_DISPLAY_ORDER: DeliveryUiOption[] = ['fulfillment', 'internal', 'externe']

/** Libellé lisible dans la modale COD (liste des modes actifs). */
export function deliveryOptionDisplayLabel(opt: DeliveryUiOption): string {
  if (opt === 'internal') return 'Livraison interne'
  if (opt === 'externe') return 'Livraison externe'
  return 'Fulfillment center'
}

/** Modes fulfillment réellement activés (Paramètres → Fulfillment), hors injection Pack & Pick. */
export function tenantFulfillmentActiveUiOptions(
  settings: FulfillmentAppSettings | null | undefined,
): DeliveryUiOption[] {
  return deliveryUiOptionsFromActiveModes(settings?.fulfillmentActiveModes)
}

/** `allowed === null` : pas de filtre (settings non chargés). `[]` : aucun mode autorisé. */
export function intersectDeliveryUiOptions(
  options: DeliveryUiOption[],
  allowed: DeliveryUiOption[] | null,
): DeliveryUiOption[] {
  if (allowed === null) return options
  const allowedSet = new Set(allowed)
  return options.filter((o) => allowedSet.has(o))
}

/**
 * Modes affichés / sélectionnables en confirmation COD : strictement Paramètres → Fulfillment
 * dès que la config boutique est chargée (même liste vide). Repli nav uniquement si settings absents.
 */
export function tenantFulfillmentModesForCodConfirm(
  settings: FulfillmentAppSettings | null | undefined,
  navFallback: DeliveryUiOption[],
): DeliveryUiOption[] {
  if (settings != null) return tenantFulfillmentActiveUiOptions(settings)
  return navFallback.filter(Boolean)
}

/** Modes actifs settings, avec repli nav tenant si la config boutique n’est pas encore créée. */
export function tenantFulfillmentActiveUiOptionsWithFallback(
  settings: FulfillmentAppSettings | null | undefined,
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption[] {
  return tenantFulfillmentModesForCodConfirm(settings, tenantNavOptions)
}

/**
 * Options livraison pour la confirmation COD : alignées sur Paramètres → Fulfillment
 * (boutique), pas sur `deliveryDropdownOptions` qui peut inclure « externe » via Pack & Pick actif.
 */
export function tenantCodDeliveryNavOptions(
  settings: FulfillmentAppSettings | null | undefined,
  navFallback: DeliveryUiOption[],
): DeliveryUiOption[] {
  return tenantFulfillmentModesForCodConfirm(settings, navFallback)
}

export type CodDeliveryMethodRowAtConfirm = {
  option: DeliveryUiOption
  title: string
  hint: string
  /** Choix possible à cette étape (radio). Sinon case cochée désactivée = actif mais ailleurs. */
  selectable: boolean
  selected: boolean
  /** Entrepôt + contrôle stock sous cette ligne (interne ou externe). */
  showWarehousePrep: boolean
}

/** Une ligne par mode actif tenant ; sélection = radio parmi les modes `selectableModes`. */
export function codDeliveryMethodRowsAtConfirm(args: {
  activeModes: DeliveryUiOption[]
  deferInterneExterneToPackPick: boolean
  codForcedOption: DeliveryUiOption | null
  selectableModes: DeliveryUiOption[]
  selectedOption: DeliveryUiOption | null
  tenantDeliveryUiOptions: DeliveryUiOption[]
}): CodDeliveryMethodRowAtConfirm[] {
  const {
    activeModes,
    deferInterneExterneToPackPick: defer,
    codForcedOption,
    selectableModes,
    selectedOption,
    tenantDeliveryUiOptions,
  } = args

  return DELIVERY_METHOD_DISPLAY_ORDER.filter((o) => activeModes.includes(o)).map((option) => {
    const selectable = codForcedOption != null
      ? option === codForcedOption
      : selectableModes.includes(option)
    const selected = codForcedOption != null
      ? option === codForcedOption
      : selectedOption === option

    let hint = 'Actif sur votre espace.'
    const showWarehousePrep = codConfirmShowsWarehousePrepOnRow(
      option,
      selectedOption,
      tenantDeliveryUiOptions,
    )

    if (option === 'internal') {
      if (showWarehousePrep) {
        hint = defer
          ? 'Entrepôt ici · choix interne/externe dans Pack & Pick.'
          : selectable
            ? 'Choisissez l’entrepôt de préparation.'
            : 'Préparation interne.'
      } else if (defer) {
        hint = 'Choix dans Pack & Pick.'
      } else if (selectable) {
        hint = 'Sélectionnez pour cette confirmation.'
      }
    } else if (option === 'externe') {
      if (showWarehousePrep) {
        hint = selectable
          ? 'Choisissez l’entrepôt de préparation.'
          : 'Préparation externe.'
      } else if (defer) {
        hint = 'Choix dans Pack & Pick.'
      } else if (selectable) {
        hint = 'Sélectionnez pour cette confirmation.'
      }
    } else if (option === 'fulfillment') {
      if (selectable) {
        hint = defer
          ? 'Enregistrement expédition à cette étape.'
          : 'Sélectionnez pour cette confirmation.'
      } else if (defer) {
        hint = 'Non requis à la confirmation COD.'
      }
    }

    return {
      option,
      title: deliveryOptionDisplayLabel(option),
      hint,
      selectable,
      selected,
      showWarehousePrep,
    }
  })
}

/** Options query stock-preview (ouverture modale / changement de mode). */
export function codPrepStockPreviewOpts(
  tenantNavOptions: DeliveryUiOption[],
  selectedDeliveryUi: DeliveryUiOption | null | undefined,
):
  | { deliveryUiOption: DeliveryUiOption; deliveryType: CodDeliveryType }
  | undefined {
  if (tenantDefersInterneExterneChoiceToPackPick(tenantNavOptions)) {
    return undefined
  }
  const selected = selectedDeliveryUi ?? null
  if (selected === 'internal') {
    return { deliveryUiOption: 'internal', deliveryType: 'internal' }
  }
  if (selected === 'externe') {
    return { deliveryUiOption: 'externe', deliveryType: 'shipper' }
  }
  if (tenantNavOptions.includes('internal')) {
    return { deliveryUiOption: 'internal', deliveryType: 'internal' }
  }
  if (tenantNavOptions.includes('externe')) {
    return { deliveryUiOption: 'externe', deliveryType: 'shipper' }
  }
  return undefined
}

/** @deprecated Préférer `codPrepStockPreviewOpts`. */
export function codInternalPrepStockPreviewOpts(
  tenantNavOptions: DeliveryUiOption[],
):
  | { deliveryUiOption: DeliveryUiOption; deliveryType: CodDeliveryType }
  | undefined {
  return codPrepStockPreviewOpts(tenantNavOptions, 'internal')
}

