import { useEffect, useState } from 'react'
import { ArrowRight, Printer, ScanLine } from 'lucide-react'

import { Button, Checkbox, Skeleton } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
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

const COUNTER_TONE: Record<CounterKey, string> = {
  toPrint: 'text-amber-600 dark:text-amber-400',
  toScan: 'text-neutral-900 dark:text-neutral-50',
  ready: 'text-emerald-600 dark:text-emerald-400',
  sent: 'text-sky-600 dark:text-sky-400',
  handed: 'text-neutral-900 dark:text-neutral-50',
}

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
      className="mb-3 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-100"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          className="size-2 shrink-0 rounded-full bg-red-600 shadow-[0_0_0_4px_rgba(251,213,213,0.9)] dark:shadow-[0_0_0_4px_rgba(127,29,29,0.5)]"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <b className="text-red-700 dark:text-red-300">
            {t(total === 1 ? 'exp.late.strip.one' : 'exp.late.strip', { count: total })}
          </b>
          <span className="text-red-800/80 dark:text-red-200/80"> · {who}</span>
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={onView}>
          {t('exp.late.view')}
        </Button>
      </div>
      {rows.length > 0 ? (
        <ul className="mt-2 space-y-1.5 border-t border-red-200/80 pt-2 dark:border-red-900/40">
          {rows.map((row) => (
            <li key={row.key} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-words font-medium text-red-900 dark:text-red-100">
                {row.name}
                <span className="font-normal text-red-800/80 dark:text-red-200/80">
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
 * Pipeline: 5 clickable tiles (today only) — count + COD + stage action.
 */
export function ExpeditionPipeline({
  values,
  cods,
  active,
  onPick,
  onPrint,
  onSend,
  reprintNote,
}: {
  values: Record<CounterKey, number | null>
  cods: Record<CounterKey, string | null>
  active: CounterKey | TodayFilterKey | null
  onPick: (key: CounterKey) => void
  onPrint?: () => void
  onSend?: () => void
  /** Shown under the À imprimer COD (e.g. « 1 à refaire (livreur changé) »). */
  reprintNote?: string | null
}) {
  const { t } = useI18n()
  const order: CounterKey[] = ['toPrint', 'toScan', 'ready', 'sent', 'handed']
  return (
    <div
      role="group"
      aria-label={t('exp.counters.label')}
      className="mb-4 grid grid-cols-2 overflow-hidden rounded-xl border border-neutral-200 bg-white sm:grid-cols-5 dark:border-neutral-800 dark:bg-neutral-900"
    >
      {order.map((key, i) => {
        const value = values[key]
        const on = active === key
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(key)}
            className={cn(
              'relative flex flex-col items-stretch gap-0.5 border-neutral-100 px-3.5 py-3 text-start transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-neutral-800 dark:hover:bg-neutral-800/60',
              i < order.length - 1 && 'border-e',
              on && 'bg-primary/10 dark:bg-primary/15',
            )}
          >
            <div className="flex items-center justify-between gap-2 text-[12px] text-neutral-500 dark:text-neutral-400">
              <span>{t(COUNTER_LABEL[key])}</span>
              {key === 'handed' ? <span className="text-emerald-600 dark:text-emerald-400">✓</span> : null}
            </div>
            {value == null ? (
              <Skeleton className="mt-1 h-7 w-10 rounded" />
            ) : (
              <div className={cn('text-2xl font-bold tabular-nums tracking-tight', value > 0 ? COUNTER_TONE[key] : 'text-neutral-400')}>
                {value}
              </div>
            )}
            <div className="text-[12px] tabular-nums text-neutral-400">{cods[key] ?? '—'}</div>
            {key === 'toPrint' && reprintNote ? (
              <p className="mt-0.5 text-[11px] font-medium leading-snug text-amber-800 dark:text-amber-200">{reprintNote}</p>
            ) : null}
            <div className="mt-2 min-h-[28px]">
              {key === 'toPrint' && onPrint && (value ?? 0) > 0 ? (
                <Button type="button" size="sm" variant="secondary" className="h-7 px-2 text-[12px]" onClick={(e) => { e.stopPropagation(); onPrint() }}>
                  {t('exp.banner.printAction')}
                </Button>
              ) : null}
              {key === 'toScan' ? (
                <span className="text-[12px] text-neutral-400">{t('exp.pipe.toScanHint')}</span>
              ) : null}
              {key === 'ready' && onSend && (value ?? 0) > 0 ? (
                <Button type="button" size="sm" className="h-7 px-2 text-[12px]" onClick={(e) => { e.stopPropagation(); onSend() }}>
                  {t('exp.group.send', { count: value ?? 0 })}
                </Button>
              ) : null}
              {key === 'sent' ? (
                <span className="text-[12px] text-neutral-400">{t('exp.pipe.sentHint')}</span>
              ) : null}
            </div>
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
    <section className="space-y-2" aria-label={group.name ?? t('scanDispatch.group.none')}>
      <header
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2',
          group.name ? 'bg-neutral-100 dark:bg-neutral-800' : 'bg-red-600 text-white',
        )}
      >
        {group.name ? <LivreurLogo carrierKey={group.items[0]?.carrier?.carrierKey ?? 'none'} size="sm" /> : null}
        <h4 className="min-w-0 truncate text-[15px] font-extrabold tracking-tight">{group.name ?? t('scanDispatch.group.none')}</h4>
        <span className="text-[13px] font-semibold tabular-nums opacity-80">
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
        <p className="px-1 text-[12px] font-semibold text-red-700 dark:text-red-300">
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
            <p className="text-sm text-neutral-500">{t('exp.drawer.print.empty')}</p>
          ) : (
            items.map((i) => (
              <div
                key={i.orderId}
                className="flex items-center gap-3 rounded-[10px] border border-neutral-200 px-3 py-2 text-[13px] dark:border-[#222227]"
              >
                <span className="font-mono font-semibold">#{cleanRef(i.ref)}</span>
                <span className="min-w-0 flex-1 truncate">{i.customerName}</span>
                <span className="text-neutral-500">{i.governorate ?? '—'}</span>
                {i.reprint ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                    {t('exp.drawer.print.redo')}
                  </span>
                ) : null}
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
    return <p className="px-1 py-6 text-center text-[13px] text-neutral-500">{t('scanDispatch.missing.empty')}</p>
  }
  const preview = items.slice(0, STATION_PREVIEW)
  const overflow = Math.max(total, items.length) > STATION_PREVIEW
  return (
    <section className={cn('scroll-mt-4 space-y-2', className)} aria-labelledby={hideHeading ? undefined : 'exp-to-scan-heading'}>
      {hideHeading ? null : (
      <h2 id="exp-to-scan-heading" className="flex items-center gap-2 text-lg font-bold tracking-tight">
        <ScanLine className="size-5" aria-hidden />
        {t('exp.toScan.title')}
        {total > 0 ? (
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[13px] font-semibold tabular-nums dark:bg-neutral-800">
            {total}
          </span>
        ) : null}
      </h2>
      )}
      {loading ? (
        <div className="space-y-1.5" aria-busy>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      ) : error ? (
        <p className="text-[13px] text-red-600">{t('scanDispatch.missing.error')}</p>
      ) : items.length === 0 ? (
        <p className="text-[13px] text-neutral-500">{t('scanDispatch.missing.empty')}</p>
      ) : (
        <>
          <ul className="space-y-1.5">
            {preview.map((m) => (
              <li
                key={m.orderId}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] dark:border-neutral-800 dark:bg-neutral-900"
              >
                <span className="font-mono font-semibold">#{cleanRef(m.ref)}</span>
                <span className="min-w-0 flex-1 truncate">{m.customerName}</span>
                <span className="text-neutral-500">{m.governorate ?? '—'}</span>
                <span className="tabular-nums">{formatMoney(m.cod, m.currency)}</span>
                {m.carrier?.name ? <span className="text-[12px] text-neutral-500">{m.carrier.name}</span> : null}
              </li>
            ))}
          </ul>
          {overflow && onSeeAll ? (
            <Button type="button" variant="ghost" size="sm" onClick={onSeeAll}>
              {t('exp.seeAll', { count: total })}
            </Button>
          ) : null}
        </>
      )}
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
            <p className="text-sm text-red-600">{t('scanDispatch.missing.error')}</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-neutral-500">{t('scanDispatch.missing.empty')}</p>
          ) : (
            items.map((m) => (
              <div
                key={m.orderId}
                className="flex items-center gap-3 rounded-[10px] border border-neutral-200 px-3 py-2 text-[13px] dark:border-[#222227]"
              >
                <span className="font-mono font-semibold">#{cleanRef(m.ref)}</span>
                <span className="min-w-0 flex-1 truncate">{m.customerName}</span>
                <span className="text-neutral-500">{m.governorate ?? '—'}</span>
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
            <p className="text-sm text-red-600">{t('scanDispatch.missing.error')}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-neutral-500">{t('ship.reprint.empty')}</p>
          ) : (
            <>
              <label className="flex items-center gap-2 text-[13px] font-medium">
                <Checkbox
                  checked={picked.size === rows.length}
                  onCheckedChange={(on) => setPicked(on === true ? new Set(rows.map((r) => r.orderId)) : new Set())}
                />
                {t('ship.reprint.selectAll')}
              </label>
              {rows.map((r) => (
                <label
                  key={r.orderId}
                  className="flex cursor-pointer items-center gap-3 rounded-[10px] border border-neutral-200 px-3 py-2 text-[13px] dark:border-[#222227]"
                >
                  <Checkbox checked={picked.has(r.orderId)} onCheckedChange={(on) => toggle(r.orderId, on === true)} />
                  <span className="font-mono font-semibold">#{cleanRef(r.ref)}</span>
                  <span className="min-w-0 flex-1 truncate">{r.customerName}</span>
                  <span className="text-neutral-500">{r.governorate ?? '—'}</span>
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
