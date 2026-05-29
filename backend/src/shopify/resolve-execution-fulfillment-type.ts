import { BadRequestException } from '@nestjs/common'
import type { FulfillmentType } from '@prisma/client'

/** Machine-readable codes on COD / fulfillment `400` responses (stable for clients). */
export const COD_FULFILLMENT_ERROR_CODES = {
  DELIVERY_UI_OPTION_REQUIRED: 'DELIVERY_UI_OPTION_REQUIRED',
  DELIVERY_TYPE_REQUIRED: 'DELIVERY_TYPE_REQUIRED',
} as const

export type CodFulfillmentErrorCode =
  (typeof COD_FULFILLMENT_ERROR_CODES)[keyof typeof COD_FULFILLMENT_ERROR_CODES]

export function badCod(code: CodFulfillmentErrorCode, message: string): BadRequestException {
  return new BadRequestException({ code, message })
}

export function isBadRequestWithCodCode(
  e: unknown,
  code: CodFulfillmentErrorCode,
): boolean {
  if (!(e instanceof BadRequestException)) return false
  const r = e.getResponse()
  if (typeof r !== 'object' || r === null) return false
  return (r as { code?: string }).code === code
}

const FULFILLMENT_TYPE_SET = new Set<FulfillmentType>([
  'FULFILLMENT_CENTER',
  'LIVRAISON_EXTERNE',
  'LIVRAISON_INTERNE',
])

export type CodDeliveryUiOption = 'internal' | 'externe' | 'fulfillment'

/** Active modes for the store (from FulfillmentConfig), deduped and ordered. */
export function normalizeFulfillmentModesFromConfig(args: {
  fulfillmentActiveModes: string[] | null | undefined
  configType: FulfillmentType | null | undefined
}): FulfillmentType[] {
  const out: FulfillmentType[] = []
  const seen = new Set<FulfillmentType>()
  const raw =
    args.fulfillmentActiveModes && args.fulfillmentActiveModes.length > 0
      ? args.fulfillmentActiveModes
      : args.configType
        ? [args.configType]
        : []
  for (const m of raw) {
    const u = String(m).trim().toUpperCase() as FulfillmentType
    if (FULFILLMENT_TYPE_SET.has(u) && !seen.has(u)) {
      seen.add(u)
      out.push(u)
    }
  }
  return out
}

/**
 * Resolves how this order will be executed (Pack & Pick + inventory policy),
 * from tenant active modes + COD delivery choice. Used at confirmation time.
 */
export function resolveExecutionFulfillmentType(args: {
  fulfillmentActiveModes: string[] | null | undefined
  configType: FulfillmentType | null | undefined
  codDeliveryType: 'internal' | 'shipper' | null
  /** Required when shipper + both LIVRAISON_EXTERNE and FULFILLMENT_CENTER are active. */
  deliveryUiOption?: CodDeliveryUiOption | null
}): FulfillmentType {
  const modes = normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes: args.fulfillmentActiveModes,
    configType: args.configType,
  })
  const has = (t: FulfillmentType) => modes.includes(t)
  const { codDeliveryType, deliveryUiOption } = args

  if (codDeliveryType === 'internal') {
    if (!has('LIVRAISON_INTERNE')) {
      throw new BadRequestException(
        'Internal delivery is not enabled for this store. Enable LIVRAISON_INTERNE in fulfillment settings.',
      )
    }
    return 'LIVRAISON_INTERNE'
  }

  if (codDeliveryType === 'shipper') {
    const ext = has('LIVRAISON_EXTERNE')
    const fc = has('FULFILLMENT_CENTER')
    if (deliveryUiOption === 'externe') {
      if (!ext) {
        throw new BadRequestException(
          'Carrier (external) delivery is not enabled for this store.',
        )
      }
      return 'LIVRAISON_EXTERNE'
    }
    if (deliveryUiOption === 'fulfillment') {
      if (!fc) {
        throw new BadRequestException(
          'Fulfillment center mode is not enabled for this store.',
        )
      }
      return 'FULFILLMENT_CENTER'
    }
    if (ext && !fc) return 'LIVRAISON_EXTERNE'
    if (fc && !ext) return 'FULFILLMENT_CENTER'
    if (ext && fc) {
      throw badCod(
        COD_FULFILLMENT_ERROR_CODES.DELIVERY_UI_OPTION_REQUIRED,
        'deliveryUiOption is required (externe or fulfillment) when both carrier and fulfillment center modes are active.',
      )
    }
    throw new BadRequestException(
      'No shipper-capable fulfillment mode is active for this store (enable LIVRAISON_EXTERNE or FULFILLMENT_CENTER).',
    )
  }

  throw badCod(
    COD_FULFILLMENT_ERROR_CODES.DELIVERY_TYPE_REQUIRED,
    'deliveryType is required when confirming (internal or shipper).',
  )
}

export type CodDeliveryTypeLite = 'internal' | 'shipper'

/**
 * When COD row has no deliveryType yet, infer preview inputs from active modes (max 2 modes product rule).
 * Returns NEED_UI when FC + externe and no deliveryUiOption query hint.
 */
