/**
 * Source de vérité livraison ERP (`resolveOrderDeliveryStatus`).
 * Miroir frontend : `frontend/src/lib/order-delivery-status.ts` (doit rester aligné).
 * Consommé par : All Orders (`listOrders` → colonne Livraison), COD, DeliveryPage.
 *
 * Priorité : type logistique (`fulfillmentConfigType` / `executionFulfillmentType`) → pipeline
 * interne / externe / FC → fallback canal en dernier recours uniquement.
 *
 * Matrice label / source — config `LIVRAISON_INTERNE`
 * (hors `erpOrderStatus = RETURNED` → toujours « Retour » / source `erp`).
 *
 * | codStatus              | packStatus | channelFulfillmentStatus | Label              | Source    | Code              |
 * |------------------------|------------|--------------------------|--------------------|-----------|-------------------|
 * | null                   | null       | fulfilled                | fulfilled          | channel   | fulfilled         |
 * | null                   | null       | unfulfilled / autre      | (valeur canal)     | channel   | (canal)           |
 * | null                   | null       | null                     | —                  | channel   | unknown           |
 * | pending / called / …   | null       | *                        | En confirmation    | cod       | not_in_pipeline   |
 * | confirmed / shipped / …| null       | *                        | À préparer         | cod       | pending           |
 * | confirmed + internal   | PENDING_PACK / PACKED | *             | À préparer         | pack_pick | pending           |
 * | confirmed              | ASSIGNED (+ créneau) | *              | Livraison planifiée| pack_pick/cod | scheduled     |
 * | confirmed              | OUT_FOR_DELIVERY | *                  | En route           | pack_pick | out_for_delivery  |
 * | confirmed              | DELIVERED  | *                        | Livré              | pack_pick | delivered         |
 * | confirmed              | CANCELLED  | *                        | Annulé             | pack_pick | cancelled         |
 * | * + internal returned  | *          | *                        | Retour             | pack_pick/cod | returned      |
 *
 * `codShowsInternalDeliveryPipeline` : confirmed | shipped | returned.
 * Hors pipeline interne (`!inPipeline`) : COD non-null → « En confirmation » ; sinon `null` → fallback canal.
 *
 * Autres types : `LIVRAISON_EXTERNE` → `resolveExterne` ; `FULFILLMENT_CENTER` → `resolveFulfillmentCenter`.
 */
export type FulfillmentConfigType =
  | 'FULFILLMENT_CENTER'
  | 'LIVRAISON_INTERNE'
  | 'LIVRAISON_EXTERNE'

export type CodInternalDeliveryStatus =
  | 'pending'
  | 'scheduled'
  | 'out_for_delivery'
  | 'delivered'
  | 'returned'
  | 'cancelled'
  | 'failed'

export type PackStatus =
  | 'PENDING_PACK'
  | 'PACKED'
  | 'ASSIGNED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'READY_FOR_PICKUP'
  | 'HANDED_TO_CARRIER'
  | 'CANCELLED'

export type OrderDeliveryStatusSource = 'pack_pick' | 'cod' | 'erp' | 'channel' | 'fc'

export type ResolvedOrderDeliveryStatus = {
  code: string
  label: string
  source: OrderDeliveryStatusSource
  channelFulfillmentStatus: string | null
}

export type OrderDeliveryStatusInput = {
  fulfillmentConfigType?: FulfillmentConfigType | null
  executionFulfillmentType?: FulfillmentConfigType | null
  erpOrderStatus?: string | null
  channelFulfillmentStatus?: string | null
  codStatus?: string | null
  deliveryType?: 'internal' | 'shipper' | null
  internalDeliveryStatus?: CodInternalDeliveryStatus | string | null
  codScheduledDeliveryAt?: Date | string | null
  packStatus?: PackStatus | string | null
  packScheduledDeliveryAt?: Date | string | null
  handedToCarrierAt?: Date | string | null
  fulfillmentCenterDispatchedAt?: Date | string | null
  fulfillmentCenterDispatchError?: string | null
}

const INTERNAL_PIPELINE_COD_STATUSES = new Set(['confirmed', 'shipped', 'returned'])

const VALID_INTERNAL_CODES = new Set<CodInternalDeliveryStatus>([
  'pending',
  'scheduled',
  'out_for_delivery',
  'delivered',
  'returned',
  'cancelled',
  'failed',
])

function effectiveConfigType(
  input: OrderDeliveryStatusInput,
): FulfillmentConfigType | null {
  return input.fulfillmentConfigType ?? input.executionFulfillmentType ?? null
}

function hasInstant(value: Date | string | null | undefined): boolean {
  if (value == null) return false
  if (value instanceof Date) return !Number.isNaN(value.getTime())
  return String(value).trim().length > 0
}

function normalizeInternalStatus(
  raw: string | null | undefined,
): CodInternalDeliveryStatus | null {
  if (!raw) return null
  const s = raw.trim().toLowerCase() as CodInternalDeliveryStatus
  return VALID_INTERNAL_CODES.has(s) ? s : null
}

function codShowsInternalDeliveryPipeline(codStatus?: string | null): boolean {
  const s = codStatus?.trim().toLowerCase()
  return s != null && INTERNAL_PIPELINE_COD_STATUSES.has(s)
}

