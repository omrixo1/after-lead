import { formatMoneyAmount } from '@afterlead/shared'
import { useEffect, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Filter, Search } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import {
  CellAmount,
  CellDate,
  CellPrimarySecondary,
  DataTable,
  DataTableCell,
  DataTableRow,
  type StatusTone,
} from '@/components/data-table'
import { StickyTableShell, useStickyTableChrome } from '@/components/layout/StickyTableShell'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { fetchOrders, fetchOrderSources } from '@/lib/orders-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { currentAppDateLocale } from '@/lib/date-format'
import { Card, FilterSelect, FilterSelectItem, Pagination, StatusPill } from '@afterlead/ui'
import { OrderStatusIcon, orderStatusLabelKey } from '@/pages/orders/order-status-visuals'

const PAGE_SIZE = 50

const STATUS_TONE: Record<string, StatusTone> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  AWAITING_STOCK: 'caution',
  AWAITING_PARCEL: 'caution',
  PACKING: 'info',
  READY_TO_SHIP: 'caution',
  POSTPONED: 'info',
  SHIPPED: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERY_FAILED: 'critical',
  DELIVERED: 'neutral',
  CANCELLED: 'critical',
  RETURN_IN_TRANSIT: 'critical',
  RETURNED: 'critical',
  RETURN_QC: 'critical',
  LOST: 'neutral',
  PAID: 'success',
  UNREACHABLE: 'caution',
}

type EmptyKey =
  | 'orders.empty'
  | 'orders.confirmation.empty'
  | 'orders.returns.empty'
  | 'orders.manifests.empty'

