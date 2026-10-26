import {
  assertOrdersBulkQueryUtmSelections,
  buildOrdersSearchQuery,
  graphqlOrderToRestLike,
  isUtmParametersGraphqlError,
  mapGraphqlOrdersPage,
  ORDERS_BULK_QUERY,
  ORDERS_BULK_QUERY_NO_UTM,
  reconcileSince,
  respectShopifyThrottle,
  RECONCILE_OVERLAP_MS,
} from './shopify-orders-fetch'
import { minimizeShopifyRaw } from './shopify-raw-minimize'
import { mapShopifyOrder } from './shopify-mapper'

describe('OrdersSince GraphQL document (schema 2026-10)', () => {
  it('utmParameters a une sélection source/medium/campaign/content/term', () => {
    expect(() => assertOrdersBulkQueryUtmSelections(ORDERS_BULK_QUERY)).not.toThrow()
    expect(ORDERS_BULK_QUERY).toMatch(/utmParameters\s*\{[^}]*source[^}]*medium/i)
  })

  it('fallback NO_UTM n’inclut pas utmParameters', () => {
    expect(ORDERS_BULK_QUERY_NO_UTM).not.toMatch(/utmParameters/)
    expect(ORDERS_BULK_QUERY_NO_UTM).toMatch(/customerJourneySummary/)
  })

  it('détecte les erreurs GraphQL utmParameters', () => {
    expect(
      isUtmParametersGraphqlError([
        "Field 'utmParameters' must have a selection of subfields",
      ]),
    ).toBe(true)
    expect(isUtmParametersGraphqlError(['throttle exceeded'])).toBe(false)
  })
})

describe('reconcileSince watermark', () => {
  const now = new Date('2026-10-13T18:00:00.000Z')

  it('utilise backfill 7j si pas de watermark', () => {
    const since = reconcileSince({ lastReconciledAt: null, now, backfillDays: 7 })
    expect(since.toISOString()).toBe('2026-10-06T18:00:00.000Z')
  })

  it('applique overlap 10 min sur watermark', () => {
    const last = new Date('2026-10-13T15:00:00.000Z')
    const since = reconcileSince({ lastReconciledAt: last, now })
    expect(since.getTime()).toBe(last.getTime() - RECONCILE_OVERLAP_MS)
  })
})

describe('GraphQL pagination mapping', () => {
  it('mappe une page et hasNextPage', () => {
    const page = mapGraphqlOrdersPage({
      data: {
        orders: {
          pageInfo: { hasNextPage: true, endCursor: 'c1' },
          edges: [
            {
              node: {
                legacyResourceId: '1001',
                name: '#1001',
                createdAt: '2026-10-13T10:00:00Z',
                currencyCode: 'TND',
                totalPriceSet: { shopMoney: { amount: '10.0', currencyCode: 'TND' } },
                totalShippingPriceSet: { shopMoney: { amount: '7.000', currencyCode: 'TND' } },
                lineItems: { edges: [] },
              },
            },
          ],
        },
      },
      extensions: {
        cost: {
          throttleStatus: { maximumAvailable: 1000, currentlyAvailable: 900, restoreRate: 50 },
        },
      },
    })
    expect(page.orders).toHaveLength(1)
    expect(page.hasNextPage).toBe(true)
    expect(page.endCursor).toBe('c1')
    expect(page.throttleStatus?.currentlyAvailable).toBe(900)
    const rest = graphqlOrderToRestLike(page.orders[0] as never)
    // graphqlOrderToRestLike already applied — page.orders are rest-like
    expect((page.orders[0] as { id: string }).id).toBe('1001')
    void rest
    const normalized = mapShopifyOrder(page.orders[0])
    expect(normalized.shippingFee).toBe(7)
    expect(normalized.total).toBe(10)
  })
})

describe('respectShopifyThrottle', () => {
  it('attend Retry-After', async () => {
    const sleeps: number[] = []
    await respectShopifyThrottle({
      throttleStatus: null,
      retryAfterSec: 2,
      sleep: async (ms) => {
        sleeps.push(ms)
      },
    })
    expect(sleeps[0]).toBe(2000)
  })
})

describe('downtime 120 orders reconcile (pas de cap 50)', () => {
  it('simule 2 pages GraphQL → 120 commandes uniques', async () => {
    const mkEdge = (id: number) => ({
      node: {
        legacyResourceId: String(id),
        name: `#${id}`,
        createdAt: '2026-10-13T10:00:00Z',
        updatedAt: '2026-10-13T16:00:00Z',
        currencyCode: 'TND',
        totalPriceSet: { shopMoney: { amount: '1.0', currencyCode: 'TND' } },
        paymentGatewayNames: ['Cash on Delivery (COD)'],
        displayFinancialStatus: 'PENDING',
        customer: { firstName: 'A', lastName: 'B', phone: '20123456' },
        shippingAddress: { city: 'Tunis', address1: 'x', phone: '20123456' },
        lineItems: { edges: [{ node: { title: 'Item', quantity: 1, originalUnitPriceSet: { shopMoney: { amount: '1' } } } }] },
      },
    })
    const page1 = mapGraphqlOrdersPage({
      data: {
        orders: {
          pageInfo: { hasNextPage: true, endCursor: 'p1' },
          edges: Array.from({ length: 100 }, (_, i) => mkEdge(i + 1)),
        },
      },
    })
    const page2 = mapGraphqlOrdersPage({
      data: {
        orders: {
          pageInfo: { hasNextPage: false, endCursor: null },
          edges: Array.from({ length: 20 }, (_, i) => mkEdge(i + 101)),
        },
      },
    })
    const all = [...page1.orders, ...page2.orders]
    expect(all).toHaveLength(120)
    const ids = new Set(all.map((o) => (o as { id: string }).id))
    expect(ids.size).toBe(120)
    const normalized = all.map((o) => mapShopifyOrder(o))
    expect(normalized).toHaveLength(120)
    expect(normalized[0].raw).toMatchObject({ id: '1', line_item_count: 1 })
    // raw minimisé — pas de shipping_address complet
    expect(JSON.stringify(normalized[0].raw)).not.toContain('address1')
  })
})

describe('minimizeShopifyRaw', () => {
  it('ne conserve pas le PII client', () => {
    const raw = minimizeShopifyRaw({
      id: 1,
      name: '#1',
      email: 'secret@example.com',
      shipping_address: { phone: '20', address1: 'secret' },
      line_items: [{ id: 1 }],
    })
    expect(raw).toEqual({
      id: 1,
      name: '#1',
      updated_at: null,
      financial_status: null,
      fulfilment_status: null,
      cancelled_at: null,
      line_item_count: 1,
    })
    expect(JSON.stringify(raw)).not.toContain('secret')
  })
})

describe('buildOrdersSearchQuery', () => {
  it('utilise updated_at ISO', () => {
    expect(buildOrdersSearchQuery(new Date('2026-10-13T12:00:00.000Z'))).toContain(
      "updated_at:>='2026-10-13T12:00:00.000Z'",
    )
  })
})
