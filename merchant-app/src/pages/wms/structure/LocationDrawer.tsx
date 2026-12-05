import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightLeft, ClipboardCheck, Pencil, Power, Printer } from 'lucide-react'
import { structureBinFill } from '@afterlead/shared'
import { typo } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { DrawerSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useI18n } from '@/lib/i18n'
import { movementTypeLabel } from '@/lib/stock-movement-types'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchStructure, fetchStructureLocation, renameStructureLocation } from '@/lib/wms-structure-api'

import { PART_COLOR, partLabel, useExplainCode } from './code-explain'
import { rackToView } from './shelf-model'
import { ShelfFront } from './shelf-visual'
import { FillDot, PromptDialog } from './structure-ui'
import { FILL_LABEL, RACK_TYPE_META, type LabelFormat, usePrintLabels } from './structure-utils'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className={typo.tableHeader}>{title}</h3>
      {children}
    </section>
  )
}

export function LocationDrawer({
  warehouseId,
  locationId,
  canEdit,
  labelFormat,
  onClose,
  onDeactivate,
}: {
  warehouseId: string
  locationId: string | null
  canEdit: boolean
  labelFormat: LabelFormat
  onClose: () => void
  onDeactivate: (locationId: string, code: string) => void
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t, formatDate } = useI18n()
  const { print, busy: printing } = usePrintLabels()
  const [renameOpen, setRenameOpen] = useState(false)

  const detail = useQuery({
    queryKey:
      scope && locationId
        ? queryKeys.wms.location(scope, warehouseId, locationId)
        : ['wms', 'location', 'disabled'],
    queryFn: () => fetchStructureLocation(token!, warehouseId, locationId!),
    enabled: Boolean(token && scope && locationId),
  })
  const structureQ = useQuery({
    queryKey: scope ? queryKeys.wms.structure(scope, warehouseId) : ['wms', 'structure', 'disabled'],
    queryFn: () => fetchStructure(token!, warehouseId),
    enabled: Boolean(token && scope && locationId),
  })
  const explain = useExplainCode()
  const d = detail.data
  const loc = d?.location
  const fill = d ? structureBinFill(d.onHand, loc?.capacity ?? null) : 'empty'
  const rack =
    loc?.aisle && loc.rackNo != null
      ? structureQ.data?.zones
          .flatMap((z) => z.aisles)
          .find((a) => a.aisle === loc.aisle)
          ?.racks.find((r) => r.rackNo === loc.rackNo)
      : undefined
  const position = loc ? explain(loc, rack?.rackType) || null : null
  const positionParts = loc?.aisle && loc.rackNo != null
    ? ([
        ['aisle', partLabel('aisle'), loc.aisle],
        ['rack', partLabel('rack', rack?.rackType), loc.rackNo],
        ['level', partLabel('level', rack?.rackType), loc.levelNo],
        ['bin', partLabel('bin', rack?.rackType), loc.binNo],
      ] as const).filter(([, , v]) => v != null)
    : []

  return (
    <Sheet open={Boolean(locationId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        {!d || detail.isLoading ? (
          <>
            <ModalHeader className="sr-only" title={t('common.loading')} onClose={onClose} />
            <DrawerSkeleton />
          </>
        ) : (
          <>
            <ModalHeader
              className="border-b border-neutral-200 dark:border-white/[0.08]"
              title={
                <span className="font-mono text-heading-lg" title={position ?? undefined}>
                  {loc!.code}
                </span>
              }
              description={[loc!.areaName, loc!.rackType ? t(RACK_TYPE_META[loc!.rackType].label) : null]
                .filter(Boolean)
                .join(' · ')}
              onClose={onClose}
            />

            <ModalBody className="space-y-6">
              {rack ? (
                <Section title={t('wms.shelves.drawer.where')}>
                  <div className="flex items-end gap-4 rounded-xl bg-neutral-50 p-4 dark:bg-white/[0.03]">
                    <ShelfFront units={[rackToView(rack)]} size="md" highlightId={loc!.id} className="w-28 shrink-0" />
                    <p className="flex flex-wrap gap-x-2 gap-y-1 text-body-md">
                      {positionParts.map(([part, key, v]) => (
                        <span key={part} className={PART_COLOR[part]}>
                          {t(key, { v: v! })}
                        </span>
                      ))}
                    </p>
                  </div>
                </Section>
              ) : null}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: t('wms.structure.col.qty'), value: d.onHand },
                  { label: t('wms.structure.col.capacity'), value: loc!.capacity ?? '—' },
                  { label: t('wms.structure.col.products'), value: d.contents.length },
                ].map((k) => (
                  <div key={k.label} className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-white/[0.04]">
                    <p className={typo.meta}>{k.label}</p>
                    <p className="text-heading-lg tabular-nums">{k.value}</p>
                  </div>
                ))}
              </div>
              <p className="flex items-center gap-2 text-body-sm text-neutral-600 dark:text-neutral-300">
                <FillDot fill={fill} />
                {t(FILL_LABEL[fill])}
              </p>

              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="secondary">
                  <Link to={`/app/wms/move?${new URLSearchParams({ from: loc!.code })}`}>
                    <ArrowRightLeft className="size-3.5" />
                    {t('wms.structure.drawer.move')}
                  </Link>
                </Button>
                <Button asChild size="sm" variant="secondary">
                  <Link to="/app/products/inventory?tab=comptage">
                    <ClipboardCheck className="size-3.5" />
                    {t('wms.structure.drawer.count')}
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={printing}
                  onClick={() => void print([loc!.id], labelFormat, loc!.code)}
                >
                  <Printer className="size-3.5" />
                  {t('wms.structure.drawer.printLabel')}
                </Button>
                {canEdit && !loc!.isSystem ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setRenameOpen(true)}>
                      <Pencil className="size-3.5" />
                      {t('wms.structure.action.rename')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 dark:text-rose-400"
                      onClick={() => onDeactivate(loc!.id, loc!.code)}
                    >
                      <Power className="size-3.5" />
                      {t('wms.structure.action.deactivate')}
                    </Button>
                  </>
                ) : null}
              </div>

              <Section title={t('wms.structure.drawer.contents')}>
                {d.contents.length ? (
                  <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-white/[0.06] dark:border-white/10">
                    {d.contents.map((c) => (
                      <li key={c.variantId} className="flex items-center gap-3 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-heading-md">{c.title}</p>
                          <p className="truncate font-mono text-body-xs text-neutral-500">{c.sku ?? c.barcode ?? '—'}</p>
                        </div>
                        <span className="text-body-md font-semibold tabular-nums">{c.onHand}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={typo.secondary}>{t('wms.structure.drawer.empty')}</p>
                )}
              </Section>

              <Section title={t('wms.structure.drawer.fifo')}>
                {d.fifoLayers.length ? (
                  <ol className="space-y-1.5">
                    {d.fifoLayers.map((l, i) => (
                      <li
                        key={l.id}
                        className="flex items-center gap-3 rounded-lg bg-neutral-50 px-3 py-2 text-body-sm dark:bg-white/[0.04]"
                      >
                        // typography-ignore: icon/badge glyph size
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-[10px] font-semibold tabular-nums dark:bg-white/10">
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{l.sku ?? l.title}</span>
                        <span className="text-neutral-500">{formatDate(l.receivedAt)}</span>
                        <span className="w-10 text-end font-semibold tabular-nums">{l.qtyRemaining}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className={typo.secondary}>{t('wms.structure.drawer.noLayers')}</p>
                )}
              </Section>

              <Section title={t('wms.structure.drawer.movements')}>
                {d.recentMovements.length ? (
                  <ul className="space-y-2">
                    {d.recentMovements.map((m) => {
                      const incoming = m.toCode === loc!.code
                      return (
                        <li key={m.id} className="flex items-start gap-3 text-body-sm">
                          <span
                            className={cn(
                              'mt-0.5 w-10 shrink-0 text-end font-semibold tabular-nums',
                              incoming ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
                            )}
                          >
                            {incoming ? '+' : '−'}
                            {Math.abs(m.qty)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">{m.sku ?? m.title}</p>
                            <p className="truncate text-neutral-500">
                              {[movementTypeLabel(t, m.type), m.fromCode && m.toCode ? `${m.fromCode} → ${m.toCode}` : null, m.actorName]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                          <span className="shrink-0 text-neutral-500">{formatDate(m.createdAt)}</span>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className={typo.secondary}>{t('wms.structure.drawer.noMovements')}</p>
                )}
              </Section>
            </ModalBody>
          </>
        )}
      </SheetContent>

      {loc ? (
        <PromptDialog
          open={renameOpen}
          onOpenChange={setRenameOpen}
          title={t('wms.structure.rename.binTitle')}
          label={t('wms.structure.rename.code')}
          initialValue={loc.code}
          maxLength={40}
          transform={(v) => v.toUpperCase()}
          submitLabel={t('common.save')}
          onSubmit={async (code) => {
            await renameStructureLocation(token!, warehouseId, loc.id, code)
            if (scope) await qc.invalidateQueries({ queryKey: queryKeys.wms.all(scope) })
          }}
        />
      ) : null}
    </Sheet>
  )
}

