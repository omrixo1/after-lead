import {
  frenchIntigoError,
  intigoHttpError,
  IntigoApiError,
  type IntigoBatchResult,
  type IntigoHistoryEntry,
  type IntigoParcelByName,
  type IntigoParcelDetail,
  type IntigoParcelListItem,
  type IntigoParcelListPage,
  type IntigoPaymentRequest,
  type IntigoPickupAddress,
  type IntigoRegionItem,
  type IntigoSource,
  type IntigoStatusItem,
  normalizePickupAddress,
} from './intigo.types'
import { formatApiText } from '@afterlead/shared'
import { INTIGO_PRODUCTION_BASE, intigoForcedApiBase } from './intigo-settings'

/** @deprecated Prefer per-account `intigoBaseUrl(environment)`. Env override still wins for tests. */
export const INTIGO_BASE = intigoForcedApiBase() || INTIGO_PRODUCTION_BASE

export type IntigoFetchResponse = {
  status: number
  body: unknown
  text: string
  headers: Record<string, string>
}

export type IntigoFetch = (input: {
  method: string
  url: string
  headers: Record<string, string>
  body?: string
}) => Promise<IntigoFetchResponse>

const defaultFetch: IntigoFetch = async (input) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const response = await fetch(input.url, {
      method: input.method,
      headers: input.headers,
      body: input.body,
      signal: controller.signal,
    })
    const text = await response.text()
    let body: unknown = text
    if (text) {
      try {
        body = JSON.parse(text) as unknown
      } catch {
        body = text
      }
    }
    const headers: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value
    })
    return { status: response.status, body, text, headers }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Client Intigo v3 — clé par marchand (`X-Api-Key`), timeouts, retries
 * avec backoff sur 429/5xx/réseau. La clé n’apparaît jamais dans les
 * erreurs ni les logs.
 */
