import { formatMoneyAmount } from '@afterlead/shared'
import { useEffect, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import {
  CellAmount,
  CellDate,
  CellPrimarySecondary,
  DataTable,
  DataTableCell,
  DataTableRow,
  statusTone,
} from '@/components/data-table'
import { StickyTableShell, useStickyTableChrome } from '@/components/layout/StickyTableShell'
import { fetchOrders, fetchOrderSources, type OrderListItem } from '@/lib/orders-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { cn } from '@/lib/utils'
import { currentAppDateLocale } from '@/lib/date-format'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'
import { orderStatusLabelKey } from '@/pages/orders/order-status-visuals'

/** §4 status mapping — keep in sync with LIFECYCLE_SOFT_TONE. */
const STATUS_TONE: Record<string, keyof typeof statusTone> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  AWAITING_STOCK: 'caution',
  AWAITING_PARCEL: 'caution',
  PACKING: 'caution',
  READY_TO_SHIP: 'caution',
  POSTPONED: 'warning',
  SHIPPED: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERY_FAILED: 'critical',
  DELIVERED: 'neutral',
  CANCELLED: 'critical',
  RETURN_IN_TRANSIT: 'critical',
  RETURNED: 'critical',
  PAID: 'success',
  UNREACHABLE: 'caution',
}

type EmptyKey =
  | 'orders.empty'
  | 'orders.confirmation.empty'
  | 'orders.returns.empty'
  | 'orders.manifests.empty'

function returnsCountLabel(
  count: number,
  t: (key: 'orders.returns.count.zero' | 'orders.returns.count.one' | 'orders.returns.count.other', vars?: Record<string, number>) => string,
) {
  if (count === 0) return t('orders.returns.count.zero')
  if (count === 1) return t('orders.returns.count.one')
  return t('orders.returns.count.other', { count })
}

type Props = {
  title: string
  emptyKey: EmptyKey
  label: string
  /** Filtre OrderStatus Prisma ; omis = toutes. */
  status?: string
  headerActions?: ReactNode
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

export function OrdersListView({ title, emptyKey, label, status, headerActions }: Props) {
  const { t } = useI18n()
  const govLabel = useGovernorateLabel()
  const { token } = useAuth()
  const chrome = useStickyTableChrome()
  const [items, setItems] = useState<OrderListItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [source, setSource] = useState('')
  const [sources, setSources] = useState<string[]>([])

  const countSubtitle =
    status === 'RETURNED' ? returnsCountLabel(total, t) : t('orders.shown').replace('{count}', String(total))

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
    if (!token) return
    let cancelled = false
    setLoading(true)
    setError(null)
    const handle = window.setTimeout(() => {
      fetchOrders(token, {
        status,
        source: source || undefined,
        q: q.trim() || undefined,
        pageSize: 50,
      })
        .then((res) => {
          if (cancelled) return
          setItems(res.items)
          setTotal(res.total)
        })
        .catch((err: Error) => {
          if (!cancelled) setError(err.message)
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 200)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [token, status, source, q])

  const columns = [
    { id: 'ref', header: t('orders.clientRef'), width: '20%' },
    { id: 'contact', header: t('orders.contact'), width: '18%' },
    { id: 'location', header: t('orders.location'), width: '14%' },
    { id: 'status', header: t('settings.status'), width: '14%' },
    { id: 'amount', header: t('orders.amount'), width: '14%', align: 'end' as const },
    { id: 'date', header: t('orders.sortUpdated'), width: '20%' },
  ]

  return (
    <StickyTableShell contentClassName="gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-end gap-3">
          <div>
            <h1 className="text-xl font-medium tracking-tight text-foreground">{title}</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">{countSubtitle}</p>
          </div>
          {headerActions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{headerActions}</div> : null}
        </div>
      </div>

      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="min-w-0 overflow-visible rounded-xl border border-surface-border bg-card shadow-card">
        <DataTable
          bare
          stickyTop={chrome.stickyTop}
          stickyChromeRef={chrome.stickyChromeRef}
          stickyChromeStuck={chrome.stickyChromeStuck}
          stickyAddon={
            <div
              ref={chrome.toolbarRowRef}
              className="flex flex-wrap items-center gap-2 border-b border-surface-border-subtle bg-card px-3 py-2.5"
            >
              <label className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t('orders.searchClient')}
                  className="h-9 w-[220px] rounded-md border border-border bg-background pl-8 pr-3 text-sm outline-none focus:ring-1 focus:ring-ring"
                />
              </label>
              <FilterSelect
                value={source}
                onValueChange={(next) => setSource(next)}
                className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                aria-label={t('orders.filterSource')}
              >
                <FilterSelectItem value="">{t('orders.filterAllSources')}</FilterSelectItem>
                {sources.map((s) => (
                  <FilterSelectItem key={s} value={s}>
                    {s === 'manual' ? t('orders.source.manual') : s}
                  </FilterSelectItem>
                ))}
              </FilterSelect>
            </div>
          }
          label={label}
          columns={columns}
          loading={loading}
          isEmpty={!loading && items.length === 0}
          empty={t(emptyKey)}
        >
          {items.map((row) => {
            const tone = STATUS_TONE[row.status] ?? 'slate'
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
                  <span
                    className={cn(
                      'inline-flex rounded-md px-1.5 py-0.5 text-body-xs',
                      statusTone[tone],
                    )}
                  >
                    {t(orderStatusLabelKey(row.status))}
                  </span>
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
      </div>
    </StickyTableShell>
  )
}
