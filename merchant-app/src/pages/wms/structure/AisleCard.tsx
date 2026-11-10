import { useEffect, useMemo, useRef } from 'react'
import { motion } from 'motion/react'
import { ChevronDown, Layers, Pencil, Plus, Power, Printer } from 'lucide-react'
import { MOTION_TRANSITION, useMotionEnabled } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { DropdownMenuItem, DropdownMenuSeparator, RowActions } from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { DeactivateScope, StructureAisle, StructureRack } from '@/lib/wms-structure-api'

import { useExplainCode } from './code-explain'
import { aisleToViews, FILL_BOX, FILL_BOX_HOVER } from './shelf-model'
import { ShelfFront } from './shelf-visual'
import { FILL_BAR, RACK_TYPE_META } from './structure-utils'

export type AisleAction =
  | { type: 'addShelves'; aisle: string }
  | { type: 'addLevelAisle'; aisle: string; bins: number }
  | { type: 'addLevel'; aisle: string; rackNo: number; bins: number }
  | { type: 'addBins'; aisle: string; rackNo: number; levelNo: number }
  | { type: 'renameAisle'; aisle: string }
  | { type: 'deactivate'; scope: DeactivateScope; label: string }
  | { type: 'print'; ids: string[]; name: string }
  | { type: 'openBin'; locationId: string }

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Places on the highest level — the default for a new level. */
function topLevelBins(rack: StructureRack | undefined) {
  if (!rack?.levels.length) return 1
  return rack.levels.reduce((m, l) => (l.levelNo > m.levelNo ? l : m)).bins.length || 1
}

/** Short burst of dots around the aisle letter after creation. */
function Celebrate() {
  const enabled = useMotionEnabled()
  if (!enabled) return null
  const colors = ['bg-primary', 'bg-emerald-400', 'bg-sky-400', 'bg-amber-400', 'bg-violet-400']
  return (
    <span className="pointer-events-none absolute inset-0" aria-hidden>
      {Array.from({ length: 12 }, (_, i) => {
        const angle = (i / 12) * Math.PI * 2
        return (
          <motion.span
            key={i}
            className={cn('absolute left-1/2 top-1/2 size-1.5 rounded-full', colors[i % colors.length])}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(angle) * 44, y: Math.sin(angle) * 44, opacity: 0, scale: 0.4 }}
            transition={{ duration: 0.9, ease: 'easeOut', delay: 0.15 }}
          />
        )
      })}
    </span>
  )
}

