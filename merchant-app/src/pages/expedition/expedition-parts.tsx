import { useEffect, useState } from 'react'
import { ArrowRight, Printer, ScanLine } from 'lucide-react'

import { Button, Checkbox, RollingNumber, Skeleton, useMotionEnabled } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { BrandChip } from '@/components/BrandChip'
import { CompactEmpty } from '@/components/layout/CompactEmpty'
import { DataTable, DataTableCell, DataTableRow } from '@/components/data-table'
import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import { IntigoParcelChip } from '@/components/livreur/IntigoParcelChip'
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import type { ScanMissingItem, ScanToPrint } from '@/lib/scan-dispatch-api'
import { cn } from '@/lib/utils'
import { cleanRef, type CarrierGroup } from '@/pages/orders/label-scan-view'

export type CounterKey = 'toPrint' | 'toScan' | 'ready' | 'sent' | 'handed'
export type TodayFilterKey = 'late'

const COUNTER_LABEL = {
  toPrint: 'exp.counter.toPrint',
  toScan: 'exp.counter.toScan',
  ready: 'exp.counter.ready',
  sent: 'exp.counter.sent',
  handed: 'exp.counter.handed',
} as const

/** Pipeline order for « next action » accent (first non-zero before Remis). */
export const PIPELINE_ACTION_ORDER: CounterKey[] = ['toPrint', 'toScan', 'ready', 'sent']

export type LateStripRow = {
  key: string
  name: string
  count: number
  amountLabel: string
  onHandOver: () => void
}