export class IntigoClient {
  private readonly baseUrl: string

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: IntigoFetch = defaultFetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
    baseUrl?: string,
  ) {
    this.baseUrl =
      intigoForcedApiBase() ||
      baseUrl?.replace(/\/$/, '') ||
      INTIGO_PRODUCTION_BASE
  }

  async request(method: string, path: string, body?: unknown, attempt = 0): Promise<IntigoFetchResponse> {
    let response: IntigoFetchResponse
    try {
      response = await this.fetchImpl({
        method,
        url: `${this.baseUrl}${path}`,
        headers: {
          'X-Api-Key': this.apiKey,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
    } catch (err) {
      if (attempt < 3) {
        await this.sleep(300 * 2 ** attempt)
        return this.request(method, path, body, attempt + 1)
      }
      const aborted = err instanceof Error && err.name === 'AbortError'
      const code = aborted ? 'shipping.intigoTimeout' : 'shipping.intigoNetworkError'
      throw new IntigoApiError(0, formatApiText({ code }, 'fr'), undefined, code)
    }
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      const retryAfter = Number(response.headers['retry-after'] ?? '')
      const wait =
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 300 * 2 ** attempt
      await this.sleep(wait)
      return this.request(method, path, body, attempt + 1)
    }
    return response
  }

  /** Requête authentifiée qui lève `IntigoApiError` (message FR) si échec. */
  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.request(method, path, body)
    if (res.status >= 400) {
      const mapped = intigoHttpError(res.status, res.body)
      throw new IntigoApiError(
        res.status,
        mapped.message,
        res.body,
        mapped.messageCode,
        mapped.messageParams,
      )
    }
    return res.body as T
  }

  // — Connexion / adresses d’enlèvement —
  async listPickupAddresses(): Promise<IntigoPickupAddress[]> {
    const body = await this.call<
      { addresses?: unknown[]; results?: unknown[] } | unknown[]
    >('GET', '/api/v3/pickup-addresses/')
    const rows = Array.isArray(body) ? body : (body.addresses ?? body.results ?? [])
    return rows.map((row) => normalizePickupAddress(row)).filter((row): row is IntigoPickupAddress => row != null)
  }

  async createPickupAddress(input: {
    street_address: string
    city_id: number
    district_id?: number
    neighborhood_id?: number
    latitude?: number
    longitude?: number
    is_primary?: boolean
  }): Promise<IntigoPickupAddress> {
    const body = await this.call<unknown>('POST', '/api/v3/pickup-addresses/', input)
    const wrapped = body && typeof body === 'object' ? (body as { address?: unknown }).address : undefined
    const pickup = normalizePickupAddress(wrapped ?? body)
    if (!pickup) {
      const mapped = intigoHttpError(502, body)
      throw new IntigoApiError(502, mapped.message, body, mapped.messageCode, mapped.messageParams)
    }
    return pickup
  }

  // — Régions —
  async listCities(): Promise<IntigoRegionItem[]> {
    const body = await this.call<{ cities?: IntigoRegionItem[] }>('GET', '/api/v3/regions/cities')
    return body.cities ?? []
  }

  async listDistricts(cityId: number): Promise<IntigoRegionItem[]> {
    const body = await this.call<{ districts?: IntigoRegionItem[] }>(
      'GET',
      `/api/v3/regions/cities/${cityId}/districts`,
    )
    return body.districts ?? []
  }

  async listNeighborhoods(districtId: number): Promise<IntigoRegionItem[]> {
    const body = await this.call<{ neighborhoods?: IntigoRegionItem[] }>(
      'GET',
      `/api/v3/regions/districts/${districtId}/neighborhoods`,
    )
    return body.neighborhoods ?? []
  }

  // — Colis —
  async createBatchByName(parcels: IntigoParcelByName[], source: IntigoSource): Promise<IntigoBatchResult> {
    const body = await this.call<Partial<IntigoBatchResult>>('POST', '/api/v3/parcels/batch-by-name', {
      parcels,
      source,
    })
    return {
      total: body.total ?? parcels.length,
      created: body.created ?? 0,
      failed: body.failed ?? 0,
      results: (body.results ?? []).map((r) => ({
        index: Number(r.index ?? 0),
        success: Boolean(r.success),
        nid: r.nid ?? null,
        error: r.error ?? null,
        district_name: r.district_name,
        district_fallback: r.district_fallback ?? null,
      })),
    }
  }

  async listParcels(opts: {
    search?: string
    page?: number
    pageSize?: number
  }): Promise<IntigoParcelListPage> {
    const page = Math.max(1, Math.trunc(opts.page ?? 1))
    const pageSize = Math.min(100, Math.max(1, Math.trunc(opts.pageSize ?? 100)))
    const params = new URLSearchParams()
    if (opts.search?.trim()) params.set('search', opts.search.trim())
    params.set('page', String(page))
    params.set('page_size', String(pageSize))
    const body = await this.call<{
      parcels?: IntigoParcelListItem[]
      pagination?: IntigoParcelListPage['pagination']
    }>('GET', `/api/v3/parcels/?${params.toString()}`)
    return {
      parcels: body.parcels ?? [],
      pagination: body.pagination ?? { page, page_size: pageSize },
    }
  }

  async searchParcels(search: string, page = 1, pageSize = 100): Promise<IntigoParcelListItem[]> {
    const listed = await this.listParcels({ search, page, pageSize })
    return listed.parcels
  }

  async getParcel(nid: string): Promise<IntigoParcelDetail> {
    const body = await this.call<IntigoParcelDetail & { parcel?: IntigoParcelDetail }>(
      'GET',
      `/api/v3/parcels/${encodeURIComponent(nid)}`,
    )
    return body.parcel ?? body
  }

  async getHistory(nid: string): Promise<IntigoHistoryEntry[]> {
    const body = await this.call<{ history?: IntigoHistoryEntry[] }>(
      'GET',
      `/api/v3/parcels/${encodeURIComponent(nid)}/history`,
    )
    return body.history ?? []
  }

  async bulkStatus(nids: string[]): Promise<IntigoStatusItem[]> {
    const body = await this.call<{ parcels?: IntigoStatusItem[] }>('POST', '/api/v3/parcels/status', {
      nids,
    })
    return (body.parcels ?? []).map((p) => ({
      nid: String(p.nid),
      found: p.found !== false,
      status: p.status ?? null,
      status_label: p.status_label ?? null,
    }))
  }

  /**
   * Étiquette Intigo (Partner V3.4): `format` from workspace label settings
   * (zebra | zebra_100x100 | a4 | zpl). HTML/signed URL for print formats; raw ZPL when format=zpl.
   */
  async fetchLabelHtml(
    nids: string[],
    format: import('./intigo-bordereau-format').IntigoBordereauFormat = 'zebra',
  ): Promise<{ kind: 'html' | 'zpl'; body: string }> {
    const res = await this.request('POST', '/api/v3/parcels/bordereau/signed', { nids, format })
    if (res.status >= 400) {
      const mapped = intigoHttpError(res.status, res.body)
      throw new IntigoApiError(
        res.status,
        mapped.message,
        res.body,
        mapped.messageCode,
        mapped.messageParams,
      )
    }
    const text = res.text?.trim() ?? ''
    if (format === 'zpl' || looksLikeZpl(text) || looksLikeZpl(typeof res.body === 'string' ? res.body : '')) {
      const zpl =
        typeof res.body === 'string' && looksLikeZpl(res.body)
          ? res.body
          : text || extractZplPayload(res.body) || ''
      if (!zpl.trim()) {
        throw new IntigoApiError(502, frenchIntigoError(502, null), null, 'shipping.intigoUnavailable')
      }
      return { kind: 'zpl', body: zpl }
    }
    const body = res.body
    if (typeof body === 'string' && body.trim().startsWith('<')) return { kind: 'html', body }
    const url = extractSignedUrl(body)
    if (url) {
      const htmlRes = await this.fetchImpl({ method: 'GET', url, headers: { Accept: 'text/html' } })
      if (htmlRes.status >= 400) {
        throw new IntigoApiError(htmlRes.status, frenchIntigoError(htmlRes.status, htmlRes.body), htmlRes.body)
      }
      return { kind: 'html', body: htmlRes.text }
    }
    if (text.startsWith('<')) return { kind: 'html', body: res.text }
    throw new IntigoApiError(502, frenchIntigoError(502, null), null, 'shipping.intigoUnavailable')
  }

  // — Actions sur un colis —
  cancel(nid: string) {
    return this.call<{ nid: string; message: string }>('POST', `/api/v3/parcels/${enc(nid)}/cancel`, {})
  }

  changeAddress(nid: string, input: { address: string; city_id?: number; district_id?: number; neighborhood_id?: number }) {
    return this.call<{ nid: string; message: string }>('POST', `/api/v3/parcels/${enc(nid)}/change-address`, input)
  }

  changePhone(nid: string, phone: string) {
    return this.call<{ nid: string; message: string }>('POST', `/api/v3/parcels/${enc(nid)}/change-phone`, { phone })
  }

  changePrice(nid: string, price: number) {
    return this.call<{ nid: string; message: string }>('POST', `/api/v3/parcels/${enc(nid)}/change-price`, { price })
  }

  patchParcel(nid: string, patch: Record<string, unknown>) {
    return this.call<{ nid: string; updated_fields?: string[] }>('PATCH', `/api/v3/parcels/${enc(nid)}`, patch)
  }

  async relance(nid: string, acceptFee: boolean): Promise<{ nid: string; message: string }> {
    const res = await this.request('POST', `/api/v3/parcels/${enc(nid)}/relance`, {
      accept_fee: acceptFee,
    })
    if (res.status === 402) {
      const mapped = intigoHttpError(402, res.body)
      throw new IntigoApiError(402, mapped.message, res.body, mapped.messageCode, mapped.messageParams)
    }
    if (res.status >= 400) {
      const mapped = intigoHttpError(res.status, res.body)
      throw new IntigoApiError(
        res.status,
        mapped.message,
        res.body,
        mapped.messageCode,
        mapped.messageParams,
      )
    }
    return res.body as { nid: string; message: string }
  }

  reportDelay(nid: string, reason?: string) {
    return this.call<{ nid: string; message: string }>(
      'POST',
      `/api/v3/parcels/${enc(nid)}/report-delay`,
      reason ? { reason } : {},
    )
  }

  reroute(nid: string, input: { client_name: string; client_phone: string; address: string; city_id: number; district_id?: number; neighborhood_id?: number; price: number }) {
    return this.call<{ nid: string; message: string }>('POST', `/api/v3/parcels/${enc(nid)}/reroute`, input)
  }

  exchange(input: {
    old_parcel_nid: string
    exchange_price: number
    description: string
    pickup_index: number
    package_size?: number
    note?: string
    can_open?: boolean
    cid?: string
    source: IntigoSource
  }) {
    return this.call<{ nid?: string; parcel?: { nid?: string }; message?: string }>(
      'POST',
      '/api/v3/parcels/exchange',
      input,
    )
  }

  // — Finance —
  async listPaymentRequests(limit = 50): Promise<IntigoPaymentRequest[]> {
    const body = await this.call<
      { payment_requests?: IntigoPaymentRequest[]; requests?: IntigoPaymentRequest[] } | IntigoPaymentRequest[]
    >('GET', `/api/v3/finance/payment-requests?limit=${limit}`)
    if (Array.isArray(body)) return body
    return body.payment_requests ?? body.requests ?? []
  }

  createPaymentRequest(input: { payment_type: number; warehouse_id?: number }) {
    return this.call<IntigoPaymentRequest>('POST', '/api/v3/finance/payment-request', input)
  }
}

function enc(nid: string) {
  return encodeURIComponent(nid)
}

function extractSignedUrl(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const obj = body as Record<string, unknown>
  for (const key of ['url', 'signed_url', 'bordereau_url', 'href', 'link']) {
    const value = obj[key]
    if (typeof value === 'string' && /^https?:\/\//.test(value)) return value
  }
  return null
}

function looksLikeZpl(raw: string): boolean {
  const t = raw.trim()
  return t.startsWith('^XA') || t.includes('\n^XA') || t.includes('\r^XA')
}

function extractZplPayload(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const obj = body as Record<string, unknown>
  for (const key of ['zpl', 'label', 'content', 'data', 'bordereau']) {
    const value = obj[key]
    if (typeof value === 'string' && looksLikeZpl(value)) return value
  }
  return null
}
