import { describe, expect, it } from 'vitest'

import {
  idsGoneFromPage,
  listFiltersFromKey,
  listRowScope,
  removeListItem,
  rowBelongsToList,
  statusesForListFilter,
} from '@/lib/order-list-scope'
import type { OrdersListResponse } from '@/lib/orders-api'

describe('listRowScope', () => {
  it('ignores paging and sort, so the same tab keeps its placeholder', () => {
    const page1 = listRowScope({ status: 'CONFIRMED', page: 1, pageSize: 25, sortDir: 'desc' })
    const page2 = listRowScope({ status: 'CONFIRMED', page: 2, pageSize: 50, sortDir: 'asc', sort: 'createdAt' })
    expect(page2).toBe(page1)
  })

  it('differs per tab, filter and search', () => {
    const pending = listRowScope({ status: 'PENDING', page: 1 })
    expect(listRowScope({ status: 'CONFIRMED', page: 1 })).not.toBe(pending)
    expect(listRowScope({ status: 'PENDING', q: '216', page: 1 })).not.toBe(pending)
    expect(listRowScope({ status: 'PENDING', stageId: 's1', page: 1 })).not.toBe(pending)
    expect(listRowScope({ page: 1 })).not.toBe(pending)
  })

  it('treats empty values and key order as the same scope', () => {
    expect(listRowScope({ q: '', status: 'PENDING', governorate: undefined })).toBe(
      listRowScope({ status: 'PENDING' }),
    )
    expect(listRowScope({ b: '1', a: '2' })).toBe(listRowScope({ a: '2', b: '1' }))
  })
})

describe('listFiltersFromKey', () => {
  it('reads filters only from list keys', () => {
    const filters = { status: 'PENDING' }
    expect(listFiltersFromKey(['orders', 't', 'u', 'v', 'list', filters])).toBe(filters)
    expect(listFiltersFromKey(['orders', 't', 'u', 'v', 'counts', filters])).toBeNull()
  })
})

describe('rowBelongsToList', () => {
  it('rejects rows whose status is not the tab status', () => {
    expect(rowBelongsToList({ status: 'PENDING' }, { status: 'CONFIRMED' })).toBe('no')
    expect(rowBelongsToList({ status: 'CONFIRMED' }, { status: 'CONFIRMED', page: 2 })).toBe('yes')
  })

  it('maps the returns tab to both return statuses', () => {
    expect(statusesForListFilter('returns')).toEqual(['RETURN_IN_TRANSIT', 'RETURNED'])
    expect(rowBelongsToList({ status: 'RETURNED' }, { status: 'returns' })).toBe('yes')
    expect(rowBelongsToList({ status: 'DELIVERED' }, { status: 'returns' })).toBe('no')
  })

  it('is unknown when other filters decide', () => {
    expect(rowBelongsToList({ status: 'CONFIRMED' }, { status: 'CONFIRMED', q: 'ali' })).toBe('unknown')
    expect(rowBelongsToList({ status: 'AWAITING_STOCK' }, { status: 'AWAITING_STOCK', stockKind: 'all' })).toBe('yes')
    expect(rowBelongsToList({ status: 'PENDING' }, {})).toBe('yes')
  })
})

describe('removeListItem', () => {
  it('drops the row and recomputes totals', () => {
    const prev = {
      items: [{ id: 'a' }, { id: 'b' }],
      total: 26,
      page: 1,
      pageSize: 25,
      pageCount: 2,
    } as unknown as OrdersListResponse
    const next = removeListItem(prev, 0)
    expect(next.items.map((i) => i.id)).toEqual(['b'])
    expect(next.total).toBe(25)
    expect(next.pageCount).toBe(1)
  })
})

describe('idsGoneFromPage', () => {
  it('returns selected ids that left the page in fresh results', () => {
    const before = new Set(['a', 'b', 'c'])
    const fresh = new Set(['a', 'c', 'd'])
    expect(idsGoneFromPage(before, fresh, new Set(['a', 'b', 'x']))).toEqual(['b'])
  })
})