/** Aligné sur DeliveryPage `packDeliveryStatus` (priorité colis vs COD obsolète). */
export function resolveInternePipelineCode(
  input: OrderDeliveryStatusInput,
): CodInternalDeliveryStatus {
  const fromCod = normalizeInternalStatus(input.internalDeliveryStatus)
  if (fromCod === 'returned' || fromCod === 'cancelled') return fromCod
  if (hasInstant(input.packScheduledDeliveryAt) || hasInstant(input.codScheduledDeliveryAt)) {
    return 'scheduled'
  }
  const pack = input.packStatus?.trim().toUpperCase()
  if (pack === 'DELIVERED') return 'delivered'
  if (pack === 'CANCELLED') return 'cancelled'
  if (pack === 'OUT_FOR_DELIVERY') return 'out_for_delivery'
  if (pack === 'ASSIGNED') {
    if (fromCod === 'scheduled' || fromCod === 'out_for_delivery') return fromCod
    return 'scheduled'
  }
  if (pack === 'PENDING_PACK' || pack === 'PACKED') return 'pending'
  if (fromCod) return fromCod
  return 'pending'
}

function internalPipelineLabel(code: CodInternalDeliveryStatus): string {
  if (code === 'pending') return 'À préparer'
  if (code === 'scheduled') return 'Livraison planifiée'
  if (code === 'out_for_delivery') return 'En route'
  if (code === 'delivered') return 'Livré'
  if (code === 'failed') return 'Échec'
  if (code === 'returned') return 'Retour'
  if (code === 'cancelled') return 'Annulé'
  return code
}

function resolveInterne(
  input: OrderDeliveryStatusInput,
): ResolvedOrderDeliveryStatus | null {
  const erp = input.erpOrderStatus?.trim().toUpperCase()
  if (erp === 'RETURNED') {
    return {
      code: 'returned',
      label: 'Retour',
      source: 'erp',
      channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
    }
  }

  const inPipeline =
    codShowsInternalDeliveryPipeline(input.codStatus) ||
    input.deliveryType === 'internal' ||
    input.packStatus != null

  if (!inPipeline) {
    const codStatus = input.codStatus?.trim()
    if (codStatus) {
      return {
        code: 'not_in_pipeline',
        label: 'En confirmation',
        source: 'cod',
        channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
      }
    }
    if (input.packStatus == null) {
      return null
    }
    return {
      code: 'not_in_pipeline',
      label: '—',
      source: 'cod',
      channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
    }
  }

  const code = resolveInternePipelineCode(input)
  const source: OrderDeliveryStatusSource = input.packStatus
    ? 'pack_pick'
    : input.internalDeliveryStatus || input.codStatus
      ? 'cod'
      : 'erp'

  return {
    code,
    label: internalPipelineLabel(code),
    source,
    channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
  }
}

function resolveExterne(
  input: OrderDeliveryStatusInput,
): ResolvedOrderDeliveryStatus | null {
  const erp = input.erpOrderStatus?.trim().toUpperCase()
  if (erp === 'RETURNED') {
    return {
      code: 'returned',
      label: 'Retour',
      source: 'erp',
      channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
    }
  }

  const pack = input.packStatus?.trim().toUpperCase()
  if (
    pack === 'HANDED_TO_CARRIER' ||
    hasInstant(input.handedToCarrierAt) ||
    erp === 'SHIPPED'
  ) {
    return {
      code: 'handed_to_carrier',
      label: 'Chez transporteur',
      source: pack === 'HANDED_TO_CARRIER' || hasInstant(input.handedToCarrierAt)
        ? 'pack_pick'
        : 'erp',
      channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
    }
  }

  const awaitingHandover =
    pack === 'PENDING_PACK' ||
    pack === 'PACKED' ||
    (codShowsInternalDeliveryPipeline(input.codStatus) &&
      (input.deliveryType === 'shipper' || input.deliveryType == null))

  if (awaitingHandover) {
    return {
      code: 'pending_handover',
      label: 'À préparer',
      source: pack ? 'pack_pick' : 'cod',
      channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
    }
  }

  return null
}

function resolveFulfillmentCenter(
  input: OrderDeliveryStatusInput,
): ResolvedOrderDeliveryStatus | null {
  if (input.fulfillmentCenterDispatchError?.trim()) {
    return {
      code: 'fc_dispatch_error',
      label: 'Erreur expédition FC',
      source: 'fc',
      channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
    }
  }

  if (
    hasInstant(input.fulfillmentCenterDispatchedAt) ||
    input.codStatus?.trim().toLowerCase() === 'shipped'
  ) {
    return {
      code: 'shipped',
      label: 'Expédié',
      source: 'fc',
      channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
    }
  }

  if (codShowsInternalDeliveryPipeline(input.codStatus)) {
    return {
      code: 'pending_fc_dispatch',
      label: 'Fulfillment',
      source: 'cod',
      channelFulfillmentStatus: input.channelFulfillmentStatus ?? null,
    }
  }

  return null
}

function resolveChannelFallback(
  input: OrderDeliveryStatusInput,
): ResolvedOrderDeliveryStatus {
  const channel = input.channelFulfillmentStatus?.trim() || null
  if (!channel) {
    return {
      code: 'unknown',
      label: '—',
      source: 'channel',
      channelFulfillmentStatus: null,
    }
  }
  return {
    code: channel.toLowerCase(),
    label: channel,
    source: 'channel',
    channelFulfillmentStatus: channel,
  }
}

/**
 * Source de vérité livraison ERP — canal en dernier recours uniquement.
 * Branche d’abord sur le type logistique (`fulfillmentConfigType`).
 */
export function resolveOrderDeliveryStatus(
  input: OrderDeliveryStatusInput,
): ResolvedOrderDeliveryStatus {
  const configType = effectiveConfigType(input)

  let resolved: ResolvedOrderDeliveryStatus | null = null
  if (configType === 'LIVRAISON_INTERNE') {
    resolved = resolveInterne(input)
  } else if (configType === 'LIVRAISON_EXTERNE') {
    resolved = resolveExterne(input)
  } else if (configType === 'FULFILLMENT_CENTER') {
    resolved = resolveFulfillmentCenter(input)
  }

  return resolved ?? resolveChannelFallback(input)
}
