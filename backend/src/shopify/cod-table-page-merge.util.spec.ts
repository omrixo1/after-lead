import type { CodTableShopifyOrder, ConfLite } from './cod-orders-table.util'
import {
  collectAllCodTableMergedPages,
  decodeCodTableMergeCursor,
  encodeCodTableMergeCursor,
  mergeSortedCodTableOrders,
  paginateCodTableMergedOrders,
  sortAndMergeCodTableOrders,
} from './cod-table-page-merge.util'

function row(id: number, created_at: string): CodTableShopifyOrder {
  return {
    id,
    name: `#${id}`,
    financial_status: 'pending',
    total_price: '10',
    currency: 'TND',
    created_at,
    line_items: [],
  }
}

function conf(
  orderId: string,
  status: string,
  scheduledCallAt?: Date,
): [string, ConfLite] {
  return [
    orderId,
    {
      status,
      deliveryType: null,
      notes: null,
      customerName: null,
      customerPhone: null,
      secondaryPhone: null,
      addressLine2: null,
      scheduledCallAt: scheduledCallAt ?? null,
      disqualifiedReasonSlug: null,
    },
  ]
}

const NOW = new Date('2026-05-18T12:00:00.000Z')

describe('decodeCodTableMergeCursor', () => {
  it('decodes v2 offset cursor', () => {
    const enc = encodeCodTableMergeCursor({ v: 2, offset: 25 })!
    expect(decodeCodTableMergeCursor(enc)).toEqual({ v: 2, offset: 25 })
  })

  it('returns null for legacy UO-only cursor', () => {
    const legacy = Buffer.from(
      JSON.stringify({
        firstSeenAt: '2026-05-18T10:00:00.000Z',
        id: 'uo-1',
      }),
      'utf8',
    ).toString('base64url')
    expect(decodeCodTableMergeCursor(legacy)).toBeNull()
  })
})

describe('paginateCodTableMergedOrders — regression UO-only', () => {
  const universal = [
    row(3, '2026-05-18T10:00:00.000Z'),
    row(2, '2026-05-17T10:00:00.000Z'),
    row(1, '2026-05-16T10:00:00.000Z'),
  ]

  it('returns full sorted universal page when no manual orders', () => {
    const r = paginateCodTableMergedOrders({
      manualOrders: [],
      universalOrders: universal,
      confByOrderId: new Map(),
      perPage: 25,
      cursor: null,
      now: NOW,
    })
    expect(r.pageOrders.map((o) => o.id)).toEqual([3, 2, 1])
    expect(r.hasMore).toBe(false)
    expect(r.nextCursor).toBeNull()
  })

  it('paginates universal-only with exact page size', () => {
    const r1 = paginateCodTableMergedOrders({
      manualOrders: [],
      universalOrders: universal,
      confByOrderId: new Map(),
      perPage: 2,
      cursor: null,
      now: NOW,
    })
    expect(r1.pageOrders.map((o) => o.id)).toEqual([3, 2])
    expect(r1.hasMore).toBe(true)
    expect(r1.nextCursor).toEqual({ v: 2, offset: 2 })

    const r2 = paginateCodTableMergedOrders({
      manualOrders: [],
      universalOrders: universal,
      confByOrderId: new Map(),
      perPage: 2,
      cursor: r1.nextCursor,
      now: NOW,
    })
    expect(r2.pageOrders.map((o) => o.id)).toEqual([1])
    expect(r2.hasMore).toBe(false)
  })
})

describe('paginateCodTableMergedOrders — manual-only', () => {
  it('sorts manual rows by created_at desc', () => {
    const manual = [row(-2, '2026-05-10'), row(-1, '2026-05-20')]
    const r = paginateCodTableMergedOrders({
      manualOrders: manual,
      universalOrders: [],
      confByOrderId: new Map(),
      perPage: 10,
      cursor: null,
      now: NOW,
    })
    expect(r.pageOrders.map((o) => o.id)).toEqual([-1, -2])
  })
})

