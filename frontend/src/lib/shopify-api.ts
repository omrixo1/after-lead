import { apiFetch } from '@/lib/api'

function shopifyHeaders(shopDomain?: string | null): HeadersInit {
  const d = shopDomain?.trim()
  if (!d) return {}
  return { 'x-shopify-shop-domain': d }
}

export type ShopifyStore = {
  id: string
  shopDomain: string
  storeName: string | null
  isActive: boolean
  createdAt: string
  /** Tenant ERP propriétaire (requis pour DELETE boutique si la ligne a un tenant). */
  tenantId: string | null
  /** Présent sur `GET /shopify/cod-sources` — vitrine native vs Shopify. */
  source?: 'shopify' | 'storefront'
}

/** Same rules as backend `normalizeShopDomain` for comparing drafts to `shopDomain`. Returns null if *.myshopify.com cannot be derived. */
export function tryNormalizeShopifyDomainDraft(input: string): string | null {
  let s = input.trim().toLowerCase().replace(/^https?:\/\//, '')
  s = (s.split('/')[0] ?? s).trim()
  if (!s) return null
  if (!s.endsWith('.myshopify.com')) {
    if (!s.includes('.')) s = `${s}.myshopify.com`
  }
  if (!s.endsWith('.myshopify.com')) return null
  return s
}

export type ShopifyOrder = {
  id: number
  name: string
  email?: string | null
  created_at: string
  financial_status: string | null
  fulfillment_status: string | null
  currency: string
  total_price: string
  customer?: {
    first_name?: string | null
    last_name?: string | null
    email?: string | null
  } | null
  shipping_address?: {
    first_name?: string | null
    last_name?: string | null
    phone?: string | null
    address1?: string | null
    address2?: string | null
    city?: string | null
    zip?: string | null
    province?: string | null
    country?: string | null
  } | null
  billing_address?: {
    first_name?: string | null
    last_name?: string | null
    phone?: string | null
    address1?: string | null
    address2?: string | null
    city?: string | null
    zip?: string | null
    province?: string | null
    country?: string | null
  } | null
  line_items: { id: number; title: string; quantity: number }[]
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
  paymentMethod?: string | null
  isCod?: boolean
  /** Présent sur la page COD : autre commande récente avec le même téléphone. */
  is_doublon?: boolean
  /** Commande créée hors Shopify (réseaux sociaux, etc.) : identifiant négatif. */
  manual_source_label?: string | null
  /** Aligné sur `UniversalOrder.blacklistedCustomer` (liste noire CRM). */
  blacklisted_customer?: boolean
  /** Client à risque (retours / annulations CRM). */
  risky_customer?: boolean
  /** Type logistique ERP (`FulfillmentConfig.type`) pour cette commande. */
  fulfillmentConfigType?: 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE' | null
  executionFulfillmentType?: 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE' | null
  /** Modes fulfillment figés à la création (ne pas confondre avec la config boutique actuelle). */
  fulfillmentActiveModesSnapshot?: string[] | null
  /** Modes actifs sur la config liée (repli page COD si snapshot absent). */
  fulfillmentActiveModes?: string[]
  warehouseId?: string | null
  warehouseName?: string | null
  warehouseUnresolvedSplit?: boolean
  /** Statut ERP (`UniversalOrder.status`) — pipeline livraison externe. */
  erp_order_status?: string | null
  /** Identifiant interne UniversalOrder (actions ERP). */
  erp_universal_order_id?: string | null
  /** Livraison résolue côté ERP (`GET /shopify/orders`). */
  delivery?: {
    code: string
    label: string
    source: 'pack_pick' | 'cod' | 'erp' | 'channel' | 'fc'
    channelFulfillmentStatus: string | null
  }
}

export type ShopifyOrdersResponse = {
  orders: ShopifyOrder[]
  nextPageInfo: string | null
  nextCursor?: string | null
  hasMore?: boolean
  showFulfillmentConfigBadges?: boolean
}

export type CodOrdersPagePagination = {
  total: number
  current_page: number
  per_page: number
  last_page: number
}

export type CodOrdersPageResponse = {
  data: ShopifyOrder[]
  pagination: CodOrdersPagePagination
  nextCursor: string | null
  hasMore: boolean
}

export type CodConfirmationStatus = string

/** Livraison : équipe interne ou transporteur tiers. */
export type CodDeliveryType = 'internal' | 'shipper'

export type CodInternalDeliveryStatus =
  | 'pending'
  | 'scheduled'
  | 'out_for_delivery'
  | 'delivered'
  | 'returned'
  | 'cancelled'
  | 'failed'

export type CodOrderConfirmation = {
  id: string
  shopDomain: string
  orderId: string
  status: CodConfirmationStatus
  deliveryType: CodDeliveryType | null
  /** Absent si API pas encore à jour. */
  internalDeliveryStatus?: CodInternalDeliveryStatus | null
  customerName: string | null
  customerPhone: string | null
  /** Absent si cache ou API ancienne. */
  secondaryPhone?: string | null
  /** Absent si cache ou API ancienne. */
  addressLine2?: string | null
  notes: string | null
  /** Motif d’achat (si paramètres actifs). */
  purchaseReason?: string | null
  /** Créneaux client (livraison interne), HH:MM. */
  deliveryAvailableFrom?: string | null
  deliveryAvailableTo?: string | null
  deliveryAvailableNote?: string | null
  calledAt: string | null
  /** Date/heure de rappel demandée par le client (statut `callback_scheduled`). */
  scheduledCallAt?: string | null
  /** Date/heure de livraison reprogrammée (statut interne `scheduled`). */
  scheduledDeliveryAt?: string | null
  confirmedAt: string | null
  updatedById: string | null
  updatedByName: string | null
  /** Passages enregistrés vers le statut « appelé » (absent si cache ancien). */
  callAttempts?: number
  /** Détail de chaque appel enregistré (ordre chronologique). */
  callHistory?: { at: string; byName: string }[]
  /** Changements de statut COD (ancien → récent). Absent si API ancienne. */
  statusHistory?: { at: string; byName: string; status: string }[]
  /** Type de config ERP liée à la commande (aligné sur `UniversalOrder.fulfillmentConfig`). */
  fulfillmentConfigType?: 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE' | null
  executionFulfillmentType?: 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE' | null
  /** Modes fulfillment figés à la création (ne pas confondre avec la config boutique actuelle). */
  fulfillmentActiveModesSnapshot?: string[]
  /** Motif si statut « annulée ». Absent si API ancienne. */
  disqualifiedReasonSlug?: string | null
  /** Commande manuelle créée déjà confirmée : masquée de la table Confirmation COD. */
  excludeFromCodConfirmationList?: boolean
  /** SKUs / variantes sans mapping inventaire actif après confirmation. */
  unmappedSkus?: string[]
  createdAt: string
  updatedAt: string
}

export function listShopifyStores(token: string) {
  return apiFetch<ShopifyStore[]>('/shopify/stores', { token })
}

/** Boutiques Shopify + vitrines natives — sélecteur Confirmation COD. */
export function listCodSources(token: string, tenantId?: string | null) {
  const q = tenantId?.trim()
    ? `?tenantId=${encodeURIComponent(tenantId.trim())}`
    : ''
  return apiFetch<ShopifyStore[]>(`/shopify/cod-sources${q}`, { token })
}

export function startShopifyOAuth(token: string, shopDomain: string) {
  return apiFetch<{ authUrl: string }>('/shopify/oauth/start', {
    method: 'POST',
    token,
    body: JSON.stringify({ shopDomain }),
  })
}

export function deleteShopifyStore(
  token: string,
  id: string,
  tenantId?: string | null,
) {
  const q = tenantId?.trim()
    ? `?tenantId=${encodeURIComponent(tenantId.trim())}`
    : ''
  return apiFetch<{ ok: true }>(`/shopify/stores/${id}${q}`, {
    method: 'DELETE',
    token,
  })
}

export type ListShopifyOrdersParams = {
  limit?: number
  page_info?: string
  cursor?: string
  status?: 'open' | 'closed' | 'cancelled' | 'any'
  /** ISO 8601, e.g. day start in UTC */
  created_at_min?: string
  /** ISO 8601, e.g. day end in UTC */
  created_at_max?: string
  financial_status?: string
  fulfillment_status?: string
  /** Filtre sur le type de config ERP liée à la commande. */
  fulfillment_type?: 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE'
}

/** `unitPrice` : prix du premier variant (devise de la boutique, ex. TND). */
export type ShopifyCatalogProduct = {
  id: number
  title: string
  unitPrice: number
  source: 'shopify'
  status: string | null
  handle: string | null
  vendor: string | null
  productType: string | null
  tags: string[]
  variantCount: number
  variantSkus: string[]
  inventoryTotal: number | null
  imageUrl: string | null
  publishedAt: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** Produits actifs Shopify pour listes déroulantes (commande manuelle, etc.). */
export function listShopifyProductsCatalog(token: string, shopDomain: string) {
  const d = shopDomain.trim()
  const q = new URLSearchParams()
  q.set('shopDomain', d)
  return apiFetch<ShopifyCatalogProduct[]>(`/shopify/products?${q.toString()}`, {
    token,
    headers: shopifyHeaders(d),
  })
}

export function listShopifyOrders(
  token: string,
  params: ListShopifyOrdersParams = {},
  shopDomain?: string | null,
) {
  const q = new URLSearchParams()
  if (shopDomain?.trim()) q.set('shopDomain', shopDomain.trim())
  if (params.limit != null) q.set('limit', String(params.limit))
  if (params.page_info) q.set('page_info', params.page_info)
  if (params.cursor) q.set('cursor', params.cursor)
  if (params.status) q.set('status', params.status)
  if (params.created_at_min) q.set('created_at_min', params.created_at_min)
  if (params.created_at_max) q.set('created_at_max', params.created_at_max)
  if (params.financial_status) q.set('financial_status', params.financial_status)
  if (params.fulfillment_status) q.set('fulfillment_status', params.fulfillment_status)
  if (params.fulfillment_type) q.set('fulfillment_type', params.fulfillment_type)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<ShopifyOrdersResponse>(`/shopify/orders${suffix}`, {
    token,
    headers: shopifyHeaders(shopDomain),
  })
}

export function listCodOrdersTablePage(
  token: string,
  params: {
    shopDomain: string
    page: number
    per_page: number
    cursor?: string | null
    search?: string
    cod_status?: string
    financial?: 'all' | 'pending' | 'authorized'
    payment_type?: 'all' | 'cod' | 'prepaid'
    created_at_min?: string
    created_at_max?: string
    tenantId?: string | null
  },
) {
  const q = new URLSearchParams()
  const d = params.shopDomain.trim()
  q.set('shopDomain', d)
  q.set('page', String(params.page))
  q.set('per_page', String(params.per_page))
  if (params.cursor) q.set('cursor', params.cursor)
  if (params.search?.trim()) q.set('search', params.search.trim())
  if (params.cod_status) q.set('cod_status', params.cod_status)
  if (params.financial) q.set('financial', params.financial)
  if (params.payment_type && params.payment_type !== 'all') {
    q.set('payment_type', params.payment_type)
  }
  if (params.created_at_min) q.set('created_at_min', params.created_at_min)
  if (params.created_at_max) q.set('created_at_max', params.created_at_max)
  if (params.tenantId?.trim()) q.set('tenantId', params.tenantId.trim())
  return apiFetch<CodOrdersPageResponse>(`/orders/cod-orders-page?${q.toString()}`, {
    token,
    headers: shopifyHeaders(d),
  })
}

export function deleteManualCodOrder(
  token: string,
  shopDomain: string,
  syntheticOrderId: number,
) {
  const d = shopDomain.trim()
  const q = new URLSearchParams()
  q.set('shopDomain', d)
  q.set('syntheticOrderId', String(syntheticOrderId))
  return apiFetch<{ ok: true }>(`/shopify/manual-cod-orders?${q.toString()}`, {
    method: 'DELETE',
    token,
    headers: shopifyHeaders(d),
  })
}

export function createManualCodOrder(
  token: string,
  body: {
    shopDomain: string
    sourceLabel?: string
    customerFirstName?: string
    customerLastName?: string
    email?: string
    customerPhone?: string
    address1?: string
    city?: string
    zip?: string
    notes?: string
    /** Commande déjà confirmée : pas de passage par la file COD agents. */
    preConfirmed?: boolean
    /** Si motifs d’achat configurés et `preConfirmed`. */
    purchaseReason?: string
    /** Équipe interne ou transporteur (table COD). */
    deliveryType?: CodDeliveryType
    totalPriceTnd: number
    lineItems: { title: string; quantity: number }[]
  },
  shopDomain?: string | null,
) {
  const d = body.shopDomain.trim()
  return apiFetch<{ order: ShopifyOrder; confirmation: CodOrderConfirmation }>(
    '/shopify/manual-cod-orders',
    {
      method: 'POST',
      token,
      headers: shopifyHeaders(shopDomain ?? d),
      body: JSON.stringify(body),
    },
  )
}

export function listCodConfirmations(
  token: string,
  shopDomain: string,
  orderIds: number[],
  tenantId?: string | null,
) {
  const q = new URLSearchParams()
  q.set('shopDomain', shopDomain)
  if (orderIds.length > 0) q.set('orderIds', orderIds.join(','))
  if (tenantId?.trim()) q.set('tenantId', tenantId.trim())
  return apiFetch<CodOrderConfirmation[]>(`/orders/cod-confirmations?${q.toString()}`, { token })
}

export type CodStockPreviewResponse =
  | {
      checked: false
      reason:
        | 'ORDER_NOT_FOUND'
        | 'FULFILLMENT_CENTER'
        | 'NEED_DELIVERY_UI_OPTION'
        | 'MANUAL_ORDER'
    }
  | { checked: true; ok: true }
  | {
      checked: true
      ok: false
      failures: Array<{
        designation: string
        requested: number
        available: number
        sku?: string
        reason?: 'INSUFFICIENT_STOCK'
        availableInBestWarehouse?: number
        warehouses?: Array<{ name: string; available: number }>
      }>
    }

export const COD_FULFILLMENT_ERROR_CODES = {
  DELIVERY_UI_OPTION_REQUIRED: 'DELIVERY_UI_OPTION_REQUIRED',
  DELIVERY_TYPE_REQUIRED: 'DELIVERY_TYPE_REQUIRED',
} as const

/** Reads `code` from Nest `BadRequestException` JSON (root or nested under `message`). */
export function codFulfillmentErrorCodeFromBody(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const o = body as Record<string, unknown>
  if (typeof o.code === 'string') return o.code
  const m = o.message
  if (m && typeof m === 'object' && !Array.isArray(m)) {
    const msg = m as Record<string, unknown>
    if (typeof msg.code === 'string') return msg.code
  }
  return null
}

export type CodPreparationWarehouseOption = {
  warehouseId: string
  name: string
  sufficient: boolean
  fallback?: boolean
}

/** Entrepôts éligibles pour préparation (livraison interne) avant confirmation. */
export function listCodPreparationWarehouses(
  token: string,
  shopDomain: string,
  orderId: number,
  tenantId?: string | null,
) {
  const q = new URLSearchParams()
  q.set('shopDomain', shopDomain)
  q.set('orderId', String(orderId))
  if (tenantId?.trim()) q.set('tenantId', tenantId.trim())
  return apiFetch<{ options: CodPreparationWarehouseOption[] }>(
    `/orders/cod-confirmations/preparation-warehouses?${q.toString()}`,
    { token, headers: shopifyHeaders(shopDomain) },
  )
}

/** Précontrôle stock (même logique que la confirmation) sans enregistrer — à l’ouverture de la modale COD. */
export function previewCodConfirmationStock(
  token: string,
  shopDomain: string,
  orderId: number,
  tenantId?: string | null,
  opts?: {
    deliveryUiOption?: 'internal' | 'externe' | 'fulfillment'
    deliveryType?: CodDeliveryType
  },
) {
  const q = new URLSearchParams()
  q.set('shopDomain', shopDomain)
  q.set('orderId', String(orderId))
  if (tenantId?.trim()) q.set('tenantId', tenantId.trim())
  if (opts?.deliveryUiOption) q.set('deliveryUiOption', opts.deliveryUiOption)
  if (opts?.deliveryType) q.set('deliveryType', opts.deliveryType)
  return apiFetch<CodStockPreviewResponse>(
    `/orders/cod-confirmations/stock-preview?${q.toString()}`,
    { token, headers: shopifyHeaders(shopDomain) },
  )
}

export function upsertCodConfirmation(
  token: string,
  body: {
    shopDomain: string
    orderId: number
    status: CodConfirmationStatus
    deliveryType?: CodDeliveryType | null
    internalDeliveryStatus?: CodInternalDeliveryStatus
    customerName?: string
    customerPhone?: string
    secondaryPhone?: string
    addressLine2?: string
    notes?: string
    /** Motif d’achat (libellé) — facultatif ; `null` efface le motif. */
    purchaseReason?: string | null
    /** Enregistre un nouvel appel quand le statut est déjà « appelé » (ex. re-clic sur Appelé). */
    bumpCallAttempt?: boolean
    scheduledCallAt?: string
    scheduledDeliveryAt?: string
    disqualifiedReasonSlug?: string
    deliveryAvailableFrom?: string | null
    deliveryAvailableTo?: string | null
    deliveryAvailableNote?: string | null
    /** When both carrier and FC are active, required with shipper `deliveryType`. */
    deliveryUiOption?: 'internal' | 'externe' | 'fulfillment'
    /** Contournement liste noire (confirmation uniquement). */
    force?: boolean
    /** Livraison interne : entrepôt de préparation. */
    warehouseId?: string | null
  },
) {
  return apiFetch<CodOrderConfirmation>('/orders/cod-confirmations', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

/** Lifecycle inventaire (`ORDER_RETURNED`, `ORDER_SHIPPED`, …) via identifiant commande boutique. */
export function patchShopifyOrderStatusBySource(
  token: string,
  body: { shopDomain: string; orderId: number; status: string },
) {
  return apiFetch<{ ok: true } | { ok: true; skipped: string }>(
    '/shopify/orders/by-source/status',
    {
      method: 'PATCH',
      token,
      headers: shopifyHeaders(body.shopDomain),
      body: JSON.stringify(body),
    },
  )
}

export function markFcOrderShipped(token: string, universalOrderId: string) {
  return apiFetch<{ ok: true } | { ok: true; skipped: string }>(
    `/shopify/orders/${encodeURIComponent(universalOrderId)}/mark-fc-shipped`,
    { method: 'POST', token },
  )
}

export function customerLabel(order: ShopifyOrder): string {
  const c = order.customer
  if (c) {
    const n = [c.first_name, c.last_name].filter(Boolean).join(' ')
    if (n) return n
    if (c.email) return c.email
  }
  return order.email ?? '—'
}

export function phoneFromOrder(order: ShopifyOrder): string {
  return order.shipping_address?.phone || order.billing_address?.phone || '—'
}

/** Aligné sur `normalizeCodPhone1ForDoublon` du backend (COD doublons). */
export function normalizeCodPhone1ForDoublon(raw: string | null | undefined): string {
  if (!raw?.trim()) return ''
  let s = raw.replace(/[\s\-\u00A0]/g, '')
  if (s.startsWith('00216')) s = s.slice(5)
  else if (s.startsWith('+216')) s = s.slice(4)
  return s
}

/** Téléphone principal pour le scan doublon : conf puis livraison / facturation. */
export function codOrderPrimaryPhoneForDoublon(
  order: ShopifyOrder,
  conf: CodOrderConfirmation | undefined,
): string {
  const fromConf = conf?.customerPhone?.trim()
  if (fromConf) return fromConf
  return (
    order.shipping_address?.phone?.trim() ||
    order.billing_address?.phone?.trim() ||
    ''
  )
}

/** Téléphone exploitable pour CRM / red flag (jamais le nom client). */
export function orderDialablePhone(
  order: ShopifyOrder,
  conf: CodOrderConfirmation | undefined,
): string {
  const raw = codOrderPrimaryPhoneForDoublon(order, conf).trim()
  if (!raw || raw === '—' || !/\d/.test(raw)) return ''
  return raw
}

export function phonesMatchForBlacklist(a: string, b: string): boolean {
  const na = normalizeCodPhone1ForDoublon(a)
  const nb = normalizeCodPhone1ForDoublon(b)
  return na.length > 0 && na === nb
}

export type ShopifyAddressLinesOptions = {
  /** Défaut true — mettre false si le nom est déjà affiché ailleurs (ex. modale confirmation). */
  includeRecipientName?: boolean
  /** Défaut true — mettre false si le téléphone est déjà affiché ailleurs (ex. modale confirmation). */
  includePhone?: boolean
}

export function shopifyAddressLines(
  addr: ShopifyOrder['shipping_address'] | ShopifyOrder['billing_address'] | null | undefined,
  options?: ShopifyAddressLinesOptions,
): string[] {
  if (!addr) return []
  const lines: string[] = []
  const includeName = options?.includeRecipientName !== false
  const includePhone = options?.includePhone !== false
  const name = [addr.first_name, addr.last_name].filter(Boolean).join(' ').trim()
  if (includeName && name) lines.push(name)
  if (addr.address1?.trim()) lines.push(addr.address1.trim())
  if (addr.address2?.trim()) lines.push(addr.address2.trim())
  const cityLine = [addr.zip, addr.city].filter(Boolean).join(' ').trim()
  if (cityLine) lines.push(cityLine)
  const region = [addr.province, addr.country].filter(Boolean).join(', ').trim()
  if (region) lines.push(region)
  if (includePhone && addr.phone?.trim()) lines.push(`Tél. ${addr.phone.trim()}`)
  return lines
}

export function formatShippingShort(order: ShopifyOrder): string {
  const lines = shopifyAddressLines(order.shipping_address)
  return lines.length > 0 ? lines.join(' · ') : '—'
}
