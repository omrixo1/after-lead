import { useQuery } from '@tanstack/react-query'
import { SkeletonText } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { apiFetch } from '@/lib/api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type ConsistencyIssue = {
  kind: string
  warehouseName: string
  sku: string | null
  title: string | null
  expected: number
  actual: number
}

type ConsistencyReport = {
  id: string
  tenantId: string
  tenantName: string
  reservationMode: 'SHELF' | 'PARCEL_ONLY'
  checkedAt: string
  warehouses: number
  variants: number
  mismatches: number
  byKind: Record<string, number>
  samples: ConsistencyIssue[]
}

const KIND_LABEL: Record<string, MessageKey> = {
  onHand: 'monitoring.stock.kind.onHand',
  reserved: 'monitoring.stock.kind.reserved',
  looseReservedParcel: 'monitoring.stock.kind.looseReservedParcel',
  bagUnits: 'monitoring.stock.kind.bagUnits',
  bagReserved: 'monitoring.stock.kind.bagReserved',
  bagReservedClosedOrder: 'monitoring.stock.kind.bagReservedClosedOrder',
  parcelOrderWithoutBag: 'monitoring.stock.kind.parcelOrderWithoutBag',
  staging: 'monitoring.stock.kind.staging',
  withPacker: 'monitoring.stock.kind.withPacker',
  kitLevel: 'monitoring.stock.kind.kitLevel',
  cancelledOrderReservation: 'monitoring.stock.kind.cancelledOrderReservation',
}

/** Nightly stock consistency check (read-only): latest report per workspace, mismatches first. */
export function StockConsistencyCard() {
  const { token } = useAuth()
  const { t, locale } = useI18n()
  const q = useQuery({
    queryKey: ['platform', 'inventory-consistency', token],
    enabled: Boolean(token),
    queryFn: () => apiFetch<{ items: ConsistencyReport[] }>('/platform/apps/inventory-consistency', { token }),
    refetchOnWindowFocus: false,
    retry: false,
  })
  const items = q.data?.items ?? []
  const time = (iso: string) => new Date(iso).toLocaleString(locale === 'ar' ? 'ar-TN-u-nu-latn' : locale)
  const kindLabel = (k: string) => (KIND_LABEL[k] ? t(KIND_LABEL[k]) : k)

  return (
    <section className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
      <div>
        <h2 className="text-sm font-semibold">{t('monitoring.stock.title')}</h2>
        <p className="text-[12px] text-neutral-500">{t('monitoring.stock.subtitle')}</p>
      </div>
      {q.isPending ? (
        <SkeletonText lines={3} />
      ) : q.isError ? (
        <p className="text-[12px] text-red-600 dark:text-red-400">
          {t('monitoring.stock.error', { message: q.error instanceof Error ? q.error.message : '' })}
        </p>
      ) : !items.length ? (
        <p className="text-[12px] text-neutral-500">{t('monitoring.stock.empty')}</p>
      ) : (
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {items.map((r) => (
            <li key={r.id} className="px-1 py-2 text-[13px]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">
                  {r.tenantName}{' '}
                  <span
                    className={cn(
                      'ms-1 rounded px-1.5 py-0.5 text-[11px] font-semibold',
                      r.mismatches
                        ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
                    )}
                  >
                    {r.mismatches ? t('monitoring.stock.mismatches', { n: r.mismatches }) : t('monitoring.stock.ok')}
                  </span>
                </p>
                <span className="text-[11px] text-neutral-500">
                  {t('monitoring.stock.scope', {
                    mode: r.reservationMode,
                    warehouses: r.warehouses,
                    variants: r.variants,
                    at: time(r.checkedAt),
                  })}
                </span>
              </div>
              {r.mismatches ? (
                <>
                  <p className="mt-0.5 text-[12px] text-neutral-600 dark:text-neutral-300">
                    {Object.entries(r.byKind)
                      .map(([k, n]) => `${kindLabel(k)} : ${n}`)
                      .join(' · ')}
                  </p>
                  <ul className="mt-1 space-y-0.5 text-[12px] text-neutral-500">
                    {r.samples.slice(0, 8).map((s, i) => (
                      <li key={i}>
                        {t('monitoring.stock.sample', {
                          kind: kindLabel(s.kind),
                          what: s.title || s.sku || '—',
                          warehouse: s.warehouseName,
                          expected: s.expected,
                          actual: s.actual,
                        })}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
