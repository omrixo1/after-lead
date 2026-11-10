import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, ChevronDown, Inbox, Lock, Package, Shuffle, Thermometer, Undo2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { StructureArea, UnorganizedPlace, WarehouseStructure } from '@/lib/wms-structure-api'

const PREVIEW_ROWS = 6

const FLAG_ICONS = [
  { key: 'temperatureControlled', icon: Thermometer, tone: 'text-cyan-600 dark:text-cyan-400' },
  { key: 'secure', icon: Lock, tone: 'text-slate-600 dark:text-slate-300' },
  { key: 'returnsArea', icon: Undo2, tone: 'text-rose-600 dark:text-rose-400' },
] as const

/** Small icons for the optional zone flags set by the "Add shelves" assistant. */
export function AreaFlagIcons({ area }: { area: StructureArea }) {
  const { t } = useI18n()
  const on = FLAG_ICONS.filter((f) => area[f.key])
  if (!on.length) return null
  return (
    <span className="inline-flex items-center gap-1">
      {on.map(({ key, icon: Icon, tone }) => (
        <span key={key} title={t(`wms.shelves.wiz.flag.${key}`)} className="inline-flex">
          <Icon className={cn('size-3.5', tone)} aria-hidden />
          <span className="sr-only">{t(`wms.shelves.wiz.flag.${key}`)}</span>
        </span>
      ))}
    </span>
  )
}

const CARD = 'flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/[0.08] dark:bg-neutral-900'

/** STOCK-GENERAL: everything received but not put on a shelf yet. Always pinned first. */
export function GeneralStockCard({
  general,
  onOpen,
}: {
  general: NonNullable<WarehouseStructure['generalStock']>
  onOpen: (locationId: string) => void
}) {
  const { t } = useI18n()
  return (
    <section className={CARD} aria-labelledby="general-stock-title">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Inbox className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="general-stock-title" className="text-[15px] font-semibold">
            {t('wms.shelves.general.title')}
          </h2>
          <p className="text-[13px] text-neutral-500">{t('wms.shelves.general.body')}</p>
        </div>
        <span dir="ltr" className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] text-neutral-600 dark:bg-white/[0.06] dark:text-neutral-300">
          {general.code}
        </span>
      </div>
      <p className="text-[30px] font-semibold leading-9 tabular-nums">
        {general.onHand}
        <span className="ms-1.5 text-[14px] font-normal text-neutral-500">{t('wms.shelves.units')}</span>
      </p>
      <div className="mt-auto flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => onOpen(general.locationId)}>
          <Package className="size-3.5" />
          {t('wms.shelves.general.open')}
        </Button>
        {general.onHand > 0 ? (
          <Button variant="ghost" size="sm" asChild>
            <Link to="/app/wms/putaway">{t('wms.shelves.general.putaway')}</Link>
          </Button>
        ) : null}
      </div>
    </section>
  )
}

function DetectedWhere({ place }: { place: UnorganizedPlace }) {
  const { t } = useI18n()
  const d = place.detected
  if (!d) return <span className="text-neutral-400">{t('wms.shelves.unorg.unknown')}</span>
  return (
    <span>
      {t('wms.shelves.unorg.where', {
        aisle: d.aisle,
        rack: String(d.rackNo).padStart(2, '0'),
        level: d.levelNo,
        bin: d.binNo,
      })}
    </span>
  )
}

/** Codes made outside the structure (old designer, imports). Organize or archive them. */
export function UnorganizedCard({
  unorganized,
  canEdit,
  onOrganize,
  onArchive,
  onOpen,
}: {
  unorganized: WarehouseStructure['unorganized']
  canEdit: boolean
  onOrganize: () => void
  onArchive: () => void
  onOpen: (locationId: string) => void
}) {
  const { t } = useI18n()
  const [showAll, setShowAll] = useState(false)
  const detected = unorganized.items.filter((i) => i.detected).length

  const renderRow = (p: UnorganizedPlace) => (
    <li key={p.locationId}>
      <Button
        variant="ghost"
        onClick={() => onOpen(p.locationId)}
        className="h-auto w-full justify-between gap-3 rounded-none px-3 py-2 text-start font-normal"
      >
        <span dir="ltr" className="font-mono text-[12px]">
          {p.code}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-neutral-500">
          <DetectedWhere place={p} />
        </span>
        <span className="text-[12px] tabular-nums text-neutral-600 dark:text-neutral-300">
          {p.onHand}
        </span>
      </Button>
    </li>
  )

  return (
    <section className={cn(CARD, 'border-amber-500/30')} aria-labelledby="unorganized-title">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
          <Shuffle className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="unorganized-title" className="text-[15px] font-semibold">
            {t('wms.shelves.unorg.title')}
          </h2>
          <p className="text-[13px] text-neutral-500">
            {t('wms.shelves.unorg.body', { n: unorganized.count, detected })}
          </p>
        </div>
      </div>
      <p className="text-[30px] font-semibold leading-9 tabular-nums">
        {unorganized.count}
        <span className="ms-1.5 text-[14px] font-normal text-neutral-500">
          {t('wms.shelves.unorg.count', { units: unorganized.onHand })}
        </span>
      </p>
      <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-white/[0.08]">
        <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
          {unorganized.items.slice(0, PREVIEW_ROWS).map(renderRow)}
        </ul>
        <Collapsible open={showAll}>
          <CollapsibleContent>
            <ul className="divide-y divide-neutral-100 border-t border-neutral-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
              {unorganized.items.slice(PREVIEW_ROWS).map(renderRow)}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      </div>
      {unorganized.items.length > PREVIEW_ROWS ? (
        <Button
          variant="link"
          size="sm"
          className="h-auto self-start px-0"
          aria-expanded={showAll}
          onClick={() => setShowAll((s) => !s)}
        >
          <ChevronDown className={cn('size-3.5 transition-transform', showAll && 'rotate-180')} />
          {showAll ? t('wms.shelves.unorg.showLess') : t('wms.shelves.unorg.showAll', { n: unorganized.count })}
        </Button>
      ) : null}
      {canEdit ? (
        <div className="mt-auto flex flex-wrap gap-2">
          <Button size="sm" onClick={onOrganize}>
            <Shuffle className="size-3.5" />
            {t('wms.shelves.unorg.organize')}
          </Button>
          <Button variant="secondary" size="sm" onClick={onArchive}>
            <Archive className="size-3.5" />
            {t('wms.shelves.unorg.archive')}
          </Button>
        </div>
      ) : null}
    </section>
  )
}