export function inferPreviewCodDeliveryWhenUnset(args: {
  modes: FulfillmentType[]
  deliveryUiOption?: CodDeliveryUiOption | null
}):
  | { kind: 'ok'; codDeliveryType: CodDeliveryTypeLite; deliveryUiOption: CodDeliveryUiOption | null }
  | { kind: 'NEED_DELIVERY_UI_OPTION' }
  | { kind: 'FULFILLMENT_CENTER_ONLY' }
  | { kind: 'DEFERRED_TO_PACK_PICK' } {
  const hasInt = args.modes.includes('LIVRAISON_INTERNE')
  const hasExt = args.modes.includes('LIVRAISON_EXTERNE')
  const hasFc = args.modes.includes('FULFILLMENT_CENTER')

  if (hasFc && hasExt && !args.deliveryUiOption) {
    return { kind: 'NEED_DELIVERY_UI_OPTION' }
  }

  if (hasFc && !hasExt && !hasInt) {
    return { kind: 'FULFILLMENT_CENTER_ONLY' }
  }

  if (hasExt && !hasFc && !hasInt) {
    return { kind: 'ok', codDeliveryType: 'shipper', deliveryUiOption: 'externe' }
  }

  if (hasInt && !hasExt && !hasFc) {
    return { kind: 'ok', codDeliveryType: 'internal', deliveryUiOption: 'internal' }
  }

  if (hasInt && hasExt && !hasFc) {
    return { kind: 'DEFERRED_TO_PACK_PICK' }
  }

  if (hasInt && hasFc && !hasExt) {
    const ui = args.deliveryUiOption
    if (ui === 'internal') {
      return { kind: 'ok', codDeliveryType: 'internal', deliveryUiOption: 'internal' }
    }
    if (ui === 'fulfillment') {
      return { kind: 'ok', codDeliveryType: 'shipper', deliveryUiOption: 'fulfillment' }
    }
    return { kind: 'NEED_DELIVERY_UI_OPTION' }
  }

  if (hasExt && hasFc && !hasInt) {
    const ui = args.deliveryUiOption
    if (ui === 'externe' || ui === 'fulfillment') {
      return { kind: 'ok', codDeliveryType: 'shipper', deliveryUiOption: ui }
    }
    return { kind: 'NEED_DELIVERY_UI_OPTION' }
  }

  if (hasInt && hasExt && hasFc) {
    const ui = args.deliveryUiOption
    if (ui === 'fulfillment') {
      return { kind: 'ok', codDeliveryType: 'shipper', deliveryUiOption: 'fulfillment' }
    }
    return { kind: 'NEED_DELIVERY_UI_OPTION' }
  }

  if (args.modes.length === 0) {
    return { kind: 'FULFILLMENT_CENTER_ONLY' }
  }

  return { kind: 'NEED_DELIVERY_UI_OPTION' }
}

/** Interne + externe sans FC : pas de type COD à la confirmation, choix dans Pack & Pick. */
export function shouldDeferInterneExterneChoiceToPackPick(modes: FulfillmentType[]): boolean {
  const has = (t: FulfillmentType) => modes.includes(t)
  return has('LIVRAISON_INTERNE') && has('LIVRAISON_EXTERNE')
}

/** Modes actifs pour la confirmation COD : priorité aux modes stockés sur la config commande, sinon boutique. */
export function fulfillmentModesForCodConfirm(args: {
  orderFulfillmentActiveModes: string[] | null | undefined
  orderConfigType: FulfillmentType | null | undefined
  storeFulfillmentActiveModes: string[] | null | undefined
}): FulfillmentType[] {
  const fromOrder = normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes: args.orderFulfillmentActiveModes,
    configType: args.orderConfigType,
  })
  const fromStore = normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes: args.storeFulfillmentActiveModes,
    configType: null,
  })
  if ((args.orderFulfillmentActiveModes?.length ?? 0) > 0) return fromOrder
  if (fromStore.length > 0) return fromStore
  return fromOrder
}

/** Modes logistiques effectifs pour une commande (snapshot figé > config live > boutique). */
export function fulfillmentModesForUniversalOrder(args: {
  fulfillmentActiveModesSnapshot?: string[] | null | undefined
  orderFulfillmentActiveModes?: string[] | null | undefined
  orderConfigType?: FulfillmentType | null | undefined
  storeFulfillmentActiveModes?: string[] | null | undefined
}): FulfillmentType[] {
  const snap = args.fulfillmentActiveModesSnapshot?.filter((m) => String(m).trim()) ?? []
  if (snap.length > 0) {
    return normalizeFulfillmentModesFromConfig({
      fulfillmentActiveModes: snap,
      configType: null,
    })
  }
  return fulfillmentModesForCodConfirm({
    orderFulfillmentActiveModes: args.orderFulfillmentActiveModes,
    orderConfigType: args.orderConfigType ?? null,
    storeFulfillmentActiveModes: args.storeFulfillmentActiveModes,
  })
}

