import { Badge } from '@afterlead/ui'
import { PackagePlus } from 'lucide-react'

import { formatAppDateTime } from '@/lib/date-format'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'

import { usePrepackWaiting } from './handout-queries'

const MAX_ORDERS = 8

/**
 * « Colis à préparer »: confirmed orders waiting for a ready parcel (« Confirmer sans colis prêt » ON, or a bag taken
 * back by an edit), grouped by bag format with the loose stock a packer can draw on. Packers declare the parcels from a
 * dotation; each declared parcel goes to the oldest waiting order automatically. Hidden when nothing is waiting.
 */
export function ToPackPanel({ warehouseId }: { warehouseId: string | null }) {
  const { t } = useI18n()
  const q = usePrepackWaiting(warehouseId)
  const orders = q.data?.orders ?? []
  const formats = q.data?.formats ?? []
  if (!orders.length) return null
  const shown = orders.slice(0, MAX_ORDERS)

  return (
    <section
      className="shrink-0 rounded-xl border border-surface-border bg-surface-2 shadow-card"
      data-testid="to-pack-panel"
      aria-label={t('wmsHandout.toPack.title')}
    >
      <header className="flex flex-wrap items-center gap-2 border-b border-surface-border px-3 py-2">
        <PackagePlus className="size-4 text-warning-strong" aria-hidden />
        <h3 className="text-body-md font-medium text-foreground">{t('wmsHandout.toPack.title')}</h3>
        <Badge variant="warning">
          {t(orders.length === 1 ? 'wmsHandout.toPack.count.one' : 'wmsHandout.toPack.count.other', { n: orders.length })}
        </Badge>
        <p className="w-full text-body-sm text-muted-foreground sm:ms-auto sm:w-auto">{t('wmsHandout.toPack.subtitle')}</p>
      </header>
      {formats.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
              <tr>
                <th className="px-3 py-1.5 text-start font-medium">{t('wmsHandout.toPack.col.format')}</th>
                <th className="px-3 py-1.5 text-end font-medium">{t('wmsHandout.toPack.col.bags')}</th>
                <th className="px-3 py-1.5 text-end font-medium">{t('wmsHandout.toPack.col.orders')}</th>
                <th className="px-3 py-1.5 text-start font-medium">{t('wmsHandout.toPack.col.oldest')}</th>
                <th className="px-3 py-1.5 text-start font-medium">{t('wmsHandout.toPack.col.loose')}</th>
              </tr>
            </thead>
            <tbody>
              {formats.map((f) => (
                <tr key={f.templateId ?? f.name} className="border-t border-neutral-100 dark:border-white/[0.06]">
                  <td className="px-3 py-1.5 font-medium">{f.name}</td>
                  <td className="px-3 py-1.5 text-end tabular-nums">{f.bags}</td>
                  <td className="px-3 py-1.5 text-end tabular-nums">{f.orders}</td>
                  <td className="px-3 py-1.5 tabular-nums text-muted-foreground">
                    {f.oldestConfirmedAt ? formatAppDateTime(f.oldestConfirmedAt) : '—'}
                  </td>
                  <td className="px-3 py-1.5">
                    {f.looseUnits == null ? (
                      <span className="text-neutral-400">—</span>
                    ) : f.looseUnits <= 0 ? (
                      <span className="text-warning-strong">{t('wmsHandout.toPack.loose.none')}</span>
                    ) : (
                      <span className="tabular-nums">
                        {t('wmsHandout.toPack.loose.units', { n: f.looseUnits })}
                        {f.packable != null ? (
                          <span className="ms-1.5 text-muted-foreground">{t('wmsHandout.toPack.loose.packable', { n: f.packable })}</span>
                        ) : null}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <footer className="flex flex-wrap items-center gap-1.5 border-t border-surface-border px-3 py-2">
        {shown.map((o) => (
          <Badge key={o.id} variant="neutral" title={formatAppDateTime(o.confirmedAt)}>
            {formatOrderRef(o.externalNumber, o.id)}
          </Badge>
        ))}
        {orders.length > shown.length ? (
          <span className="text-body-sm text-muted-foreground">{t('wmsHandout.toPack.moreOrders', { n: orders.length - shown.length })}</span>
        ) : null}
        <p className="w-full text-body-sm text-muted-foreground">{t('wmsHandout.toPack.hint')}</p>
      </footer>
    </section>
  )
}
