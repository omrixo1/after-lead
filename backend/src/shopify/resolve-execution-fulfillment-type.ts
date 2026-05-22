import { BadRequestException } from '@nestjs/common'
import type { FulfillmentType } from '@prisma/client'

/** Machine-readable codes on COD / fulfillment `400` responses (stable for clients). */
export const COD_FULFILLMENT_ERROR_CODES = {
  DELIVERY_UI_OPTION_REQUIRED: 'DELIVERY_UI_OPTION_REQUIRED',
  DELIVERY_TYPE_REQUIRED: 'DELIVERY_TYPE_REQUIRED',
} as const

export type CodFulfillmentErrorCode =
  (typeof COD_FULFILLMENT_ERROR_CODES)[keyof typeof COD_FULFILLMENT_ERROR_CODES]

function badCod(code: CodFulfillmentErrorCode, message: string): BadRequestException {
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
  | { kind: 'FULFILLMENT_CENTER_ONLY' } {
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
    return { kind: 'ok', codDeliveryType: 'internal', deliveryUiOption: 'internal' }
  }

  if (hasInt && hasFc && !hasExt) {
    return { kind: 'ok', codDeliveryType: 'internal', deliveryUiOption: 'internal' }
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
    if (ui === 'internal') {
      return { kind: 'ok', codDeliveryType: 'internal', deliveryUiOption: 'internal' }
    }
    if (ui === 'externe' || ui === 'fulfillment') {
      return { kind: 'ok', codDeliveryType: 'shipper', deliveryUiOption: ui }
    }
    return { kind: 'NEED_DELIVERY_UI_OPTION' }
  }

  if (args.modes.length === 0) {
    return { kind: 'FULFILLMENT_CENTER_ONLY' }
  }

  return { kind: 'NEED_DELIVERY_UI_OPTION' }
}
