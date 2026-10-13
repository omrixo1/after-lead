import { useEffect, useState } from 'react'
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
import { fetchOrders, fetchOrderSources, type ApiOrder } from '@/lib/orders-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const STATUS_TONE: Record<string, keyof typeof statusTone> = {
  PENDING: 'amber',
  CONFIRMED: 'blue',
  READY: 'sky',
  SHIPPED: 'indigo',
  DELIVERED: 'green',
  CANCELLED: 'red',
  RETURNED: 'orange',
  PAID: 'teal',
}

type EmptyKey =
  | 'orders.empty'
  | 'orders.confirmation.empty'
  | 'orders.returns.empty'
  | 'orders.manifests.empty'

type Props = {
  title: string
  emptyKey: EmptyKey
  label: string
  /** Filtre OrderStatus Prisma ; omis = toutes. */
  status?: string
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, {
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

export function OrdersListView({ title, emptyKey, label, status }: Props) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [items, setItems] = useState<ApiOrder[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [source, setSource] = useState('')
  const [sources, setSources] = useState<string[]>([])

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
        take: 50,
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
    { id: 'ref', header: t('orders.clientRef'), width: '18%' },
    { id: 'contact', header: t('orders.contact'), width: '16%' },
    { id: 'location', header: t('orders.location'), width: '12%' },
    { id: 'status', header: t('settings.status'), width: '12%' },
    { id: 'amount', header: t('orders.amount'), width: '12%', align: 'end' as const },
    { id: 'source', header: t('orders.sourceStatus'), width: '14%' },
    { id: 'date', header: t('orders.sortUpdated'), width: '16%' },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {t('orders.shown').replace('{count}', String(total))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('orders.searchClient')}
              className="h-9 w-[220px] rounded-md border border-border bg-background pl-8 pr-3 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
          </label>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            aria-label={t('orders.filterSource')}
          >
            <option value="">{t('orders.filterAllSources')}</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                {s === 'manual' ? t('orders.source.manual') : s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto">
        <DataTable
          label={label}
          columns={columns}
          loading={loading}
          isEmpty={!loading && items.length === 0}
          empty={t(emptyKey)}
        >
          {items.map((row) => {
            const tone = STATUS_TONE[row.status] ?? 'slate'
            return (
              <DataTableRow key={row.id}>
                <DataTableCell>
                  <CellPrimarySecondary
                    primary={row.externalNumber || row.externalId || row.id.slice(0, 8)}
                    secondary={
                      row.externalChangedAt
                        ? `${row.customerName || '—'} · Modifiée sur Shopify`
                        : row.customerName || '—'
                    }
                  />
                </DataTableCell>
                <DataTableCell>
                  <CellPrimarySecondary
                    primary={row.customerPhone || '—'}
                    secondary={row.customerEmail || '—'}
                  />
                </DataTableCell>
                <DataTableCell>
                  <span className="text-[13px] text-neutral-500">{row.shippingCity || '—'}</span>
                </DataTableCell>
                <DataTableCell>
                  <span
                    className={cn(
                      'inline-flex h-[22px] items-center rounded-md px-2 text-[12px] font-medium',
                      statusTone[tone],
                    )}
                  >
                    {row.status}
                  </span>
                </DataTableCell>
                <DataTableCell align="end">
                  <CellAmount value={Number(row.total).toFixed(2)} currency={row.currency} />
                </DataTableCell>
                <DataTableCell>
                  <span className="truncate text-[13px] text-neutral-500">
                    {row.connection?.name || row.source}
                  </span>
                </DataTableCell>
                <DataTableCell>
                  <CellDate
                    label={formatDate(row.updatedAt || row.createdAt)}
                    title={row.updatedAt || row.createdAt}
                  />
                </DataTableCell>
              </DataTableRow>
            )
          })}
        </DataTable>
      </div>
    </div>
  )
}
