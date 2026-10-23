import { apiFetch } from '@/lib/api'

export const POS_DEVICE_KEY = 'erp_pos_device_v1'
export const POS_CART_KEY = 'erp_pos_cart_v1'

export type PosRegister = {
  id: string
  deviceKey: string
  name: string | null
  boutiqueId: string
  boutiqueName: string
  warehouseId: string
  warehouseName: string
  channelId: string
  channelName: string
  completionStageId: string | null
  printReceipt: boolean
  allowSellWithoutStock: boolean
  defaultCustomerName: string
}

export type PosCatalogItem = {
  variantId: string
  productId: string
  name: string
  variantTitle: string | null
  sku: string | null
  barcode: string | null
  price: number
  imageUrl: string | null
  available: number
  sellWithoutStock: boolean
  requiresShipping?: boolean
  stockBadge: 'ok' | 'low' | 'out'
  categoryId: string | null
}

export type PosCartLine = {
  key: string
  title: string
  variantId?: string | null
  variantTitle?: string | null
  sku?: string | null
  imageUrl?: string | null
  quantity: number
  unitPrice: number
  custom?: boolean
  requiresShipping?: boolean
}

export const POS_FAVORITES_KEY = 'erp_pos_favorites_v1'

export function loadPosFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(POS_FAVORITES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function savePosFavorites(productIds: string[]) {
  try {
    window.localStorage.setItem(POS_FAVORITES_KEY, JSON.stringify(productIds))
  } catch {
    // ignore
  }
}

export type PosSale = {
  id: string
  number: string | null
  status: string
  total: number
  paymentMethod: string | null
  customerName: string
  customerPhone: string
  lines: unknown
  createdAt: string
  sellerId: string | null
  sellerName?: string | null
  discountAmount: number
  subtotal: number
  cashReceived: number | null
  changeDue: number | null
  otherNote: string | null
  deviceKey: string | null
  boutiqueName?: string | null
  warehouseName?: string | null
}

export function getOrCreatePosDeviceKey(): string {
  try {
    const existing = window.localStorage.getItem(POS_DEVICE_KEY)
    if (existing) return existing
    const key =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    window.localStorage.setItem(POS_DEVICE_KEY, key)
    return key
  } catch {
    return `pos-session-${Date.now()}`
  }
}

export function loadPosCart(): {
  lines: PosCartLine[]
  customerName: string
  customerPhone: string
  discountKind: 'amount' | 'percent' | null
  discountValue: number | null
} | null {
  try {
    const raw = window.localStorage.getItem(POS_CART_KEY)
    if (!raw) return null
    return JSON.parse(raw) as {
      lines: PosCartLine[]
      customerName: string
      customerPhone: string
      discountKind: 'amount' | 'percent' | null
      discountValue: number | null
    }
  } catch {
    return null
  }
}

export function savePosCart(cart: {
  lines: PosCartLine[]
  customerName: string
  customerPhone: string
  discountKind: 'amount' | 'percent' | null
  discountValue: number | null
}) {
  try {
    window.localStorage.setItem(POS_CART_KEY, JSON.stringify(cart))
  } catch {
    // ignore
  }
}

export function clearPosCart() {
  try {
    window.localStorage.removeItem(POS_CART_KEY)
  } catch {
    // ignore
  }
}

export function getPosRegister(token: string, deviceKey: string) {
  return apiFetch<PosRegister>(`/pos/register?deviceKey=${encodeURIComponent(deviceKey)}`, {
    token,
  })
}

export function patchPosRegister(
  token: string,
  body: Partial<PosRegister> & { deviceKey: string },
) {
  return apiFetch<PosRegister>('/pos/register', {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function getPosCatalog(
  token: string,
  opts: { deviceKey: string; q?: string; categoryId?: string; limit?: number },
) {
  const params = new URLSearchParams({ deviceKey: opts.deviceKey })
  if (opts.q) params.set('q', opts.q)
  if (opts.categoryId) params.set('categoryId', opts.categoryId)
  if (opts.limit) params.set('limit', String(opts.limit))
  return apiFetch<{ items: PosCatalogItem[] }>(`/pos/catalog?${params}`, { token })
}

export function getPosCategories(token: string) {
  return apiFetch<{ items: Array<{ id: string; name: string }> }>('/pos/categories', { token })
}

export function searchPosCustomers(token: string, q: string) {
  return apiFetch<{ items: Array<{ name: string; phone: string }> }>(
    `/pos/customers?q=${encodeURIComponent(q)}`,
    { token },
  )
}

export function finalizePosSale(
  token: string,
  body: {
    deviceKey: string
    lines: Array<{
      title: string
      quantity: number
      unitPrice: number
      variantId?: string | null
      variantTitle?: string | null
      sku?: string | null
      imageUrl?: string | null
      custom?: boolean
    }>
    customerName?: string
    customerPhone?: string
    discountKind?: 'amount' | 'percent' | null
    discountValue?: number | null
    paymentMethod: 'CASH' | 'OTHER'
    otherNote?: string | null
    cashReceived?: number | null
  },
) {
  return apiFetch<PosSale>('/pos/sales', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function listPosSales(
  token: string,
  opts: {
    deviceKey?: string
    sellerId?: string
    today?: boolean
    limit?: number
  } = {},
) {
  const params = new URLSearchParams()
  if (opts.deviceKey) params.set('deviceKey', opts.deviceKey)
  if (opts.sellerId) params.set('sellerId', opts.sellerId)
  if (opts.today) params.set('today', '1')
  if (opts.limit) params.set('limit', String(opts.limit))
  const qs = params.toString()
  return apiFetch<{ items: PosSale[]; nextCursor: string | null }>(
    `/pos/sales${qs ? `?${qs}` : ''}`,
    { token },
  )
}

export function getPosSale(token: string, id: string) {
  return apiFetch<PosSale>(`/pos/sales/${id}`, { token })
}

export function cancelPosSale(token: string, id: string) {
  return apiFetch<PosSale>(`/pos/sales/${id}/cancel`, { method: 'POST', token })
}

export function getPosClose(token: string, deviceKey: string, sessionDate?: string) {
  const params = new URLSearchParams({ deviceKey })
  if (sessionDate) params.set('sessionDate', sessionDate)
  return apiFetch<{
    sessionDate: string
    deviceKey: string
    salesCount: number
    cashExpected: number
    otherExpected: number
    close: {
      id: string
      cashCounted: number
      difference: number
      notes: string | null
      closedAt: string
    } | null
  }>(`/pos/close?${params}`, { token })
}

export function submitPosClose(
  token: string,
  body: {
    deviceKey: string
    sessionDate?: string
    cashCounted: number
    notes?: string | null
  },
) {
  return apiFetch('/pos/close', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}