describe('paginateCodTableMergedOrders — mixed interleave', () => {
  const manual = [row(-1, '2026-05-19T10:00:00.000Z')]
  const universal = [
    row(100, '2026-05-18T10:00:00.000Z'),
    row(50, '2026-05-17T10:00:00.000Z'),
  ]

  it('interleaves by sort key (newer manual before older universal)', () => {
    const merged = sortAndMergeCodTableOrders(manual, universal, new Map(), NOW)
    expect(merged.map((o) => o.id)).toEqual([-1, 100, 50])
  })

  it('respects perPage on mixed dataset', () => {
    const r = paginateCodTableMergedOrders({
      manualOrders: manual,
      universalOrders: universal,
      confByOrderId: new Map(),
      perPage: 2,
      cursor: null,
      now: NOW,
    })
    expect(r.pageOrders.map((o) => o.id)).toEqual([-1, 100])
    expect(r.hasMore).toBe(true)
  })
})

describe('pagination invariants — no duplicate, no skip', () => {
  const manual = [
    row(-3, '2026-05-20T08:00:00.000Z'),
    row(-1, '2026-05-18T15:00:00.000Z'),
  ]
  const universal = [
    row(10, '2026-05-19T12:00:00.000Z'),
    row(20, '2026-05-18T09:00:00.000Z'),
    row(30, '2026-05-16T12:00:00.000Z'),
  ]
  const confMap = new Map([
    conf('-1', 'callback_scheduled', new Date('2026-05-18T14:00:00.000Z')),
  ])

  it('walking all pages equals full merged sorted set', () => {
    const expected = sortAndMergeCodTableOrders(
      manual,
      universal,
      confMap,
      NOW,
    ).map((o) => o.id)
    const pages = collectAllCodTableMergedPages({
      manualOrders: manual,
      universalOrders: universal,
      confByOrderId: confMap,
      perPage: 2,
      now: NOW,
    })
    const walked = pages.flat().map((o) => o.id)
    expect(walked).toEqual(expected)
    expect(new Set(walked).size).toBe(walked.length)
  })

  it('each page has exact perPage except possibly the last', () => {
    const pages = collectAllCodTableMergedPages({
      manualOrders: manual,
      universalOrders: universal,
      confByOrderId: confMap,
      perPage: 2,
      now: NOW,
    })
    for (let i = 0; i < pages.length - 1; i++) {
      expect(pages[i]).toHaveLength(2)
    }
    const total = pages.reduce((n, p) => n + p.length, 0)
    expect(total).toBe(5)
  })
})

describe('pagination — new manual order between fetches', () => {
  it('does not duplicate rows already served when a new manual appears', () => {
    const universal = [row(1, '2026-05-15')]
    const confMap = new Map<string, ConfLite>()

    const page1 = paginateCodTableMergedOrders({
      manualOrders: [],
      universalOrders: universal,
      confByOrderId: confMap,
      perPage: 1,
      cursor: null,
      now: NOW,
    })
    expect(page1.pageOrders.map((o) => o.id)).toEqual([1])

    const page2 = paginateCodTableMergedOrders({
      manualOrders: [row(-99, '2026-05-20')],
      universalOrders: universal,
      confByOrderId: confMap,
      perPage: 1,
      cursor: page1.nextCursor,
      now: NOW,
    })
    expect(page2.pageOrders.map((o) => o.id)).toEqual([-99])
    expect(page1.pageOrders[0]!.id).not.toBe(page2.pageOrders[0]!.id)
  })
})

describe('mergeSortedCodTableOrders', () => {
  it('merges two pre-sorted streams', () => {
    const left = [row(-1, '2026-06-01'), row(-2, '2026-05-01')]
    const right = [row(10, '2026-05-20'), row(5, '2026-05-10')]
    const merged = mergeSortedCodTableOrders(left, right, new Map(), NOW)
    expect(merged.map((o) => o.id)).toEqual([-1, 10, 5, -2])
  })
})