function UnitDetail({
  aisle,
  rack,
  canEdit,
  onAction,
}: {
  aisle: string
  rack: StructureRack
  canEdit: boolean
  onAction: (a: AisleAction) => void
}) {
  const { t } = useI18n()
  const explain = useExplainCode()
  const unitLabel = t('wms.structure.tree.rack', { rack: pad2(rack.rackNo) })
  const levels = [...rack.levels].sort((a, b) => b.levelNo - a.levelNo)
  const topBins = topLevelBins(rack)
  const TypeIcon = RACK_TYPE_META[rack.rackType].icon

  return (
    <div className="flex min-w-[220px] max-w-[420px] flex-1 flex-col rounded-xl border border-neutral-200 bg-white p-3 dark:border-white/[0.08] dark:bg-neutral-900">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
          <TypeIcon className="size-3.5 text-sky-500" />
          {unitLabel}
        </span>
        <RowActions label={unitLabel}>
          {canEdit ? (
            <DropdownMenuItem onSelect={() => onAction({ type: 'addLevel', aisle, rackNo: rack.rackNo, bins: topBins })}>
              <Plus className="size-3.5" />
              {t('wms.structure.action.addLevel')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() =>
              onAction({
                type: 'print',
                ids: rack.levels.flatMap((l) => l.bins.map((b) => b.locationId)),
                name: `${aisle}-${pad2(rack.rackNo)}`,
              })
            }
          >
            <Printer className="size-3.5" />
            {t('wms.structure.action.printLabels', { n: rack.stats.bins })}
          </DropdownMenuItem>
          {canEdit ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-rose-600 focus:text-rose-700 dark:text-rose-400"
                onSelect={() =>
                  onAction({ type: 'deactivate', scope: { aisle, rackNo: rack.rackNo }, label: `${t('wms.structure.tree.aisle', { aisle })} · ${unitLabel}` })
                }
              >
                <Power className="size-3.5" />
                {t('wms.structure.action.deactivate')}
              </DropdownMenuItem>
            </>
          ) : null}
        </RowActions>
      </div>
      <div className="flex flex-col border-x-4 border-t-2 border-neutral-300 dark:border-neutral-600">
        {levels.map((level) => (
          <div
            key={level.levelNo}
            className="group/level flex items-stretch gap-1.5 border-b-4 border-neutral-300 px-1.5 pb-1.5 pt-2 dark:border-neutral-600"
          >
            <div className="flex w-14 shrink-0 flex-col justify-center">
              <span className="text-[11px] font-semibold text-violet-600 dark:text-violet-300">
                {t('wms.structure.tree.level', { n: level.levelNo })}
              </span>
              {canEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => onAction({ type: 'addBins', aisle, rackNo: rack.rackNo, levelNo: level.levelNo })}
                  className="size-5 text-neutral-400 opacity-0 transition-opacity hover:text-primary focus-visible:opacity-100 group-hover/level:opacity-100"
                  aria-label={t('wms.structure.action.addBins')}
                  title={t('wms.structure.action.addBins')}
                >
                  <Plus className="size-3" />
                </Button>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap gap-1">
              {[...level.bins]
                .sort((a, b) => a.binNo - b.binNo)
                .map((bin) => (
                  <Button
                    key={bin.locationId}
                    type="button"
                    variant="ghost"
                    onClick={() => onAction({ type: 'openBin', locationId: bin.locationId })}
                    title={`${bin.code} — ${explain({ aisle, rackNo: rack.rackNo, levelNo: level.levelNo, binNo: bin.binNo }, rack.rackType)}`}
                    className={cn(
                      'h-11 min-w-10 flex-1 basis-10 flex-col gap-0 rounded-md px-0 text-[11px] leading-3 hover:-translate-y-0.5 hover:shadow-md',
                      FILL_BOX[bin.fill],
                      FILL_BOX_HOVER[bin.fill],
                      bin.fill === 'empty' ? 'text-neutral-500 hover:text-neutral-700' : 'text-neutral-900 hover:text-neutral-900',
                    )}
                  >
                    <span className="font-semibold tabular-nums">{pad2(bin.binNo)}</span>
                    {bin.onHand > 0 ? <span className="text-[10px] tabular-nums opacity-80">{bin.onHand}</span> : null}
                  </Button>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function AisleCard({
  aisle,
  areaId,
  expanded,
  highlight,
  canEdit,
  onToggle,
  onAction,
}: {
  aisle: StructureAisle
  areaId: string | null
  expanded: boolean
  highlight: boolean
  canEdit: boolean
  onToggle: () => void
  onAction: (a: AisleAction) => void
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLDivElement>(null)
  const views = useMemo(() => aisleToViews(aisle), [aisle])
  const label = t('wms.structure.tree.aisle', { aisle: aisle.aisle })
  const racks = [...aisle.racks].sort((a, b) => a.rackNo - b.rackNo)
  const topBins = topLevelBins(racks[0])
  const ids = racks.flatMap((r) => r.levels.flatMap((l) => l.bins.map((b) => b.locationId)))

  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlight])

  return (
    <motion.div
      ref={ref}
      layout
      transition={MOTION_TRANSITION.slow}
      className={cn(
        'rounded-2xl overflow-hidden border bg-white transition-shadow duration-300 dark:bg-neutral-900',
        expanded ? 'col-span-full' : '',
        highlight
          ? 'border-primary shadow-[0_0_0_4px_rgba(252,90,49,0.15)]'
          : 'border-neutral-200 hover:shadow-md dark:border-white/[0.08]',
      )}
    >
      <div className="flex items-stretch gap-4 p-4">
        <Button
          type="button"
          variant="ghost"
          onClick={onToggle}
          aria-expanded={expanded}
          className="h-auto min-w-0 flex-1 justify-start gap-4 whitespace-normal p-0 text-start font-normal hover:bg-transparent aria-expanded:bg-transparent active:not-aria-[haspopup]:scale-100 dark:hover:bg-transparent dark:aria-expanded:bg-transparent"
        >
          <span className="relative flex size-16 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-[34px] font-bold leading-none text-primary">
            {aisle.aisle}
            {highlight ? <Celebrate /> : null}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-2.5">
            <ShelfFront units={views} size="sm" maxUnits={expanded ? 16 : 8} className="h-full max-w-[360px]" />
            <span className="text-[13px] text-neutral-600 dark:text-neutral-300">
              {t('wms.shelves.aisle.counts', {
                units: aisle.racks.length,
                places: aisle.stats.bins,
                percent: aisle.stats.percent,
              })}
            </span>
            <span className="h-1.5 w-full max-w-[360px] overflow-hidden rounded-full bg-neutral-100 dark:bg-white/[0.08]">
              <span
                className={cn('block h-full rounded-full transition-[width] duration-500 ease-out', FILL_BAR[aisle.stats.fill])}
                style={{ width: `${aisle.stats.fill === 'empty' ? 0 : Math.max(4, aisle.stats.percent)}%` }}
              />
            </span>
          </span>
        </Button>
        <div className="flex shrink-0 flex-col items-end justify-between">
          <RowActions label={label}>
            {canEdit ? (
              <>
                <DropdownMenuItem onSelect={() => onAction({ type: 'addShelves', aisle: aisle.aisle })}>
                  <Plus className="size-3.5" />
                  {t('wms.shelves.add')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onAction({ type: 'addLevelAisle', aisle: aisle.aisle, bins: topBins })}>
                  <Layers className="size-3.5" />
                  {t('wms.structure.action.addLevel')}
                </DropdownMenuItem>
              </>
            ) : null}
            <DropdownMenuItem onSelect={() => onAction({ type: 'print', ids, name: `aisle-${aisle.aisle}` })}>
              <Printer className="size-3.5" />
              {t('wms.structure.action.printLabels', { n: ids.length })}
            </DropdownMenuItem>
            {canEdit ? (
              <>
                <DropdownMenuItem onSelect={() => onAction({ type: 'renameAisle', aisle: aisle.aisle })}>
                  <Pencil className="size-3.5" />
                  {t('wms.structure.action.rename')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-rose-600 focus:text-rose-700 dark:text-rose-400"
                  onSelect={() =>
                    onAction({ type: 'deactivate', scope: { areaId: areaId ?? undefined, aisle: aisle.aisle }, label })
                  }
                >
                  <Power className="size-3.5" />
                  {t('wms.structure.action.deactivate')}
                </DropdownMenuItem>
              </>
            ) : null}
          </RowActions>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onToggle}
            aria-label={expanded ? t('wms.shelves.aisle.collapse') : t('wms.shelves.aisle.expand')}
            className="text-neutral-400"
          >
            <ChevronDown className={cn('size-4 transition-transform duration-200', expanded && 'rotate-180')} />
          </Button>
        </div>
      </div>

      <Collapsible open={expanded}>
        <CollapsibleContent>
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={MOTION_TRANSITION.base}
            className="flex gap-3 overflow-x-auto border-t border-neutral-100 bg-neutral-50/70 p-4 dark:border-white/[0.06] dark:bg-white/[0.02]"
          >
            {racks.map((rack) => (
              <UnitDetail key={rack.rackNo} aisle={aisle.aisle} rack={rack} canEdit={canEdit} onAction={onAction} />
            ))}
          </motion.div>
        </CollapsibleContent>
      </Collapsible>
    </motion.div>
  )
}
