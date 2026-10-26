import type { NormalizedOrder } from '../../core/normalized-order'
import { mapShopifyOrder } from './shopify-mapper'

export const RECONCILE_OVERLAP_MS = 10 * 60 * 1000
export const DEFAULT_RECONCILE_BACKFILL_DAYS = 7
export const SHOPIFY_ORDERS_PAGE_SIZE = 100

export type ShopifyThrottleStatus = {
  maximumAvailable: number
  currentlyAvailable: number
  restoreRate: number
}

export type ShopifyGraphqlOrdersPage = {
  orders: unknown[]
  hasNextPage: boolean
  endCursor: string | null
  throttleStatus: ShopifyThrottleStatus | null
}

/** Fenêtre reconcile : watermark − overlap, ou backfill N jours si premier passage. */
export function reconcileSince(args: {
  lastReconciledAt: Date | null | undefined
  now?: Date
  overlapMs?: number
  backfillDays?: number
}): Date {
  const now = args.now ?? new Date()
  const overlap = args.overlapMs ?? RECONCILE_OVERLAP_MS
  const days = args.backfillDays ?? DEFAULT_RECONCILE_BACKFILL_DAYS
  if (args.lastReconciledAt) {
    return new Date(args.lastReconciledAt.getTime() - overlap)
  }
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
}

export function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Attend si le bucket GraphQL est bas, ou si Retry-After HTTP. */
export async function respectShopifyThrottle(args: {
  throttleStatus: ShopifyThrottleStatus | null
  retryAfterSec?: number | null
  sleep?: (ms: number) => Promise<void>
}): Promise<void> {
  const sleep = args.sleep ?? sleepMs
  if (args.retryAfterSec != null && args.retryAfterSec > 0) {
    await sleep(Math.min(args.retryAfterSec * 1000, 30_000))
    return
  }
  const t = args.throttleStatus
  if (!t) return
  // Garder une marge : si < 10% disponible, attendre restore
  if (t.currentlyAvailable < Math.max(50, t.maximumAvailable * 0.1)) {
    const need = Math.max(50, t.maximumAvailable * 0.2) - t.currentlyAvailable
    const waitSec = t.restoreRate > 0 ? Math.ceil(need / t.restoreRate) : 2
    await sleep(Math.min(Math.max(waitSec, 1) * 1000, 10_000))
  }
}

export function buildOrdersSearchQuery(since: Date): string {
  // Shopify search syntax for orders
  return `updated_at:>='${since.toISOString()}'`
}

/** Sous-sélection UTM (API Admin 2026-10 : utmParameters est un objet, pas un scalaire). */
export const UTM_PARAMETERS_SELECTION = `utmParameters { source medium campaign content term }`

const ORDERS_BULK_CORE = `
        legacyResourceId
        name
        createdAt
        updatedAt
        email
        phone
        note
        currencyCode
        displayFinancialStatus
        displayFulfillmentStatus
        cancelledAt
        totalPriceSet { shopMoney { amount currencyCode } }
        totalShippingPriceSet { shopMoney { amount currencyCode } }
        paymentGatewayNames
        shippingAddress {
          firstName lastName phone city address1 address2 province
        }
        billingAddress {
          firstName lastName phone city address1 address2 province
        }
        lineItems(first: 100) {
          edges {
            node {
              id
              title
              quantity
              sku
              variant { legacyResourceId }
              product { legacyResourceId }
              originalUnitPriceSet { shopMoney { amount } }
            }
          }
        }
`

/** Requête reconcile avec UTM (customerJourneySummary). */
export const ORDERS_BULK_QUERY = `
query OrdersSince($cursor: String, $query: String!, $first: Int!) {
  orders(first: $first, after: $cursor, query: $query, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    edges {
      node {
${ORDERS_BULK_CORE}
        customerJourneySummary {
          firstVisit {
            landingPage
            ${UTM_PARAMETERS_SELECTION}
          }
        }
      }
    }
  }
}
`

/** Fallback sans UTM si le champ GraphQL échoue — l’ingest ne doit pas casser. */
export const ORDERS_BULK_QUERY_NO_UTM = `
query OrdersSince($cursor: String, $query: String!, $first: Int!) {
  orders(first: $first, after: $cursor, query: $query, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    edges {
      node {
${ORDERS_BULK_CORE}
        customerJourneySummary {
          firstVisit {
            landingPage
          }
        }
      }
    }
  }
}
`

/** Erreur GraphQL liée à utmParameters (sélection manquante / champ retiré). */
export function isUtmParametersGraphqlError(messages: string[]): boolean {
  const blob = messages.join(' | ')
  if (/utmParameters/i.test(blob)) return true
  return (
    /must have (a )?selection|Field must have selections/i.test(blob) &&
    /utm|customerJourney|firstVisit/i.test(blob)
  )
}

