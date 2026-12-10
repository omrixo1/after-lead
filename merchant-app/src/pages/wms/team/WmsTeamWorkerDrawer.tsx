import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { PackageCheck, ScanLine } from 'lucide-react'
import { Avatar, StatusBadge } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { DrawerSkeleton } from '@/components/skeletons/page-skeletons'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { formatAppTime } from '@/lib/date-format'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchWmsTeamWorker, type WmsTeamFilters } from '@/lib/wms-team-api'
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
                <table className="w-full text-body-md">
                  <thead className="text-body-xs uppercase tracking-[0.04em] text-neutral-500">
                    <tr>
                      <th className="py-1 text-start font-medium">{t('wmsTeam.handout.col.product')}</th>
                      <th className="py-1 text-start font-medium">{t('wmsTeam.drawer.location')}</th>
                      <th className="py-1 text-end font-medium">{t('wmsTeam.drawer.qty')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.products.map((p) => (
                      <tr key={`${p.variantId}-${p.location}`} className="border-t border-neutral-100 dark:border-white/[0.06]">
                        <td className="py-1.5">
                          <div className="font-medium">{productLabel(p.product, p.variant)}</div>
                          <div className="text-body-xs text-neutral-500">
                            {p.sku ? `${p.sku} · ` : ''}
                            {t('wmsTeam.drawer.orderCount', { n: p.orders })}
                          </div>
                        </td>
                        <td className="py-1.5 font-mono text-body-sm">{p.location ?? '—'}</td>
                        <td className="py-1.5 text-end font-semibold tabular-nums">{p.qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
                <table className="w-full text-body-md">
                  <thead className="text-body-xs uppercase tracking-[0.04em] text-neutral-500">
                    <tr>
                      <th className="py-1 text-start font-medium">{t('wmsTeam.drawer.order')}</th>
                      <th className="py-1 text-start font-medium">{t('wmsTeam.drawer.status')}</th>
                      <th className="py-1 text-end font-medium">{t('wmsTeam.drawer.picked')}</th>
                      <th className="py-1 text-end font-medium">{t('wmsTeam.drawer.packed')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.orders.map((o) => (
                      <tr key={o.orderId} className="border-t border-neutral-100 dark:border-white/[0.06]">
                        <td className="py-1.5">
                          <OrderLink id={o.orderId} externalNumber={o.externalNumber} />
                        </td>
                        <td className="py-1.5 text-body-sm">{t(`workflow.status.${o.status}` as MessageKey)}</td>
                        <td className={cn('py-1.5 text-end tabular-nums', o.picked == null && 'text-neutral-400')}>
                          {o.picked ?? '—'}
                        </td>
                        <td className={cn('py-1.5 text-end tabular-nums', o.packed == null && 'text-neutral-400')}>
                          {o.packed ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
          </ModalBody>
        )}
      </SheetContent>
    </Sheet>
  )
}
