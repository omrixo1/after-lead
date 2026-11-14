import type { OrderListItem, OrderStatusApi, OrdersListResponse, OrdersQuery } from '@/lib/orders-api'

/** Keys that only page or reorder the same set of rows. */
const PAGING_KEYS = new Set(['page', 'pageSize', 'sort', 'sortDir'])

function isSet(v: unknown) {
  return v !== undefined && v !== null && v !== ''
}

/**
 * Identity of the rows a list query can return: tab (status / stage / stock kind) + filters + search.
 * Two queries with the same scope differ only by page or sort order.
 */
export function listRowScope(filters: object): string {
  const entries = Object.entries(filters)
    .filter(([k, v]) => !PAGING_KEYS.has(k) && isSet(v))
    .sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify(entries)
}

/** Filters of an `orders.list` query key (`[..., 'list', filters]`), or null for other order keys. */
export function listFiltersFromKey(key: readonly unknown[]): OrdersQuery | null {
  if (key[key.length - 2] !== 'list') return null
  const filters = key[key.length - 1]
  return filters && typeof filters === 'object' ? (filters as OrdersQuery) : null
}

/** Statuses accepted by a list's status filter; null = any status. */
export function statusesForListFilter(status: string | undefined): OrderStatusApi[] | null {
  if (!status) return null
  if (status === 'returns') return ['RETURN_IN_TRANSIT', 'RETURNED']
  return [status as OrderStatusApi]
}

/**
 * Whether a row belongs in a list. `unknown` when filters other than the status decide
 * (search, stage, stock kind…): the list must be refetched rather than patched.
 */
export function rowBelongsToList(
  row: Pick<OrderListItem, 'status'>,
  filters: OrdersQuery,
): 'yes' | 'no' | 'unknown' {
  const statuses = statusesForListFilter(filters.status)
  if (statuses && !statuses.includes(row.status)) return 'no'
  const narrowed = Object.entries(filters).some(
    ([k, v]) => !PAGING_KEYS.has(k) && k !== 'status' && isSet(v) && !(k === 'stockKind' && v === 'all'),
  )
  return narrowed ? 'unknown' : 'yes'
}

export function removeListItem(prev: OrdersListResponse, index: number): OrdersListResponse {
  const items = prev.items.slice()
  items.splice(index, 1)
  const total = Math.max(0, prev.total - 1)
  return { ...prev, items, total, pageCount: Math.max(1, Math.ceil(total / prev.pageSize)) }
}

/** Selected ids that were on this page in the previous fresh result but are gone from the new one. */
export function idsGoneFromPage(previousPageIds: ReadonlySet<string>, freshIds: ReadonlySet<string>, selected: ReadonlySet<string>) {
  const gone: string[] = []
  for (const id of selected) {
    if (previousPageIds.has(id) && !freshIds.has(id)) gone.push(id)
  }
  return gone
}
