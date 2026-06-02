import { Logger } from '@nestjs/common'

import { DEFAULT_SHIPPER_API_BASE_URL } from '../fulfillment-center.constants'

export type ShipperCreateOrderPayload = {
  address: {
    name: string
    phone1: string
    phone2?: string | null
    address1: string
    address2?: string | null
    division_1?: string | null
    division_2?: string | null
    country: string
  }
  items: Array<{ id: string; quantity: number; total_price?: number }>
  shipping_total?: number
  is_cod: boolean
  auto_fulfill: boolean
  with_confirmation: boolean
  store_name?: string
  external_order_id: string
  external_order_url?: string
}

export type ShipperProductRow = {
  uuid: string
  sku?: string | null
  variants?: Array<{ uuid: string; sku?: string | null }>
}

export class ShipperApiClient {
  private readonly logger = new Logger(ShipperApiClient.name)

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = DEFAULT_SHIPPER_API_BASE_URL,
  ) {}

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.apiKey.trim()}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    }
  }

  private url(path: string): string {
    const base = this.baseUrl.replace(/\/$/, '')
    const p = path.startsWith('/') ? path : `/${path}`
    return `${base}${p}`
  }

  async createOrder(payload: ShipperCreateOrderPayload): Promise<{ id: number }> {
    const res = await fetch(this.url('/orders'), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(payload),
    })
    const body = await this.readJson(res)
    if (!res.ok) {
      const msg =
        typeof body === 'object' && body && 'error' in body
          ? String((body as { error?: unknown }).error)
          : typeof body === 'object' && body && 'message' in body
            ? String((body as { message?: unknown }).message)
            : res.statusText
      this.logger.warn(`Shipper POST /orders failed ${res.status}: ${msg}`)
      throw new Error(msg || `Shipper API error (${res.status})`)
    }
    const id = (body as { id?: unknown })?.id
    if (typeof id !== 'number' && typeof id !== 'string') {
      throw new Error('Shipper API: réponse create order invalide (id manquant).')
    }
    return { id: typeof id === 'number' ? id : Number.parseInt(String(id), 10) }
  }

  async findProductUuidBySku(sku: string): Promise<string | null> {
    const q = new URLSearchParams({ search: sku.trim(), per_page: '5' })
    const res = await fetch(this.url(`/products?${q.toString()}`), {
      method: 'GET',
      headers: this.headers(),
    })
    const body = await this.readJson(res)
    if (!res.ok) return null
    const data = (body as { data?: ShipperProductRow[] })?.data
    if (!Array.isArray(data)) return null
    const needle = sku.trim().toLowerCase()
    for (const row of data) {
      if (row.sku?.trim().toLowerCase() === needle) return row.uuid
      for (const v of row.variants ?? []) {
        if (v.sku?.trim().toLowerCase() === needle) return v.uuid
      }
    }
    if (data[0]?.variants?.[0]?.uuid) return data[0].variants[0]!.uuid
    if (data[0]?.uuid) return data[0].uuid
    return null
  }

  private async readJson(res: Response): Promise<unknown> {
    const text = await res.text()
    if (!text.trim()) return null
    try {
      return JSON.parse(text) as unknown
    } catch {
      return { message: text }
    }
  }
}