export function buildFulfillmentModesSnapshot(
  fulfillmentActiveModes: string[] | null | undefined,
  configType: FulfillmentType | null | undefined,
): string[] {
  return normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes,
    configType,
  })
}

/** Type logistique effectif : execution figé → snapshot ingest → config live (dernier recours). */
export function effectiveFulfillmentTypeFromOrder(row: {
  executionFulfillmentType?: FulfillmentType | null
  fulfillmentActiveModesSnapshot?: string[] | null
  fulfillmentConfig?: { type: FulfillmentType | string | null } | null
}): FulfillmentType | null {
  if (row.executionFulfillmentType) return row.executionFulfillmentType
  const snap = row.fulfillmentActiveModesSnapshot?.filter((m) => String(m).trim()) ?? []
  if (snap.length > 0) {
    const modes = normalizeFulfillmentModesFromConfig({
      fulfillmentActiveModes: snap,
      configType: null,
    })
    return modes[0] ?? null
  }
  const legacy = row.fulfillmentConfig?.type
  if (legacy && FULFILLMENT_TYPE_SET.has(legacy as FulfillmentType)) {
    return legacy as FulfillmentType
  }
  return null
}

/** Type exposé à l’API (libellés COD) : priorité à execution figé après confirmation. */
export function fulfillmentConfigTypeForApi(row: {
  executionFulfillmentType?: FulfillmentType | null
  fulfillmentConfig?: { type: FulfillmentType | string | null } | null
}): FulfillmentType | null {
  if (row.executionFulfillmentType) return row.executionFulfillmentType
  const legacy = row.fulfillmentConfig?.type
  if (legacy && FULFILLMENT_TYPE_SET.has(legacy as FulfillmentType)) {
    return legacy as FulfillmentType
  }
  return null
}

export function defaultPackPickExecutionWhenDeferred(modes: FulfillmentType[]): FulfillmentType {
  if (modes.includes('LIVRAISON_INTERNE')) return 'LIVRAISON_INTERNE'
  if (modes.includes('LIVRAISON_EXTERNE')) return 'LIVRAISON_EXTERNE'
  return 'LIVRAISON_INTERNE'
}

/** Plusieurs modes actifs : le type d’exécution est choisi dans Pack & Pick, pas à la confirmation COD. */
export function shouldDeferExecutionFulfillmentUntilPackPick(
  modes: FulfillmentType[] | string[] | null | undefined,
): boolean {
  const normalized = normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes: modes ?? [],
    configType: null,
  })
  return normalized.length > 1
}

/** Interne + externe sans FC : le choix interne/externe se fait dans Pack & Pick. */
export function shouldDeferInterneExterneExecutionToPackPick(
  modes: FulfillmentType[] | string[] | null | undefined,
): boolean {
  const normalized = normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes: modes ?? [],
    configType: null,
  })
  const hasInt = normalized.includes('LIVRAISON_INTERNE')
  const hasExt = normalized.includes('LIVRAISON_EXTERNE')
  const hasFc = normalized.includes('FULFILLMENT_CENTER')
  return hasInt && hasExt && !hasFc
}

/** Type d’exécution à persister sur `UniversalOrder` au moment de la confirmation COD. */
export function executionFulfillmentTypeAtCodConfirm(args: {
  activeModes: FulfillmentType[] | string[]
  resolvedFromDelivery: FulfillmentType | null
}): FulfillmentType | null {
  const normalized = normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes: args.activeModes,
    configType: null,
  })
  const resolved = args.resolvedFromDelivery

  if (shouldDeferInterneExterneExecutionToPackPick(normalized)) {
    return null
  }

  if (resolved === 'LIVRAISON_INTERNE' || resolved === 'LIVRAISON_EXTERNE') {
    return resolved
  }
  if (resolved === 'FULFILLMENT_CENTER') return resolved
  if (normalized.length === 1) return normalized[0]!
  return resolved
}

/** Type logistique Pack & Pick pour une commande confirmée (non FC). */
export function resolvePackPickFulfillmentTypeForOrder(row: {
  executionFulfillmentType?: FulfillmentType | null
  fulfillmentActiveModesSnapshot?: string[] | null
  fulfillmentConfig?: { type: FulfillmentType | string | null } | null
}): FulfillmentType | null {
  const execution = row.executionFulfillmentType
  if (execution === 'LIVRAISON_INTERNE' || execution === 'LIVRAISON_EXTERNE') {
    return execution
  }
  if (execution === 'FULFILLMENT_CENTER') return null

  const fromOrder = effectiveFulfillmentTypeFromOrder(row)
  if (fromOrder === 'LIVRAISON_INTERNE' || fromOrder === 'LIVRAISON_EXTERNE') {
    return fromOrder
  }

  const modes = normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes: row.fulfillmentActiveModesSnapshot,
    configType: (row.fulfillmentConfig?.type ?? null) as FulfillmentType | null,
  })
  const deliveryModes = modes.filter((m) => m !== 'FULFILLMENT_CENTER')
  if (deliveryModes.length === 0) return null
  return defaultPackPickExecutionWhenDeferred(deliveryModes)
}