type Props = {
  emptyKey: EmptyKey
  label: string
  /** OrderStatus filter (comma list); omitted = every status. */
  status?: string
  /** Sticky page header row (actions). */
  header?: ReactNode
  /** KPI strip above the table. */
  summary?: ReactNode
  /** Pill tabs at the start of the filter bar. */
  tabs?: ReactNode
  /** Compact empty state when the list has no rows; `emptyKey` is the fallback copy. */
  empty?: ReactNode
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString(currentAppDateLocale(), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export function OrdersListView({ emptyKey, label, status, header, summary, tabs, empty }: Props) {
  const { t } = useI18n()
  const govLabel = useGovernorateLabel()
  const { token } = useAuth()
  const scope = useQueryScope()
  const chrome = useStickyTableChrome()
  const [q, setQ] = useState('')
  const [qDebounced, setQDebounced] = useState('')
  const [source, setSource] = useState('')
  const [sources, setSources] = useState<string[]>([])
  const [page, setPage] = useState(0)
  const filterKey = `${status ?? ''}|${source}|${qDebounced}`
  const [pageFilterKey, setPageFilterKey] = useState(filterKey)
  if (pageFilterKey !== filterKey) {
    setPageFilterKey(filterKey)
    setPage(0)
  }

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchOrderSources(token)
      .then((res) => {
        if (!cancelled) setSources(res.sources)
      })
      .catch(() => {
        /* sources optionnelles */
      })
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    const handle = window.setTimeout(() => setQDebounced(q.trim()), 250)
    return () => window.clearTimeout(handle)
  }, [q])

  const filters = {
    status,
    source: source || undefined,
    q: qDebounced || undefined,
    page: page + 1,
    pageSize: PAGE_SIZE,
  }
  const listQ = useQuery({
    queryKey: scope ? queryKeys.orders.list(scope, filters as Record<string, unknown>) : ['orders', 'list', 'idle'],
    queryFn: () => fetchOrders(token!, filters),
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
  const items = listQ.data?.items ?? []
  const total = listQ.data?.total ?? 0
  const pageCount = Math.max(1, listQ.data?.pageCount ?? Math.ceil(total / PAGE_SIZE))
  const loading = listQ.isPending && !listQ.data
  const error = listQ.isError ? (listQ.error as Error).message : null
  const rangeFrom = total === 0 ? 0 : page * PAGE_SIZE + 1
  const rangeTo = Math.min(total, (page + 1) * PAGE_SIZE)

  const columns = [
    { id: 'ref', header: t('orders.clientRef'), width: '20%' },
    { id: 'contact', header: t('orders.contact'), width: '18%' },
    { id: 'location', header: t('orders.location'), width: '14%' },
    { id: 'status', header: t('settings.status'), width: '14%' },
    { id: 'amount', header: t('orders.amount'), width: '14%', align: 'end' as const },
    { id: 'date', header: t('orders.sortUpdated'), width: '20%' },
  ]

  return (
    <StickyTableShell header={header} contentClassName="gap-4 px-5 pb-5 pt-4">
      {summary}

      {error ? (
        <p className="rounded-xl bg-critical-soft px-3 py-2 text-body-md text-critical-strong">{error}</p>
      ) : null}

      <Card className="min-w-0 overflow-visible p-0">
        <DataTable
          bare
          density="list"
          stickyTop={chrome.stickyTop}
          stickyChromeRef={chrome.stickyChromeRef}
          stickyChromeStuck={chrome.stickyChromeStuck}
          stickyAddon={
            <div
              ref={chrome.toolbarRowRef}
              className="flex min-h-11 items-center gap-1 rounded-t-[20px] border-b border-surface-border-subtle bg-card px-2"
            >
              <div className="min-w-0 flex-1">{tabs}</div>
              <div className="ms-auto flex min-w-0 shrink items-center gap-1.5 ps-2">
                <label className="flex h-7 w-[16.25rem] min-w-[180px] shrink items-center gap-1.5 rounded-lg px-2.5 text-muted-foreground shadow-[inset_0_0_0_1px_var(--surface-border)]">
                  <Search className="size-3.5 shrink-0" />
                  <input
                    type="search"
                    name="app-search"
                    autoComplete="off"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t('orders.searchClient')}
                    aria-label={t('orders.searchClient')}
                    className="w-full min-w-0 bg-transparent text-body-md text-foreground outline-none placeholder:text-muted-foreground"
                  />
                </label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="secondary" size="sm">
                      <Filter />
                      {t('orders.filters')}
                      {source ? (
                        <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-fill px-1.5 text-body-xs font-semibold tabular-nums">
                          1
                        </span>
                      ) : null}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 gap-2 p-3">
                    <div className="text-th uppercase tracking-wide text-content-secondary">{t('orders.filters')}</div>
                    <FilterSelect
                      value={source}
                      onValueChange={(next) => setSource(next)}
                      className="w-full text-label-sm font-medium"
                      aria-label={t('orders.filterSource')}
                    >
                      <FilterSelectItem value="">{t('orders.filterAllSources')}</FilterSelectItem>
                      {sources.map((s) => (
                        <FilterSelectItem key={s} value={s}>
                          {s === 'manual' ? t('orders.source.manual') : s}
                        </FilterSelectItem>
                      ))}
                    </FilterSelect>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          }
          label={label}
          columns={columns}
          loading={loading}
          dimmed={listQ.isPlaceholderData}
          isEmpty={!loading && items.length === 0}
          empty={empty ?? t(emptyKey)}
        >
          {items.map((row) => {
            const tone = STATUS_TONE[row.status] ?? 'neutral'
            const location = govLabel(row.governorate) || row.city || '—'
            return (
              <DataTableRow key={row.id}>
                <DataTableCell>
                  <CellPrimarySecondary
                    primary={formatOrderRef(row.externalNumber, row.id)}
                    secondary={
                      row.externalChangedAt
                        ? t('ordersUi.changedOnShopSuffix', { name: row.customerName || '—' })
                        : row.customerName || '—'
                    }
                  />
                </DataTableCell>
                <DataTableCell>
                  <CellPrimarySecondary
                    primary={row.phone || '—'}
                    secondary={row.linesSummary?.title || '—'}
                  />
                </DataTableCell>
                <DataTableCell>
                  <span className="text-body-md">{location}</span>
                </DataTableCell>
                <DataTableCell>
                  <StatusPill
                    label={t(orderStatusLabelKey(row.status))}
                    tone={tone}
                    icon={<OrderStatusIcon status={row.status} />}
                  />
                </DataTableCell>
                <DataTableCell align="end">
                  <CellAmount value={formatMoneyAmount(row.total)} currency={row.currency} />
                </DataTableCell>
                <DataTableCell>
                  <CellDate label={formatDate(row.updatedAt)} title={formatDate(row.updatedAt)} />
                </DataTableCell>
              </DataTableRow>
            )
          })}
        </DataTable>
        {total > PAGE_SIZE ? (
          <Pagination
            label={t('orders.rangeOf', { from: rangeFrom, to: rangeTo, total })}
            prevLabel={t('common.previous')}
            nextLabel={t('common.next')}
            prevDisabled={page <= 0}
            nextDisabled={page >= pageCount - 1}
            onPrev={() => setPage((p) => Math.max(0, p - 1))}
            onNext={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            page={page}
            pageCount={pageCount}
            onPageChange={setPage}
          />
        ) : null}
      </Card>
    </StickyTableShell>
  )
}
