import { useState, type ReactNode } from 'react'
import { ChevronRight, Pencil, Plus, Power, Printer } from 'lucide-react'
import { SurfaceCard, typo } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { DropdownMenuItem, DropdownMenuSeparator, RowActions } from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  structureScopeLocationIds,
  type DeactivateScope,
  type StructureRowStats,
  type WarehouseStructure,
} from '@/lib/wms-structure-api'

import { FillBar, FillDot } from './structure-ui'
import { FILL_LABEL, RACK_TYPE_META } from './structure-utils'

export type TreeAction =
  | { type: 'renameZone'; areaId: string; name: string }
  | { type: 'addRacks'; areaId: string | null; aisle: string }
  | { type: 'renameAisle'; aisle: string }
  | { type: 'addLevel'; aisle: string; rackNo: number; bins: number }
  | { type: 'addBins'; aisle: string; rackNo: number; levelNo: number }
  | { type: 'deactivate'; scope: DeactivateScope; label: string }
  | { type: 'print'; ids: string[]; name: string }
  | { type: 'openBin'; locationId: string }

const pad2 = (n: number) => String(n).padStart(2, '0')

function Row({
  depth,
  open,
  onToggle,
  title,
  badge,
  meta,
  stats,
  actions,
}: {
  depth: number
  open?: boolean
  onToggle?: () => void
  title: ReactNode
  badge?: ReactNode
  meta: string
  stats: StructureRowStats
  actions?: ReactNode
}) {
  return (
    <div
      className={cn(
        'group grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-neutral-100 py-2 pe-2 transition-colors last:border-b-0 hover:bg-neutral-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03] sm:grid-cols-[minmax(0,1fr)_220px_150px_36px]',
      )}
      style={{ paddingInlineStart: 12 + depth * 20 }}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onToggle}
        className="h-auto min-w-0 justify-start gap-2 px-0 text-start hover:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent dark:aria-expanded:bg-transparent"
        aria-expanded={onToggle ? open : undefined}
      >
        {onToggle ? (
          <ChevronRight className={cn('size-4 shrink-0 text-neutral-400 transition-transform duration-150', open ? 'rotate-90' : 'rtl:-scale-x-100')} />
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <span className="truncate text-[13px] font-medium text-neutral-900 dark:text-neutral-50">{title}</span>
        {badge}
      </Button>
      <span className="hidden truncate text-[12px] tabular-nums text-neutral-500 sm:block">{meta}</span>
      <FillBar fill={stats.fill} percent={stats.percent} />
      <div className="flex justify-end">{actions}</div>
    </div>
  )
}

export function StructureTree({
  structure,
  canEdit,
  onAction,
}: {
  structure: WarehouseStructure
  canEdit: boolean
  onAction: (action: TreeAction) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState<Set<string>>(() => {
    const keys = new Set<string>()
    for (const z of structure.zones) {
      keys.add(`z:${z.areaId ?? ''}`)
      if (structure.zones.length === 1 && z.aisles.length <= 3) {
        for (const a of z.aisles) keys.add(`a:${z.areaId ?? ''}:${a.aisle}`)
      }
    }
    return keys
  })
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const counts = (s: StructureRowStats) =>
    t('wms.structure.tree.binsUnits', { bins: s.bins, units: s.onHand })

  const printItem = (ids: string[], name: string) => (
    <DropdownMenuItem disabled={!ids.length} onSelect={() => onAction({ type: 'print', ids, name })}>
      <Printer className="size-3.5" />
      {t('wms.structure.action.printLabels', { n: ids.length })}
    </DropdownMenuItem>
  )
  const deactivateItem = (scope: DeactivateScope, label: string) =>
    canEdit ? (
      <>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-rose-600 focus:text-rose-700 dark:text-rose-400"
          onSelect={() => onAction({ type: 'deactivate', scope, label })}
        >
          <Power className="size-3.5" />
          {t('wms.structure.action.deactivate')}
        </DropdownMenuItem>
      </>
    ) : null

  return (
    <SurfaceCard className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-white/[0.08]">
        <h2 className={typo.sectionTitle}>{t('wms.structure.tree.title')}</h2>
        <div className="flex items-center gap-3 text-[11px] text-neutral-500">
          {(['empty', 'partial', 'full'] as const).map((f) => (
            <span key={f} className="inline-flex items-center gap-1.5">
              <FillDot fill={f} />
              {t(FILL_LABEL[f])}
            </span>
          ))}
        </div>
      </div>

      {structure.zones.map((zone) => {
        const zKey = `z:${zone.areaId ?? ''}`
        const zoneOpen = open.has(zKey)
        const zoneName = zone.name ?? t('wms.structure.zone.none')
        const zoneIds = structureScopeLocationIds(structure, { areaId: zone.areaId })
        return (
          <div key={zKey}>
            <div className="bg-neutral-50/70 dark:bg-white/[0.02]">
              <Row
                depth={0}
                open={zoneOpen}
                onToggle={() => toggle(zKey)}
                title={zoneName}
                badge={
                  <span className="rounded bg-neutral-200/70 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                    {t('wms.structure.tree.zone')}
                  </span>
                }
                meta={counts(zone.stats)}
                stats={zone.stats}
                actions={
                  <RowActions label={zoneName}>
                    {canEdit ? (
                      <DropdownMenuItem onSelect={() => onAction({ type: 'addRacks', areaId: zone.areaId, aisle: '' })}>
                        <Plus className="size-3.5" />
                        {t('wms.structure.action.addRacks')}
                      </DropdownMenuItem>
                    ) : null}
                    {canEdit && zone.areaId ? (
                      <DropdownMenuItem
                        onSelect={() => onAction({ type: 'renameZone', areaId: zone.areaId!, name: zone.name ?? '' })}
                      >
                        <Pencil className="size-3.5" />
                        {t('wms.structure.action.rename')}
                      </DropdownMenuItem>
                    ) : null}
                    {printItem(zoneIds, zoneName)}
                    {zone.areaId ? deactivateItem({ areaId: zone.areaId }, zoneName) : null}
                  </RowActions>
                }
              />
            </div>
            {zoneOpen && !zone.aisles.length ? (
              <p className="border-b border-neutral-100 px-12 py-3 text-[12px] text-neutral-500 dark:border-white/[0.06]">
                {t('wms.structure.tree.zoneEmpty')}
              </p>
            ) : null}
            {zoneOpen
              ? zone.aisles.map((aisle) => {
                  const aKey = `a:${zone.areaId ?? ''}:${aisle.aisle}`
                  const aisleOpen = open.has(aKey)
                  const aisleLabel = t('wms.structure.tree.aisle', { aisle: aisle.aisle })
                  return (
                    <div key={aKey} className="animate-in fade-in-0 duration-150">
                      <Row
                        depth={1}
                        open={aisleOpen}
                        onToggle={() => toggle(aKey)}
                        title={aisleLabel}
                        meta={`${t('wms.structure.tree.racksCount', { n: aisle.racks.length })} · ${counts(aisle.stats)}`}
                        stats={aisle.stats}
                        actions={
                          <RowActions label={aisleLabel}>
                            {canEdit ? (
                              <>
                                <DropdownMenuItem
                                  onSelect={() =>
                                    onAction({ type: 'addRacks', areaId: zone.areaId, aisle: aisle.aisle })
                                  }
                                >
                                  <Plus className="size-3.5" />
                                  {t('wms.structure.action.addRacks')}
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => onAction({ type: 'renameAisle', aisle: aisle.aisle })}>
                                  <Pencil className="size-3.5" />
                                  {t('wms.structure.action.renameAisle')}
                                </DropdownMenuItem>
                              </>
                            ) : null}
                            {printItem(
                              structureScopeLocationIds(structure, { areaId: zone.areaId, aisle: aisle.aisle }),
                              `aisle-${aisle.aisle}`,
                            )}
                            {deactivateItem({ areaId: zone.areaId ?? undefined, aisle: aisle.aisle }, aisleLabel)}
                          </RowActions>
                        }
                      />
                      {aisleOpen
                        ? aisle.racks.map((rack) => {
                            const rKey = `${aKey}:${rack.rackNo}`
                            const rackOpen = open.has(rKey)
                            const rackLabel = t('wms.structure.tree.rack', {
                              rack: `${aisle.aisle}-${pad2(rack.rackNo)}`,
                            })
                            const TypeIcon = RACK_TYPE_META[rack.rackType].icon
                            const topBins = rack.levels[rack.levels.length - 1]?.bins.length ?? 1
                            return (
                              <div key={rKey} className="animate-in fade-in-0 duration-150">
                                <Row
                                  depth={2}
                                  open={rackOpen}
                                  onToggle={() => toggle(rKey)}
                                  title={rackLabel}
                                  badge={
                                    <span
                                      className="inline-flex items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600 dark:bg-white/[0.06] dark:text-neutral-300"
                                      title={t(RACK_TYPE_META[rack.rackType].label)}
                                    >
                                      <TypeIcon className="size-3" />
                                      <span className="hidden md:inline">{t(RACK_TYPE_META[rack.rackType].label)}</span>
                                    </span>
                                  }
                                  meta={`${t('wms.structure.tree.levelsCount', { n: rack.levels.length })} · ${counts(rack.stats)}`}
                                  stats={rack.stats}
                                  actions={
                                    <RowActions label={rackLabel}>
                                      {canEdit ? (
                                        <DropdownMenuItem
                                          onSelect={() =>
                                            onAction({
                                              type: 'addLevel',
                                              aisle: aisle.aisle,
                                              rackNo: rack.rackNo,
                                              bins: topBins,
                                            })
                                          }
                                        >
                                          <Plus className="size-3.5" />
                                          {t('wms.structure.action.addLevel')}
                                        </DropdownMenuItem>
                                      ) : null}
                                      {printItem(
                                        structureScopeLocationIds(structure, {
                                          areaId: zone.areaId,
                                          aisle: aisle.aisle,
                                          rackNo: rack.rackNo,
                                        }),
                                        `rack-${aisle.aisle}-${pad2(rack.rackNo)}`,
                                      )}
                                      {deactivateItem({ aisle: aisle.aisle, rackNo: rack.rackNo }, rackLabel)}
                                    </RowActions>
                                  }
                                />
                                {rackOpen
                                  ? rack.levels.map((level) => {
                                      const lKey = `${rKey}:${level.levelNo}`
                                      const levelOpen = open.has(lKey)
                                      const levelLabel = t('wms.structure.tree.level', { n: level.levelNo })
                                      return (
                                        <div key={lKey} className="animate-in fade-in-0 duration-150">
                                          <Row
                                            depth={3}
                                            open={levelOpen}
                                            onToggle={() => toggle(lKey)}
                                            title={levelLabel}
                                            meta={counts(level.stats)}
                                            stats={level.stats}
                                            actions={
                                              <RowActions label={`${rackLabel} · ${levelLabel}`}>
                                                {canEdit ? (
                                                  <DropdownMenuItem
                                                    onSelect={() =>
                                                      onAction({
                                                        type: 'addBins',
                                                        aisle: aisle.aisle,
                                                        rackNo: rack.rackNo,
                                                        levelNo: level.levelNo,
                                                      })
                                                    }
                                                  >
                                                    <Plus className="size-3.5" />
                                                    {t('wms.structure.action.addBins')}
                                                  </DropdownMenuItem>
                                                ) : null}
                                                {printItem(
                                                  level.bins.map((b) => b.locationId),
                                                  `level-${aisle.aisle}-${pad2(rack.rackNo)}-${level.levelNo}`,
                                                )}
                                                {deactivateItem(
                                                  { aisle: aisle.aisle, rackNo: rack.rackNo, levelNo: level.levelNo },
                                                  `${rackLabel} · ${levelLabel}`,
                                                )}
                                              </RowActions>
                                            }
                                          />
                                          {levelOpen ? (
                                            <div
                                              className="flex flex-wrap gap-1.5 border-b border-neutral-100 py-2.5 pe-3 animate-in fade-in-0 duration-150 dark:border-white/[0.06]"
                                              style={{ paddingInlineStart: 12 + 4 * 20 + 24 }}
                                            >
                                              {level.bins.map((bin) => (
                                                <Button
                                                  key={bin.locationId}
                                                  type="button"
                                                  variant="secondary"
                                                  size="sm"
                                                  onClick={() => onAction({ type: 'openBin', locationId: bin.locationId })}
                                                  className="h-6 gap-1.5 px-2 text-[11px] font-normal"
                                                >
                                                  <FillDot fill={bin.fill} />
                                                  <span className="font-mono">{bin.code}</span>
                                                  <span className="tabular-nums text-neutral-500">
                                                    {bin.capacity ? `${bin.onHand}/${bin.capacity}` : bin.onHand}
                                                  </span>
                                                </Button>
                                              ))}
                                            </div>
                                          ) : null}
                                        </div>
                                      )
                                    })
                                  : null}
                              </div>
                            )
                          })
                        : null}
                    </div>
                  )
                })
              : null}
          </div>
        )
      })}

      {structure.other.locations > 0 ? (
        <p className="border-t border-neutral-100 px-4 py-2.5 text-[12px] text-neutral-500 dark:border-white/[0.06]">
          {t('wms.structure.tree.other', { n: structure.other.locations, units: structure.other.onHand })}
        </p>
      ) : null}
    </SurfaceCard>
  )
}
