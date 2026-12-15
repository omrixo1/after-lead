import { useState } from 'react'
import { Badge, Button, HelpTooltip, ImageThumb, SkeletonBar, skeletonRootClass } from '@afterlead/ui'
import { TooltipProvider } from '@afterlead/ui/primitives/tooltip'

import { formatAppDateShort } from '@/lib/date-format'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'
import { splitLineTitle } from '@/lib/variant-display'
import type { PrepackWaiting } from '@/lib/wms-handout-api'
import { cn } from '@/lib/utils'

import { usePrepackWaiting } from './handout-queries'

type FormatRow = PrepackWaiting['formats'][number]

function rowLabels(f: FormatRow) {
  const split = splitLineTitle(f.productTitle || f.productName, f.variantTitle, f.sku || f.name)
  const variantLabel = split.variant || split.product
  const key = (x: string) => x.trim().toLowerCase()
  const parts: string[] = []
  if (split.product && key(split.product) !== key(variantLabel)) parts.push(split.product)
  if (f.sku?.trim()) parts.push(f.sku.trim())
  return { variantLabel, productLine: parts.join(' · ') }
}

function isStale(iso: string | null) {
  if (!iso) return false
  return Date.now() - Date.parse(iso) > 24 * 60 * 60 * 1000
}

/**
 * « À emballer »: confirmed orders waiting for a ready parcel, one compact row per product × format.
 */
export function ToPackPanel({
  warehouseId,
  onAssign,
}: {
  warehouseId: string | null
  onAssign?: (format: FormatRow) => void
}) {
  const { t } = useI18n()
  const q = usePrepackWaiting(warehouseId)
  const formats = q.data?.formats ?? []
  const [expanded, setExpanded] = useState<string | null>(null)

  if (q.isPending && !q.data) {
    // Match empty-state height (header + one body line) so swap to content does not shift.
    return (
      <section
        className={cn(skeletonRootClass, 'shrink-0 rounded-xl border border-surface-border bg-surface-2 shadow-card')}
        data-testid="to-pack-panel-skeleton"
        aria-busy="true"
        aria-label={t('wmsHandout.toPack.title')}
      >
        <header className="flex items-center gap-2 border-b border-surface-border px-3 py-2">
          <h3 className="text-body-md font-medium text-foreground">{t('wmsHandout.toPack.title')}</h3>
          <SkeletonBar width={48} />
        </header>
        <div className="px-3 py-3">
          <SkeletonBar width="72%" className="max-w-sm" />
        </div>
      </section>
    )
  }

  return (
    <TooltipProvider delayDuration={200}>
    <section
      className="shrink-0 rounded-xl border border-surface-border bg-surface-2 shadow-card"
      data-testid="to-pack-panel"
      aria-label={t('wmsHandout.toPack.title')}
    >
      <header className="flex flex-wrap items-center gap-1.5 border-b border-surface-border px-3 py-2">
        <h3 className="text-body-md font-medium text-foreground">{t('wmsHandout.toPack.title')}</h3>
        <HelpTooltip text={t('wmsHandout.toPack.subtitle')} />
      </header>

      {!formats.length ? (
        <p className="px-3 py-3 text-body-md text-muted-foreground" data-testid="to-pack-empty">
          {t('wmsHandout.toPack.empty')}
        </p>
      ) : (
        <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
          {formats.map((f) => {
            const key = f.templateId ?? f.name
            const labels = rowLabels(f)
            const stale = isStale(f.oldestConfirmedAt)
            const open = expanded === key
            const refs = f.orderRefs ?? []
            return (
              <li
                key={key}
                className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:flex-nowrap"
                data-testid="to-pack-format-row"
              >
                <ImageThumb src={f.imageUrl ?? undefined} name={labels.variantLabel} size={32} />
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-sm font-medium text-foreground">{labels.variantLabel}</p>
                  {labels.productLine ? (
                    <p className="truncate text-body-xs text-muted-foreground">{labels.productLine}</p>
                  ) : null}
                </div>
                <Badge variant="neutral" className="shrink-0">
                  {f.unitsPerBag != null ? t('wmsHandout.toPack.format.bag', { n: f.unitsPerBag }) : t('wmsHandout.mixed')}
                </Badge>
                <button
                  type="button"
                  className="shrink-0 text-start text-body-sm tabular-nums text-foreground underline-offset-2 hover:underline"
                  title={refs.map((o) => formatOrderRef(o.externalNumber, o.id)).join(' ')}
                  onClick={() => setExpanded(open ? null : key)}
                >
                  {t('wmsHandout.toPack.bagsOrders', { bags: f.bags, orders: f.orders })}
                </button>
                {f.oldestConfirmedAt ? (
                  <span
                    className={cn(
                      'shrink-0 text-body-xs',
                      stale ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground',
                    )}
                  >
                    {t('wmsHandout.toPack.oldestShort', { date: formatAppDateShort(f.oldestConfirmedAt) })}
                  </span>
                ) : null}
                <span className="w-full shrink-0 text-body-xs text-muted-foreground sm:w-auto">
                  {t('wmsHandout.toPack.stockLine', {
                    shelf: f.shelfUnits ?? 0,
                    held: f.withPackerUnits ?? 0,
                  })}
                </span>
                {onAssign && f.variantId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="ms-auto shrink-0"
                    onClick={() => onAssign(f)}
                  >
                    {t('wmsHandout.toPack.assign')}
                  </Button>
                ) : null}
                {open && refs.length ? (
                  <div className="flex w-full flex-wrap gap-1.5 ps-10">
                    {refs.map((o) => (
                      <Badge key={o.id} variant="neutral">
                        {formatOrderRef(o.externalNumber, o.id)}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </section>
    </TooltipProvider>
  )
}
