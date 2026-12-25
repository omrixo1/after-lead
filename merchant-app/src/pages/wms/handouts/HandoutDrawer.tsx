import { useMemo, type ReactNode } from 'react'
import { ClipboardCheck, Plus, Printer } from 'lucide-react'
import { Avatar, Button, ImageThumb, StatusBadge } from '@afterlead/ui'

import { DrawerSkeleton } from '@/components/skeletons/page-skeletons'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { formatAppDateTime, formatAppTime } from '@/lib/date-format'
import { usePageLocationDetail } from '@/components/layout/page-location-detail'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { movementDisplayKindLabel } from '@/lib/stock-movement-types'
import type { MovementDisplayKind } from '@/lib/inventory-api'
import { displayProductTitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'
import type { HandoutDetail, HandoutLine } from '@/lib/wms-handout-api'

import { closeNoteText } from './handout-finish'
import { declaredDiffersFromPlan, declaredText, planText } from './handout-plan'
import { printHandoutSlip } from './handout-print'
import { useHandoutDetail } from './handout-queries'
import { useLocationsOff } from './use-return-locations'
import { bagKindLabel } from './handout-utils'

const COLS: { key: MessageKey; value: (l: HandoutLine) => number }[] = [
  { key: 'wmsHandout.col.taken', value: (l) => l.taken },
  { key: 'wmsHandout.col.prepacked', value: (l) => l.prepacked },
  { key: 'wmsHandout.col.returnedGood', value: (l) => l.returnedGood },
  { key: 'wmsHandout.col.returnedDamaged', value: (l) => l.returnedDamaged },
  { key: 'wmsHandout.drawer.lostCol', value: (l) => l.lost },
]

type LineRow = HandoutLine & { rowId: string }

function HandoutLinesTable({
  h,
  isOpen,
  gap,
}: {
  h: HandoutDetail
  isOpen: boolean
  gap: number
}) {
  const { t } = useI18n()

  const rows = useMemo((): LineRow[] => {
    const lines = h.lines.map((l) => ({ ...l, rowId: l.id }))
    const totalRow: LineRow = {
      id: '__total__',
      rowId: '__total__',
      variantId: '',
      taken: h.totals.taken,
      prepacked: h.totals.prepacked,
      returnedGood: h.totals.returnedGood,
      returnedDamaged: h.totals.returnedDamaged,
      held: h.totals.held,
      lost: h.totals.lost,
      plan: [],
      declared: [],
      packAs: null,
      variant: null,
    }
    return [...lines, totalRow]
  }, [h])

  const columns = useMemo((): Array<DataTableColumn<LineRow>> => {
    const cols: Array<DataTableColumn<LineRow>> = [
      {
        id: 'product',
        header: t('wmsHandout.col.product'),
        primary: true,
        hasSubtitle: true,
        secondary: false,
        cell: (l) =>
          l.rowId === '__total__' ? (
            <span className="font-medium">{t('wmsHandout.total')}</span>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <ImageThumb src={l.variant?.imageUrl ?? undefined} name={l.variant?.title ?? ''} size={28} />
              <div className="min-w-0">
                <p className="truncate font-medium">{displayProductTitle(l.variant?.productTitle, l.variant?.variantTitle ?? l.variant?.title, l.variantId)}</p>
                {l.variant?.sku ? (
                  <p className="truncate text-body-xs text-content-secondary">{l.variant.sku}</p>
                ) : null}
                {!isOpen && (l.declared ?? []).length > 0 ? (
                  <p
                    className="truncate text-body-xs font-medium text-sky-700 dark:text-sky-300"
                    title={
                      (l.plan ?? []).length > 0 && declaredDiffersFromPlan(l)
                        ? t('wmsHandout.line.plannedTip', { plan: planText(t, l) })
                        : undefined
                    }
                  >
                    {declaredText(t, l)}
                  </p>
                ) : (l.plan ?? []).length > 0 ? (
                  <p className="truncate text-body-xs font-medium text-sky-700 dark:text-sky-300">{planText(t, l)}</p>
                ) : l.packAs != null ? (
                  <p className="truncate text-body-xs font-medium text-sky-700 dark:text-sky-300">
                    {t('wmsHandout.line.packAs', { kind: bagKindLabel(t, l.packAs) ?? '' })}
                  </p>
                ) : null}
              </div>
            </div>
          ),
      },
    ]
    for (const c of COLS) {
      cols.push({
        id: c.key,
        header: t(c.key),
        align: 'end',
        secondary: true,
        cell: (l) => {
          const v = c.value(l)
          return <span className={cn(!v && l.rowId !== '__total__' && 'text-content-secondary')}>{v}</span>
        },
      })
    }
    cols.push({
      id: 'gap',
      header: t('wmsHandout.col.gap'),
      align: 'end',
      secondary: true,
      cell: (l) => (
        <GapCell
          n={l.rowId === '__total__' ? (isOpen ? h.totals.held : gap) : isOpen ? l.held : l.held + l.lost}
          open={isOpen}
          name={h.worker.name}
        />
      ),
    })
    return cols
  }, [t, h, isOpen, gap])

  return (
    <div className="px-5 pb-4">
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(l) => l.rowId}
        pageSize={100}
        emptyTitle={t('wmsHandout.drawer.empty')}
        aria-label={t('wmsHandout.col.product')}
      />
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-surface-border px-5 py-4">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {children}
    </section>
  )
}

