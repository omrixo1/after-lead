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
  /** Intigo `pickup_index` used at parcel create. */
  index: number | null
  street_address: string | null
  city_name: string | null
  district_name: string | null
  has_gps: boolean
}

function finiteInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.trunc(raw)
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number(raw)
    if (Number.isFinite(n)) return Math.trunc(n)
  }
  return null
}

/** Accept Intigo list/create payloads (`index` or `pickup_index`). Index 0 is valid. */
export function normalizePickupAddress(raw: unknown): IntigoPickupAddress | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const index = finiteInt(o.index ?? o.pickup_index)
  const id = finiteInt(o.id) ?? index
  if (id == null) return null
  return {
    id,
    index,
    street_address: typeof o.street_address === 'string' ? o.street_address : null,
    city_name: typeof o.city_name === 'string' ? o.city_name : null,
    district_name: typeof o.district_name === 'string' ? o.district_name : null,
    has_gps: o.has_gps === true,
  }
}

/** GET `/v3/pickup-addresses/` returns `{ pickup_addresses: [...] }` (Partner V3). */
export function pickupAddressRows(body: unknown): unknown[] {
  if (Array.isArray(body)) return body
  if (!body || typeof body !== 'object') return []
  const o = body as Record<string, unknown>
  for (const key of ['pickup_addresses', 'addresses', 'results'] as const) {
    if (Array.isArray(o[key])) return o[key] as unknown[]
  }
  if (o.data != null) return pickupAddressRows(o.data)
  return []
}

/** POST create may return the row, or wrap it as `pickup_address` / `address`. */
export function unwrapPickupAddress(body: unknown): IntigoPickupAddress | null {
  const direct = normalizePickupAddress(body)
  if (direct) return direct
  if (!body || typeof body !== 'object') return null
  const o = body as Record<string, unknown>
  for (const key of ['pickup_address', 'address', 'data'] as const) {
    const nested = normalizePickupAddress(o[key])
    if (nested) return nested
  }
  const rows = pickupAddressRows(body)
  return rows.length === 1 ? normalizePickupAddress(rows[0]) : null
}

export function intigoPickupAddressLabel(pickup: Pick<IntigoPickupAddress, 'street_address' | 'city_name' | 'district_name'>): string | null {
  const line = [pickup.street_address, pickup.district_name, pickup.city_name]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(', ')
  return line || null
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
  is_exchange?: boolean
  is_collect?: boolean
  exchange_status?: number | null
  exchange_status_label?: string | null
}

export type IntigoParcelListPage = {
  parcels: IntigoParcelListItem[]
  pagination: { total?: number; page?: number; page_size?: number; total_pages?: number }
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
    // Relance endpoint returns a fee in the body; parcel create 402 = wallet / balance.
    if (bodyLooksLikeRelanceFee(body)) {
      return {
        message: fromBody ?? formatApiText({ code: 'shipping.intigoRelanceFeeRequired' }, 'fr'),
        messageCode: 'shipping.intigoRelanceFeeRequired',
      }
    }
    return {
      message: formatApiText({ code: 'shipping.intigoInsufficientBalance' }, 'fr'),
      messageCode: 'shipping.intigoInsufficientBalance',
    }
  }
  if (status === 404) {
    const hay = `${fromBody ?? ''} ${typeof body === 'string' ? body : JSON.stringify(body ?? {})}`.toLowerCase()
    if (/d[ée]l[ée]gation|district/.test(hay)) {
      return {
        message: formatApiText({ code: 'shipping.intigoDistrictNotFound' }, 'fr'),
        messageCode: 'shipping.intigoDistrictNotFound',
      }
    }
    if (/ville|city|quartier|neighborhood|gouvernorat/.test(hay)) {
      return {
        message: formatApiText({ code: 'shipping.intigoCityNotFound' }, 'fr'),
        messageCode: 'shipping.intigoCityNotFound',
      }
    }
    return {
      message: fromBody ?? formatApiText({ code: 'shipping.intigoParcelNotFound' }, 'fr'),
      messageCode: 'shipping.intigoParcelNotFound',
    }
  }
  if (status === 409) {
    return {
      message: formatApiText({ code: 'shipping.intigoStatusConflict' }, 'fr'),
      messageCode: 'shipping.intigoStatusConflict',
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

/** True when a 402 body looks like a paid relance (fee), not a create-time wallet shortage. */
function bodyLooksLikeRelanceFee(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false
  const seen = new Set<object>()
  const queue: unknown[] = [body]
  while (queue.length) {
    const current = queue.shift()
    if (!current || typeof current !== 'object' || seen.has(current as object)) continue
    seen.add(current as object)
    for (const [key, value] of Object.entries(current as Record<string, unknown>)) {
      const k = key.toLowerCase()
      if (['fee', 'relance_fee', 'surcharge', 'extra_fee', 'accept_fee'].includes(k)) {
        if (typeof value === 'boolean' && value) return true
        const n = Number(value)
        if (Number.isFinite(n) && n > 0) return true
      }
      if (typeof value === 'string' && /relance|frais/i.test(value)) return true
      if (value && typeof value === 'object') queue.push(value)
    }
  }
  return false
}

/** Create-path 402 / key refusal must never enter the prepare retry loop. */
export function isNonRetryableIntigoStatus(status: number): boolean {
  return status === 401 || status === 402 || status === 403 || status === 422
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
