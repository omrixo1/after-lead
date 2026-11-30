/**
 * Types de l’API Intigo v3 (https://api.intigo.net) — seuls les endpoints
 * `/api/v3` sont utilisés. Les réponses non schématisées par l’OpenAPI
 * (étiquette signée, finance) sont typées large et parsées défensivement.
 */

import { formatApiText, type ApiMessageCode } from '@afterlead/shared'

export type IntigoSource = {
  platform: string
  version: string
  shop_url: string
}

export type IntigoPickupAddress = {
  id: number
  index: number | null
  street_address: string | null
  city_name: string | null
  district_name: string | null
  has_gps: boolean
}

export type IntigoRegionItem = {
  id: number
  name: string
  name_ar: string | null
  city_id?: number
  district_id?: number
}

export type IntigoParcelByName = {
  recipient_name: string
  phone1: string
  phone2?: string
  destination_address: string
  city_name: string
  district_name?: string
  neighborhood_name?: string
  client_email?: string
  price?: number
  package_size?: number
  description?: string
  additional_info?: string
  can_open?: boolean
  is_exchange?: boolean
  pickup_index?: number
  cid?: string
  source?: IntigoSource
}

export type IntigoBatchItemResult = {
  index: number
  success: boolean
  nid: string | null
  error: string | null
  district_name?: string
  /** null = apparié ; 'address' | 'chef_lieu' | 'city' = déduit. */
  district_fallback: string | null
}

export type IntigoBatchResult = {
  total: number
  created: number
  failed: number
  results: IntigoBatchItemResult[]
}

export type IntigoParcelListItem = {
  nid: string
  cid: string | null
  amount?: number
  status?: number | null
  city?: string | null
}

export type IntigoStatusItem = {
  nid: string
  found: boolean
  status: number | null
  status_label: string | null
}

export type IntigoParcelDetail = {
  nid: string
  cid: string | null
  status: number
  status_label: string
  client_name: string
  client_phone: string
  price: string
  delivery_fee: string
  delivery_attempts: number
  is_delivered: boolean
  is_return: boolean
}

export type IntigoHistoryEntry = {
  type: string
  timestamp: string
  data?: Record<string, unknown>
}

export type IntigoPaymentRequest = {
  nid?: string
  invoice_nid?: string | null
  payment_type?: number
  status?: string
  amount?: number | string
  created_at?: string
  [key: string]: unknown
}

/** Erreur API Intigo : message FR + messageCode (FR/EN/AR via the app), jamais de secret. */
export class IntigoApiError extends Error {
  readonly status: number
  /** Corps brut (pour inspection du 402 relance : frais). */
  readonly body: unknown
  readonly messageCode?: ApiMessageCode
  readonly messageParams?: Record<string, string | number>

  constructor(
    status: number,
    message: string,
    body?: unknown,
    messageCode?: ApiMessageCode,
    messageParams?: Record<string, string | number>,
  ) {
    super(message)
    this.name = 'IntigoApiError'
    this.status = status
    this.body = body
    this.messageCode = messageCode
    this.messageParams = messageParams
  }
}

/** Coded Intigo HTTP error (FR default text + messageCode for i18n). */
export function intigoHttpError(
  status: number,
  body: unknown,
): { message: string; messageCode: ApiMessageCode; messageParams?: Record<string, string | number> } {
  const fromBody = extractDetail(body)
  if (status === 401 || status === 403) {
    return {
      message: formatApiText({ code: 'shipping.intigoKeyRejected' }, 'fr'),
      messageCode: 'shipping.intigoKeyRejected',
    }
  }
  if (status === 402) {
    return {
      message: fromBody ?? formatApiText({ code: 'shipping.intigoRelanceFeeRequired' }, 'fr'),
      messageCode: 'shipping.intigoRelanceFeeRequired',
    }
  }
  if (status === 404) {
    return {
      message: fromBody ?? formatApiText({ code: 'shipping.intigoParcelNotFound' }, 'fr'),
      messageCode: 'shipping.intigoParcelNotFound',
    }
  }
  if (status === 422) {
    return {
      message: fromBody ?? formatApiText({ code: 'shipping.intigoDataRejected' }, 'fr'),
      messageCode: 'shipping.intigoDataRejected',
    }
  }
  if (status === 429) {
    return {
      message: formatApiText({ code: 'shipping.intigoRateLimited' }, 'fr'),
      messageCode: 'shipping.intigoRateLimited',
    }
  }
  if (status >= 500) {
    return {
      message: formatApiText({ code: 'shipping.intigoUnavailable' }, 'fr'),
      messageCode: 'shipping.intigoUnavailable',
    }
  }
  return {
    message: fromBody ?? formatApiText({ code: 'shipping.intigoGenericError', params: { status } }, 'fr'),
    messageCode: 'shipping.intigoGenericError',
    messageParams: { status },
  }
}

/** @deprecated Prefer intigoHttpError — kept for call sites that only need the FR string. */
export function frenchIntigoError(status: number, body: unknown): string {
  return intigoHttpError(status, body).message
}

function extractDetail(body: unknown): string | null {
  if (!body || typeof body !== 'object') {
    return typeof body === 'string' && body.trim() ? body.trim().slice(0, 300) : null
  }
  const obj = body as Record<string, unknown>
  const detail = obj.detail ?? obj.message ?? obj.error
  if (typeof detail === 'string' && detail.trim()) return detail.trim().slice(0, 300)
  if (Array.isArray(detail)) {
    const parts = detail
      .map((d) => {
        if (d && typeof d === 'object') {
          const msg = (d as { msg?: unknown }).msg
          const loc = (d as { loc?: unknown }).loc
          const where = Array.isArray(loc) ? loc.filter((x) => x !== 'body').join('.') : ''
          return typeof msg === 'string' ? (where ? `${where} : ${msg}` : msg) : null
        }
        return null
      })
      .filter(Boolean)
    if (parts.length) return parts.join(' ; ').slice(0, 300)
  }
  return null
}

/** Normalise un numéro tunisien vers 8 chiffres (sans indicatif). */
export function normalizeTnPhone8(raw: string | null | undefined): string {
  const digits = (raw ?? '').replace(/\D/g, '')
  if (!digits) return ''
  let local = digits
  if (local.startsWith('00216')) local = local.slice(5)
  else if (local.startsWith('216') && local.length > 8) local = local.slice(3)
  if (local.length > 8) local = local.slice(-8)
  return local
}