/**
 * Vérifie que la query documente bien une sélection sur utmParameters
 * (évite la régression « Field must have selections »).
 */
export function assertOrdersBulkQueryUtmSelections(query: string = ORDERS_BULK_QUERY): void {
  const match = query.match(/utmParameters\s*\{([^}]*)\}/i)
  if (!match) {
    throw new Error('ORDERS_BULK_QUERY: utmParameters must have a selection set')
  }
  const body = match[1]!.toLowerCase()
  for (const field of ['source', 'medium', 'campaign', 'content', 'term']) {
    if (!new RegExp(`\\b${field}\\b`).test(body)) {
      throw new Error(`ORDERS_BULK_QUERY: utmParameters missing subfield « ${field} »`)
    }
  }
}

/** Convertit un nœud GraphQL Order en payload REST-like pour mapShopifyOrder. */
export function graphqlOrderToRestLike(node: Record<string, unknown>): Record<string, unknown> {
  const money = (set: unknown) => {
    const s = set as { shopMoney?: { amount?: string; currencyCode?: string } } | null
    return s?.shopMoney?.amount ?? '0'
  }
  const shipping = (node.shippingAddress ?? node.billingAddress ?? {}) as Record<string, unknown>
  // Pas de champ customer (scope read_customers) — shipping/billing suffisent.
  const customer = {
    first_name: shipping.firstName,
    last_name: shipping.lastName,
    email: node.email,
    phone: shipping.phone ?? node.phone,
  }
  const lineEdges =
    ((node.lineItems as { edges?: Array<{ node?: Record<string, unknown> }> })?.edges ?? [])
  return {
    id: node.legacyResourceId ?? node.id,
    name: node.name,
    created_at: node.createdAt,
    updated_at: node.updatedAt,
    email: node.email,
    phone: node.phone,
    note: node.note,
    currency: (node.totalPriceSet as { shopMoney?: { currencyCode?: string } })?.shopMoney?.currencyCode
      ?? node.currencyCode
      ?? 'TND',
    total_price: money(node.totalPriceSet),
    total_shipping_price_set: node.totalShippingPriceSet,
    financial_status: String(node.displayFinancialStatus ?? '').toLowerCase(),
    fulfilment_status: String(node.displayFulfillmentStatus ?? '').toLowerCase(),
    cancelled_at: node.cancelledAt,
    payment_gateway_names: node.paymentGatewayNames ?? [],
    gateway: Array.isArray(node.paymentGatewayNames) ? node.paymentGatewayNames[0] : undefined,
    customerJourneySummary: node.customerJourneySummary,
    landing_site: (node.customerJourneySummary as { firstVisit?: { landingPage?: string } } | undefined)
      ?.firstVisit?.landingPage,
    customer,
    shipping_address: {
      first_name: shipping.firstName,
      last_name: shipping.lastName,
      phone: shipping.phone,
      city: shipping.city,
      address1: shipping.address1,
      address2: shipping.address2,
      province: shipping.province,
    },
    billing_address: node.billingAddress,
    line_items: lineEdges.map((e) => {
      const n = e.node ?? {}
      const variant = n.variant as { legacyResourceId?: string } | undefined
      const product = n.product as { legacyResourceId?: string } | undefined
      return {
        product_id: product?.legacyResourceId,
        variant_id: variant?.legacyResourceId,
        sku: n.sku,
        title: n.title,
        name: n.title,
        quantity: n.quantity,
        price: money(n.originalUnitPriceSet),
      }
    }),
  }
}

export function mapGraphqlOrdersPage(json: {
  data?: {
    orders?: {
      pageInfo?: { hasNextPage?: boolean; endCursor?: string | null }
      edges?: Array<{ node?: Record<string, unknown> }>
    }
  }
  extensions?: {
    cost?: { throttleStatus?: ShopifyThrottleStatus }
  }
}): ShopifyGraphqlOrdersPage {
  const edges = json.data?.orders?.edges ?? []
  const orders = edges.map((e) => graphqlOrderToRestLike(e.node ?? {}))
  return {
    orders,
    hasNextPage: Boolean(json.data?.orders?.pageInfo?.hasNextPage),
    endCursor: json.data?.orders?.pageInfo?.endCursor ?? null,
    throttleStatus: json.extensions?.cost?.throttleStatus ?? null,
  }
}

export function normalizeFetchedOrders(restLikeOrders: unknown[]): NormalizedOrder[] {
  return restLikeOrders.map((o) => mapShopifyOrder(o))
}
