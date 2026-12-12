import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { PackageCheck, ScanLine } from 'lucide-react'
import { Avatar, StatusBadge } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { DrawerSkeleton } from '@/components/skeletons/page-skeletons'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { formatAppTime } from '@/lib/date-format'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchWmsTeamWorker, type WmsTeamFilters, type WmsTeamWorkerDetail } from '@/lib/wms-team-api'
import { formatDuration, formatRange, productLabel } from '@/lib/wms-team-export'

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="border-t border-surface-border px-5 py-4">
      <h3 className="mb-2 flex items-center gap-2 text-heading-md">
        {title}
        {count != null ? <span className="text-body-sm font-normal text-neutral-500">{count}</span> : null}
      </h3>
      {children}
    </section>
  )
}

function Empty() {
  const { t } = useI18n()
  return <p className="text-body-sm text-neutral-500">{t('wmsTeam.drawer.empty')}</p>
}

function WorkerProductsTable({ products }: { products: WmsTeamWorkerDetail['products'] }) {
  const { t } = useI18n()
  const columns = useMemo((): Array<DataTableColumn<(typeof products)[number]>> => {
    return [
      {
        id: 'product',
        header: t('wmsTeam.handout.col.product'),
        primary: true,
        hasSubtitle: true,
        secondary: false,
        cell: (p) => (
          <span className="flex min-w-0 flex-col">
            <span className="font-medium">{productLabel(p.product, p.variant)}</span>
            <span className="text-body-xs text-content-secondary">
              {p.sku ? `${p.sku} · ` : ''}
              {t('wmsTeam.drawer.orderCount', { n: p.orders })}
            </span>
          </span>
        ),
      },
      {
        id: 'location',
        header: t('wmsTeam.drawer.location'),
        secondary: true,
        cell: (p) => <span className="font-mono text-body-sm">{p.location ?? '—'}</span>,
      },
      {
        id: 'qty',
        header: t('wmsTeam.drawer.qty'),
        align: 'end',
        secondary: true,
        cell: (p) => <span className="font-semibold">{p.qty}</span>,
      },
    ]
  }, [t])
  return (
    <DataTable
      rows={products}
      columns={columns}
      rowKey={(p) => `${p.variantId}-${p.location ?? ''}`}
      pageSize={50}
      className="border-0 shadow-none"
      aria-label={t('wmsTeam.drawer.products')}
    />
  )
}

function WorkerOrdersTable({ orders }: { orders: WmsTeamWorkerDetail['orders'] }) {
  const { t } = useI18n()
  const columns = useMemo((): Array<DataTableColumn<(typeof orders)[number]>> => {
    return [
      {
        id: 'order',
        header: t('wmsTeam.drawer.order'),
        primary: true,
        secondary: false,
        cell: (o) => <OrderLink id={o.orderId} externalNumber={o.externalNumber} />,
      },
      {
        id: 'status',
        header: t('wmsTeam.drawer.status'),
        secondary: true,
        cell: (o) => t(`workflow.status.${o.status}` as MessageKey),
      },
      {
        id: 'picked',
        header: t('wmsTeam.drawer.picked'),
        align: 'end',
        secondary: true,
        cell: (o) => (
          <span className={cn(o.picked == null && 'text-content-secondary')}>{o.picked ?? '—'}</span>
        ),
      },
      {
        id: 'packed',
        header: t('wmsTeam.drawer.packed'),
        align: 'end',
        secondary: true,
        cell: (o) => (
          <span className={cn(o.packed == null && 'text-content-secondary')}>{o.packed ?? '—'}</span>
        ),
      },
    ]
  }, [t])
  return (
    <DataTable
      rows={orders}
      columns={columns}
      rowKey={(o) => o.orderId}
      pageSize={50}
      className="border-0 shadow-none"
      aria-label={t('wmsTeam.drawer.orders')}
    />
  )
}

function OrderLink({ id, externalNumber }: { id: string | null; externalNumber: string | null }) {
  if (!id) return <span>—</span>
  return (
    <Link to={`/app/orders?order=${encodeURIComponent(id)}`} className="font-medium tabular-nums hover:underline">
      {formatOrderRef(externalNumber, id)}
    </Link>
  )
}