/** One compact late strip — summary + one Remettre per livreur (never a wall of cards). */
export function LateStrip({
  total,
  who,
  rows,
  onView,
}: {
  total: number
  who: string
  rows: LateStripRow[]
  onView: () => void
}) {
  const { t } = useI18n()
  if (total <= 0) return null
  return (
    <div
      id="exp-late-section"
      className="scroll-mt-16 rounded-xl bg-critical-soft px-3 py-2.5 text-body-md text-critical-strong"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="size-2 shrink-0 rounded-full bg-critical-strong" aria-hidden />
        <div className="min-w-0 flex-1">
          <b className="font-semibold">
            {t(total === 1 ? 'exp.late.strip.one' : 'exp.late.strip', { count: total })}
          </b>
          <span> · {who}</span>
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={onView}>
          {t('exp.late.view')}
        </Button>
      </div>
      {rows.length > 0 ? (
        <ul className="mt-2 space-y-1.5 border-t border-current/15 pt-2">
          {rows.map((row) => (
            <li key={row.key} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-words font-medium">
                {row.name}
                <span className="font-normal">
                  {' '}
                  · {row.count} · {row.amountLabel}
                </span>
              </span>
              <Button type="button" size="sm" onClick={row.onHandOver}>
                {t(row.count === 1 ? 'exp.remise.confirm.one' : 'exp.remise.confirm', {
                  count: row.count,
                })}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/**
 * Today's pipeline KPIs — Shopify 2026: 12/500 secondary label, 20/500 count,
 * amount only when > 0, muted zeros, accent ring on the next actionable stage.
 */
export function ExpeditionPipeline({
  values,
  amounts,
  active,
  onPick,
  reprintNote,
}: {
  values: Record<CounterKey, number | null>
  amounts: Record<CounterKey, number | null>
  active: CounterKey | TodayFilterKey | null
  onPick: (key: CounterKey) => void
  reprintNote?: string | null
}) {
  const { t } = useI18n()
  const motion = useMotionEnabled()
  const order: CounterKey[] = ['toPrint', 'toScan', 'ready', 'sent', 'handed']
  const loading = order.every((key) => values[key] == null)
  const nextAction =
    PIPELINE_ACTION_ORDER.find((key) => (values[key] ?? 0) > 0) ?? null
  const definitions: Partial<Record<CounterKey, string>> = {
    toScan: t('exp.pipe.toScanHint'),
    sent: t('exp.pipe.sentHint'),
    ...(reprintNote ? { toPrint: reprintNote } : {}),
  }

  return (
    <div
      role="group"
      aria-label={t('exp.counters.label')}
      className={cn(
        'flex items-stretch overflow-x-auto scroll-smooth rounded-xl bg-card p-1.5 shadow-card snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] max-md:rtl:[mask-image:linear-gradient(to_left,black_calc(100%-1.5rem),transparent)]',
      )}
    >
      {order.map((key, i) => {
        const count = values[key]
        const amount = amounts[key] ?? 0
        const zero = (count ?? 0) === 0
        const isNext = key === nextAction
        const definition = definitions[key]
        const label = t(COUNTER_LABEL[key])
        const labelEl = (
          <span
            className={cn(
              // typography-ignore: Shopify 2026 KPI label 12/500
              'text-[12px] font-medium leading-4',
              zero ? 'text-muted-foreground/60' : 'text-content-secondary',
              definition && 'cursor-help',
            )}
          >
            {label}
          </span>
        )
        return (
          <button
            key={key}
            type="button"
            onClick={() => onPick(key)}
            aria-pressed={active === key || isNext}
            className={cn(
              'flex min-w-[7.5rem] flex-1 snap-start flex-col items-start gap-0.5 rounded-[10px] px-3.5 py-2.5 text-start transition-[background-color,box-shadow]',
              motion && 'duration-[200ms] ease-[var(--motion-ease-enter)]',
              i > 0 && 'border-s border-surface-border-subtle',
              'hover:bg-surface-hover',
              (active === key || isNext) && 'bg-surface-hover',
              isNext && 'ring-1 ring-inset ring-primary/35',
            )}
          >
            {definition ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">{labelEl}</span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-64">
                  {definition}
                </TooltipContent>
              </Tooltip>
            ) : (
              labelEl
            )}
            <span
              className={cn(
                // typography-ignore: Shopify 2026 KPI value 20/500
                'text-[20px] font-medium leading-6 tracking-tight tabular-nums',
                zero ? 'text-muted-foreground/55' : 'text-foreground',
              )}
            >
              {loading || count == null ? (
                <span className="skeleton-bar inline-block h-5 w-8" aria-hidden />
              ) : (
                <RollingNumber value={count} />
              )}
            </span>
            {/* Always reserve the amount row so pipeline height stays stable when COD arrives. */}
            {loading || count == null ? (
              <span className="skeleton-bar inline-block h-3 w-12" aria-hidden />
            ) : (
              <span
                className={cn(
                  'nums',
                  'text-body-xs',
                  'leading-4',
                  !zero && amount > 0 ? 'text-content-secondary' : 'invisible',
                )}
                aria-hidden={zero || amount <= 0}
              >
                {formatMoney(amount > 0 ? amount : 0)}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** A livreur's scanned parcels: logo, name, count, COD, and its own « Envoyer N → » (no separate step). */
export function SendGroup({
  group,
  sending,
  onSend,
  children,
}: {
  group: CarrierGroup
  sending: boolean
  onSend: () => void
  children: React.ReactNode
}) {
  const { t } = useI18n()
  const ready = group.summary.ready
  const errors = group.summary.blocked
  return (
    <section aria-label={group.name ?? t('scanDispatch.group.none')}>
      <header
        className={cn(
          'flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-b border-surface-border-subtle px-3 py-1.5',
          group.name ? 'bg-surface-secondary' : 'bg-critical-soft text-critical-strong',
        )}
      >
        {group.name ? <LivreurLogo carrierKey={group.items[0]?.carrier?.carrierKey ?? 'none'} size="sm" /> : null}
        <h4 className="min-w-0 truncate text-heading-md">{group.name ?? t('scanDispatch.group.none')}</h4>
        <span className="text-body-sm tabular-nums text-content-secondary">
          {t('scanDispatch.group.meta', { count: group.count, amount: formatMoney(group.cod) })}
        </span>
        {group.name ? (
          <Button type="button" size="sm" className="ms-auto" disabled={ready === 0 || sending} onClick={onSend}>
            {t('exp.group.send', { count: ready })}
            <ArrowRight className="rtl:rotate-180" />
          </Button>
        ) : null}
      </header>
      {children}
      {errors > 0 ? (
        <p className="border-b border-surface-border-subtle px-3 py-2 text-body-sm text-critical-strong">
          {t(errors === 1 ? 'exp.group.errors.one' : 'exp.group.errors', { count: errors })}
        </p>
      ) : null}
    </section>
  )
}

/** « À imprimer » drawer: the labels still to come out of the printer. */
export function ToPrintSheet({
  open,
  onOpenChange,
  toPrint,
  busy,
  onPrint,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  toPrint: ScanToPrint | undefined
  busy: boolean
  onPrint: () => void
}) {
  const { t } = useI18n()
  const items = toPrint?.items ?? []
  const count = toPrint?.orderIds.length ?? 0
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="w-full gap-0 overflow-hidden p-0 sm:max-w-md">
        <ModalHeader
          icon={<Printer className="size-4" strokeWidth={2} />}
          title={t('exp.drawer.print.title', { count })}
          description={t('exp.counter.toPrint')}
          onClose={() => onOpenChange(false)}
        />
        <ModalBody>
          {items.length === 0 ? (
            <p className="text-body-md text-content-secondary">{t('exp.drawer.print.empty')}</p>
          ) : (
            items.map((i) => (
              <div
                key={i.orderId}
                className="flex items-center gap-3 rounded-[10px] border border-surface-border px-3 py-2 text-body-md"
              >
                <span className="font-mono font-medium">#{cleanRef(i.ref)}</span>
                <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
                  <span className="truncate">{i.customerName}</span>
                  <BrandChip boutique={i.boutique} />
                </span>
                <span className="text-content-secondary">{i.governorate ?? '—'}</span>
                {i.reprint ? (
                  <span className="rounded-full bg-caution-soft px-2 py-0.5 text-body-xs text-caution-strong">
                    {t('exp.drawer.print.redo')}
                  </span>
                ) : null}
                <IntigoParcelChip
                  carrierKey={i.carrierKey}
                  trackingNumber={i.trackingNumber}
                  shipmentLastError={i.shipmentLastError}
                  intigoPickupConfigured={i.intigoPickupConfigured}
                />
              </div>
            ))
          )}
        </ModalBody>
        <ModalFooter
          cancelLabel={t('common.cancel')}
          onCancel={() => onOpenChange(false)}
          confirmLabel={t(count === 1 ? 'ship.print.button.one' : 'ship.print.button', { count })}
          confirmDisabled={items.length === 0 || busy}
          confirmLoading={busy}
          onConfirm={onPrint}
        />
      </SheetContent>
    </Sheet>
  )
}

const STATION_PREVIEW = 10

/** Printed labels not scanned yet — inline block (not a side sheet). Cap preview + « Voir tout ». */
export function ToScanSection({
  total,
  items,
  loading,
  error,
  className,
  onSeeAll,
  hideHeading = false,
}: {
  total: number
  items: ScanMissingItem[]
  loading: boolean
  error: boolean
  className?: string
  onSeeAll?: () => void
  hideHeading?: boolean
}) {
  const { t } = useI18n()
  if (!loading && !error && total === 0) {
    return <CompactEmpty icon={ScanLine} title={t('exp.toScan.emptyTitle')} line={t('scanDispatch.missing.empty')} />
  }
  const preview = items.slice(0, STATION_PREVIEW)
  const overflow = Math.max(total, items.length) > STATION_PREVIEW
  const columns = [
    { id: 'ref', header: t('exp.parcels.col.ref'), width: '96px' },
    { id: 'customer', header: t('exp.parcels.col.customer'), width: 'auto' },
    { id: 'gov', header: t('exp.parcels.col.gov'), width: '140px' },
    { id: 'carrier', header: t('exp.col.livreur'), width: '140px' },
    { id: 'cod', header: t('exp.parcels.col.cod'), width: '120px', align: 'end' as const },
  ]
  return (
    <section className={cn('scroll-mt-16', className)} aria-labelledby={hideHeading ? undefined : 'exp-to-scan-heading'}>
      {hideHeading ? null : (
        <h2 id="exp-to-scan-heading" className="flex items-center gap-2 px-3 py-2 text-heading-md">
          <ScanLine className="size-4" aria-hidden />
          {t('exp.toScan.title')}
          {total > 0 ? (
            <span className="rounded-full bg-fill px-2 py-0.5 text-body-sm font-semibold tabular-nums">{total}</span>
          ) : null}
        </h2>
      )}
      {error ? (
        <p className="px-3 py-6 text-center text-body-md text-critical-strong">{t('scanDispatch.missing.error')}</p>
      ) : (
        <DataTable
          bare
          label={t('exp.toScan.title')}
          columns={columns}
          loading={loading}
          isEmpty={!loading && items.length === 0}
          empty={<CompactEmpty icon={ScanLine} title={t('exp.toScan.emptyTitle')} line={t('scanDispatch.missing.empty')} />}
        >
          {preview.map((m) => (
            <DataTableRow key={m.orderId}>
              <DataTableCell>
                <span className="font-mono font-medium">#{cleanRef(m.ref)}</span>
              </DataTableCell>
              <DataTableCell>
                <span className="truncate">{m.customerName}</span>
              </DataTableCell>
              <DataTableCell>
                <span className="text-content-secondary">{m.governorate ?? '—'}</span>
              </DataTableCell>
              <DataTableCell>
                <span className="truncate text-content-secondary">{m.carrier?.name ?? '—'}</span>
              </DataTableCell>
              <DataTableCell align="end">
                <span className="tabular-nums">{formatMoney(m.cod, m.currency)}</span>
              </DataTableCell>
            </DataTableRow>
          ))}
        </DataTable>
      )}
      {overflow && onSeeAll ? (
        <div className="flex justify-center border-t border-surface-border-subtle py-2">
          <Button type="button" variant="tertiary" size="sm" onClick={onSeeAll}>
            {t('exp.seeAll', { count: total })}
          </Button>
        </div>
      ) : null}
    </section>
  )
}

export function MissingSheet({
  open,
  onOpenChange,
  query,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  query: { data?: { items: ScanMissingItem[]; total: number }; isPending: boolean; isError: boolean }
}) {
  const { t } = useI18n()
  const items = query.data?.items ?? []
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="w-full gap-0 overflow-hidden p-0 sm:max-w-md">
        <ModalHeader
          icon={<ScanLine className="size-4" strokeWidth={2} />}
          title={t('exp.drawer.missing.title', { count: query.data?.total ?? 0 })}
          description={t('exp.counter.toScan')}
          onClose={() => onOpenChange(false)}
        />
        <ModalBody>
          {query.isPending ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)
          ) : query.isError ? (
            <p className="text-body-md text-critical-strong">{t('scanDispatch.missing.error')}</p>
          ) : items.length === 0 ? (
            <p className="text-body-md text-content-secondary">{t('scanDispatch.missing.empty')}</p>
          ) : (
            items.map((m) => (
              <div
                key={m.orderId}
                className="flex items-center gap-3 rounded-[10px] border border-surface-border px-3 py-2 text-body-md"
              >
                <span className="font-mono font-medium">#{cleanRef(m.ref)}</span>
                <span className="min-w-0 flex-1 truncate">{m.customerName}</span>
                <span className="text-content-secondary">{m.governorate ?? '—'}</span>
                <span className="tabular-nums">{formatMoney(m.cod)}</span>
              </div>
            ))
          )}
        </ModalBody>
      </SheetContent>
    </Sheet>
  )
}

/** « Réimprimer… »: pick printed labels to print again. */
export function ReprintDialog({
  open,
  onOpenChange,
  query,
  onPrint,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  query: { data?: { items: ScanMissingItem[]; total: number }; isPending: boolean; isError: boolean }
  onPrint: (ids: string[]) => void
}) {
  const { t } = useI18n()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!open) setPicked(new Set())
  }, [open])
  const rows = query.data?.items ?? []
  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="lg">
        <ModalHeader
          icon={<Printer className="size-4" strokeWidth={2} />}
          title={t('ship.reprint.title')}
          description={t('ship.reprint.hint')}
          onClose={() => onOpenChange(false)}
        />
        <ModalBody>
          {query.isPending ? (
            <div className="grid gap-1.5" aria-busy>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          ) : query.isError ? (
            <p className="text-body-md text-critical-strong">{t('scanDispatch.missing.error')}</p>
          ) : rows.length === 0 ? (
            <p className="text-body-md text-content-secondary">{t('ship.reprint.empty')}</p>
          ) : (
            <>
              <label className="flex items-center gap-2 text-label">
                <Checkbox
                  checked={picked.size === rows.length}
                  onCheckedChange={(on) => setPicked(on === true ? new Set(rows.map((r) => r.orderId)) : new Set())}
                />
                {t('ship.reprint.selectAll')}
              </label>
              {rows.map((r) => (
                <label
                  key={r.orderId}
                  className="flex cursor-pointer items-center gap-3 rounded-[10px] border border-surface-border px-3 py-2 text-body-md"
                >
                  <Checkbox checked={picked.has(r.orderId)} onCheckedChange={(on) => toggle(r.orderId, on === true)} />
                  <span className="font-mono font-medium">#{cleanRef(r.ref)}</span>
                  <span className="min-w-0 flex-1 truncate">{r.customerName}</span>
                  <span className="text-content-secondary">{r.governorate ?? '—'}</span>
                  <span className="tabular-nums">{formatMoney(r.cod)}</span>
                </label>
              ))}
            </>
          )}
        </ModalBody>
        <ModalFooter
          cancelLabel={t('ship.reprint.cancel')}
          onCancel={() => onOpenChange(false)}
          confirmLabel={t('ship.reprint.button', { count: picked.size })}
          confirmDisabled={picked.size === 0}
          onConfirm={() => onPrint([...picked])}
        />
      </ModalContent>
    </Modal>
  )
}
