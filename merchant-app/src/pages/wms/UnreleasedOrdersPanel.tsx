import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { SkeletonBar, skeletonRootClass } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { fetchOrders } from '@/lib/orders-api'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { formatOrderRef } from '@/lib/format-order-ref'

const REASON_KEY = {
  address: 'orders.unreleased.address',
  carrier: 'orders.unreleased.carrier',
  stock: 'orders.unreleased.stock',
} as const

/** Préparation: confirmed orders not yet sent to the warehouse, with the reason. */
export function UnreleasedOrdersPanel() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const q = useQuery({
    queryKey: scope ? [...queryKeys.orders.all(scope), 'unreleased'] : ['orders', 'unreleased', 'off'],
    queryFn: () =>
      fetchOrders(token!, {
        status: 'CONFIRMED,AWAITING_STOCK,AWAITING_PARCEL',
        released: '0',
        page: 1,
        pageSize: 50,
      }),
    enabled: Boolean(token && scope),
    staleTime: 15_000,
  })
  const items = q.data?.items ?? []
  const total = q.data?.total ?? items.length
  const pending = q.isPending && !q.data

  return (
    <section className="rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-heading-md text-content">
          {t('prep.toTransmit')}
          <span className="ms-2 tabular-nums text-content-secondary">{pending ? '' : total}</span>
        </h2>
        <Link to="/app/orders?released=0" className="text-body-sm text-content-secondary underline">
          {t('orders.unreleased.chip')}
        </Link>
      </div>
      {pending ? (
        <div className={skeletonRootClass}>
          <SkeletonBar className="mt-3 h-4 w-2/3" />
          <SkeletonBar className="mt-2 h-4 w-1/2" />
        </div>
      ) : items.length === 0 ? (
        <p className="mt-2 text-body-sm text-content-secondary">{t('prep.toTransmitEmpty')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-surface-border-subtle">
          {items.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 py-2">
              <Link to={`/app/orders?order=${encodeURIComponent(o.id)}`} className="truncate text-body-md text-content">
                {formatOrderRef(o.externalNumber, o.id)} · {o.customerName}
              </Link>
              <span className="shrink-0 rounded-md bg-warning-soft px-2 py-0.5 text-body-xs text-warning-strong">
                {o.unreleasedReason ? t(REASON_KEY[o.unreleasedReason]) : t('orders.unreleased.chip')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