export function WmsTeamWorkerDrawer({
  userId,
  name,
  filters,
  onClose,
  summary,
}: {
  userId: string | null
  name: string
  filters: WmsTeamFilters
  onClose: () => void
  /** Extra board columns kept out of the ≤10 table. */
  summary?: {
    itemsPicked: number
    notFound: number
    ordersFromParcels: number
    ordersPackedNormal: number
    handoutReturned: number
    handoutDamaged: number
    handoutMissing: number
    avgPickMs: number | null
    avgPackMs: number | null
    idleMs: number
  } | null
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const detailFilters = { ...filters, userId: undefined }
  const q = useQuery({
    queryKey:
      scope && userId
        ? queryKeys.orders.wmsTeamWorker(scope, userId, detailFilters)
        : ['orders', 'wmsTeam', 'worker', 'disabled'],
    queryFn: () => fetchWmsTeamWorker(token!, userId!, detailFilters),
    enabled: Boolean(token && scope && userId),
    staleTime: 30_000,
  })
  const d = q.data

  return (
    <Sheet open={Boolean(userId)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="flex w-full flex-col gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[640px]"
      >
        <ModalHeader
          title={
            <span className="flex items-center gap-2">
              <Avatar name={name || '?'} size="sm" />
              {name}
            </span>
          }
          description={d ? formatRange(t, d.range) : undefined}
          onClose={onClose}
        />
        {!d ? (
          <DrawerSkeleton />
        ) : (
          <ModalBody className="block gap-0 overflow-y-auto px-0 py-0">
            {summary ? (
              <Section title={t('wmsTeam.drawer.stats')}>
                <dl className="grid grid-cols-2 gap-2 text-body-md sm:grid-cols-3">
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.itemsPicked')}</dt>
                    <dd className="tabular-nums font-medium">{summary.itemsPicked}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.notFound')}</dt>
                    <dd className="tabular-nums font-medium">{summary.notFound}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.ordersFromParcels')}</dt>
                    <dd className="tabular-nums font-medium">{summary.ordersFromParcels}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.ordersPackedNormal')}</dt>
                    <dd className="tabular-nums font-medium">{summary.ordersPackedNormal}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.handoutReturned')}</dt>
                    <dd className="tabular-nums font-medium">{summary.handoutReturned}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.handoutDamaged')}</dt>
                    <dd className="tabular-nums font-medium">{summary.handoutDamaged}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.handoutMissing')}</dt>
                    <dd className="tabular-nums font-medium">{summary.handoutMissing}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.avgPick')}</dt>
                    <dd className="tabular-nums font-medium">{formatDuration(t, summary.avgPickMs)}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.avgPack')}</dt>
                    <dd className="tabular-nums font-medium">{formatDuration(t, summary.avgPackMs)}</dd>
                  </div>
                  <div>
                    <dt className="text-body-xs text-neutral-500">{t('wmsTeam.col.idle')}</dt>
                    <dd className="tabular-nums font-medium">
                      {summary.idleMs > 0 ? formatDuration(t, summary.idleMs) : '—'}
                    </dd>
                  </div>
                </dl>
              </Section>
            ) : null}
            <Section title={t('wmsTeam.drawer.timeline')} count={d.timeline.length}>
              {d.timeline.length === 0 ? (
                <Empty />
              ) : (
                <ol className="space-y-1">
                  {d.timeline.map((e, i) => (
                    <li
                      key={`${e.kind}-${e.orderId}-${i}`}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-body-md odd:bg-neutral-50 dark:odd:bg-white/[0.03]"
                    >
                      {e.kind === 'pick' ? (
                        <ScanLine className="size-4 shrink-0 text-sky-600" aria-hidden />
                      ) : (
                        <PackageCheck className="size-4 shrink-0 text-emerald-600" aria-hidden />
                      )}
                      <span className="hidden w-24 shrink-0 text-body-sm text-neutral-500 sm:inline">
                        {t(`wmsTeam.drawer.kind.${e.kind}`)}
                      </span>
                      <span className="shrink-0">
                        <OrderLink id={e.orderId} externalNumber={e.externalNumber} />
                      </span>
                      <span className="ms-auto whitespace-nowrap tabular-nums text-neutral-500">
                        {formatAppTime(e.startAt)} – {formatAppTime(e.endAt)}
                      </span>
                      <span className="w-14 shrink-0 whitespace-nowrap text-end tabular-nums">{formatDuration(t, e.durationMs)}</span>
                      <span className="w-14 shrink-0 whitespace-nowrap text-end text-body-sm tabular-nums text-neutral-500">
                        {t('wmsTeam.drawer.items', { n: e.items })}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Section>

            <Section title={t('wmsTeam.drawer.products')} count={d.products.length}>
              {d.products.length === 0 ? (
                <Empty />
              ) : (
                <WorkerProductsTable products={d.products} />
              )}
            </Section>

            <Section title={t('wmsTeam.drawer.issues')} count={d.issues.length}>
              {d.issues.length === 0 ? (
                <Empty />
              ) : (
                <ul className="space-y-1.5">
                  {d.issues.map((i, idx) => (
                    <li key={`${i.orderId}-${idx}`} className="rounded-lg border border-surface-border px-3 py-2 text-body-md">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={i.reason === 'DAMAGED' ? 'red' : 'amber'}>
                          {t(`wmsTeam.reason.${i.reason}` as MessageKey)}
                        </StatusBadge>
                        <span className="font-medium">{productLabel(i.product, i.variant)}</span>
                        <span className="tabular-nums">× {i.qty}</span>
                        <span className="ms-auto text-body-sm text-neutral-500">
                          {t(`wmsTeam.drawer.stage.${i.stage}`)} · {formatAppTime(i.at)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-body-sm text-neutral-500">
                        <OrderLink id={i.orderId} externalNumber={i.externalNumber} />
                        {i.note ? <span>· {i.note}</span> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title={t('wmsTeam.drawer.orders')} count={d.orders.length}>
              {d.orders.length === 0 ? (
                <Empty />
              ) : (
                <WorkerOrdersTable orders={d.orders} />
              )}
            </Section>
          </ModalBody>
        )}
      </SheetContent>
    </Sheet>
  )
}