/**
 * Écart. While the dotation is open, units still with the packer are normal: neutral « 10 chez Ahmed ».
 * Red « Manquant N » only once closed (sorti ≠ en colis + retour bon + endommagé).
 */
export function GapCell({ n, className, open = false, name = '' }: { n: number; className?: string; open?: boolean; name?: string }) {
  const { t } = useI18n()
  if (open) {
    return n > 0 ? (
      <span className={cn('text-neutral-500 tabular-nums dark:text-neutral-400', className)}>
        {t('wmsHandout.gap.with', { n, name })}
      </span>
    ) : (
      <span className={cn('text-neutral-400 tabular-nums', className)}>0</span>
    )
  }
  return n > 0 ? (
    <span className={cn('font-semibold text-red-600 tabular-nums dark:text-red-400', className)}>
      {t('wmsHandout.missing', { n })}
    </span>
  ) : (
    <span className={cn('text-neutral-400 tabular-nums', className)}>0</span>
  )
}

/** One handout: live reconciliation per product, declared parcels, damaged returns and the actions. */
export function HandoutDrawer({
  handoutId,
  onClose,
  onTopUp,
  onRetour,
}: {
  handoutId: string | null
  onClose: () => void
  onTopUp: (h: HandoutDetail) => void
  onRetour: (h: HandoutDetail) => void
}) {
  const { t, locale } = useI18n()
  const q = useHandoutDetail(handoutId)
  const h = q.data?.id === handoutId ? q.data : undefined
  const gap = h ? h.totals.held + h.totals.lost : 0
  const isOpen = h?.status === 'OPEN'
  const locationsOff = useLocationsOff()
  usePageLocationDetail(
    h?.code ? t('products.movements.ref.handout', { id: h.code }) : h ? h.worker.name : null,
  )

  return (
    <Sheet open={Boolean(handoutId)} onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="right" showCloseButton={false} className="w-full gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[720px]">
        <ModalHeader
          title={
            <span className="flex min-w-0 items-center gap-2">
              {h ? <Avatar name={h.worker.name} size="sm" /> : null}
              <span className="truncate">
                {h
                  ? [h.code ? t('products.movements.ref.handout', { id: h.code }) : null, h.worker.name]
                      .filter(Boolean)
                      .join(' · ')
                  : t('common.loading')}
              </span>
              {h ? (
                <StatusBadge
                  tone={isOpen ? 'info' : 'success'}
                  progress={isOpen ? 'partial' : 'complete'}
                >
                  {t(`wmsHandout.status.${h.status}`)}
                </StatusBadge>
              ) : null}
            </span>
          }
          description={
            h
              ? [
                  h.warehouse.name,
                  `${h.shiftDate} · ${t(`wmsHandout.shift.${h.shift}`)}`,
                  locationsOff
                    ? t('wmsHandout.drawer.with', { name: h.worker.name })
                    : t('wmsHandout.drawer.location', { code: h.location.code }),
                ].join(' · ')
              : undefined
          }
          onClose={onClose}
        />
        <ModalBody className="block px-0 py-0">
        {!h ? (
          <DrawerSkeleton />
        ) : (
          <>
            <div className="flex flex-wrap gap-2 px-5 pb-3">
              {isOpen ? (
                <>
                  <Button size="sm" variant="secondary" onClick={() => onTopUp(h)}>
                    <Plus className="size-4" />
                    {t('wmsHandout.action.add')}
                  </Button>
                  <Button size="sm" onClick={() => onRetour(h)} disabled={h.totals.held <= 0}>
                    <ClipboardCheck className="size-4" />
                    {t('wmsHandout.packers.retour')}
                  </Button>
                </>
              ) : null}
              <Button size="sm" variant="ghost" className="ms-auto" onClick={() => void printHandoutSlip(t, h, locale, !locationsOff)}>
                <Printer className="size-4" />
                {t('wmsHandout.action.print')}
              </Button>
            </div>

            <div className="mx-5 mb-3 grid grid-cols-3 gap-2 sm:grid-cols-6" data-testid="handout-kpis">
              {(
                [
                  ['wmsHandout.col.taken', h.totals.taken],
                  ['wmsHandout.col.parcelsMade', h.totals.prepacked],
                  ['wmsHandout.col.returnedGood', h.totals.returnedGood],
                  ['wmsHandout.col.returnedDamaged', h.totals.returnedDamaged],
                  ['wmsHandout.drawer.lostCol', h.totals.lost],
                  ['wmsHandout.col.gap', isOpen ? h.totals.held : h.totals.lost],
                ] as const
              ).map(([key, value]) => (
                <div key={key} className="rounded-lg border border-surface-border bg-surface-2 px-2 py-1.5">
                  <p className="truncate text-body-xs text-muted-foreground">{t(key)}</p>
                  <p
                    className={cn(
                      'text-body-md font-medium tabular-nums',
                      key === 'wmsHandout.col.gap' && !isOpen && value !== 0 && 'text-red-600 dark:text-red-400',
                    )}
                  >
                    {value}
                  </p>
                </div>
              ))}
            </div>

            <div
              className={cn(
                'mx-5 mb-3 rounded-lg border px-3 py-2 text-sm',
                isOpen && h.totals.held > 0
                  ? 'border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-white/10 dark:bg-white/5 dark:text-neutral-200'
                  : gap > 0
                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200',
              )}
            >
              <p className="font-medium">
                {h.totals.held > 0
                  ? t('wmsHandout.drawer.stillHeld', { n: h.totals.held, name: h.worker.name })
                  : h.totals.lost > 0
                    ? t('wmsHandout.drawer.lost', { n: h.totals.lost })
                    : t('wmsHandout.drawer.reconciled')}
              </p>
              <p className="text-xs opacity-80">{t('wmsHandout.drawer.formula')}</p>
            </div>

            <p className="px-5 pb-1 text-xs font-medium text-content-secondary">{t('wmsHandout.handed.title')}</p>
            <HandoutLinesTable h={h} isOpen={isOpen} gap={gap} />

            {(h.packPlanMixed ?? []).length > 0 ? (
              <Section title={t('wmsHandout.assemble.title')}>
                <ul className="space-y-1 text-sm" data-testid="handout-assemble">
                  {(h.packPlanMixed ?? []).map((m) => (
                    <li key={m.templateId} className="font-medium">
                      {t('wmsHandout.drawer.assembleDone', {
                        done: m.done ?? 0,
                        planned: m.parcels,
                        name: m.name,
                      })}
                      {' · '}
                      {t('wmsHandout.assemble.line', {
                        n: m.parcels,
                        name: m.name,
                        composition: m.lines.map((l) => `${l.qty} ${displayProductTitle(l.title, null, l.title)}`).join(' + '),
                      })}
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            {h.batches.length > 0 ? (
              <Section title={t('wmsHandout.drawer.batches')}>
                <ul className="space-y-1 text-sm">
                  {h.batches.map((b) => (
                    <li key={b.id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {t('wmsHandout.drawer.batch', { parcels: b.parcels, name: b.template.name })}
                      </span>
                      <span className="tabular-nums text-xs text-neutral-500">{formatAppTime(b.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            <Section title={t('wmsHandout.drawer.movements')}>
              {(h.movements ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('wmsHandout.drawer.movementsEmpty')}</p>
              ) : (
                <ul className="space-y-1 text-sm" data-testid="handout-movements">
                  {(h.movements ?? []).map((m) => (
                    <li key={m.id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate">
                        {movementDisplayKindLabel(t, (m.displayKind ?? 'OTHER') as MovementDisplayKind)}
                        {' · '}
                        {displayProductTitle(m.productTitle, m.variantTitle, m.sku || m.id)}
                      </span>
                      <span className="tabular-nums text-xs text-neutral-500">{m.qty}</span>
                      <span className="tabular-nums text-xs text-neutral-500">{formatAppDateTime(m.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            {h.damages.length > 0 ? (
              <Section title={t('wmsHandout.drawer.damages')}>
                <ul className="space-y-2 text-sm">
                  {h.damages.map((d) => (
                    <li key={d.id} className="flex items-start gap-2">
                      {d.photoUrl ? (
                        <a href={d.photoUrl} target="_blank" rel="noreferrer" title={t('wmsHandout.drawer.photo')}>
                          <img src={d.photoUrl} alt={t('wmsHandout.drawer.photo')} className="size-12 rounded-md object-cover" />
                        </a>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          <span className="tabular-nums">{d.qty}</span> × {displayProductTitle(d.variant?.title, null, d.variantId)}
                        </p>
                        <p className="text-xs text-neutral-500">
                          {d.reasonCode ? t(`wmsHandout.reason.${d.reasonCode}` as MessageKey) : null}
                          {d.note ? ` · ${d.note}` : null}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            <Section title={t('wmsHandout.col.opened')}>
              <p className="text-xs text-neutral-600 dark:text-neutral-300">
                {t('wmsHandout.drawer.openedBy', { name: h.openedBy ?? '—', time: formatAppTime(h.openedAt) })}
              </p>
              {h.closedAt ? (
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  {t('wmsHandout.drawer.closedBy', { name: h.closedBy ?? '—', time: formatAppTime(h.closedAt) })}
                </p>
              ) : null}
              {h.closeNote ? (
                <p className="mt-1 rounded-md bg-neutral-50 px-2 py-1 text-xs dark:bg-white/5">
                  <span className="font-medium">{t('wmsHandout.drawer.closeNote')}</span> — {closeNoteText(t, h.closeNote)}
                </p>
              ) : null}
            </Section>
          </>
        )}
        </ModalBody>
      </SheetContent>
    </Sheet>
  )
}
