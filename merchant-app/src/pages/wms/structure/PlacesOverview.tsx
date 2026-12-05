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
 { key: 'temperatureControlled', icon: Thermometer, tone: 'text-tone-info-fg text-tone-info-fg' },
 { key: 'secure', icon: Lock, tone: 'text-ink text-ink-disabled' },
 { key: 'returnsArea', icon: Undo2, tone: 'text-tone-critical-fg text-tone-critical-fg' },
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

const CARD = 'flex flex-col gap-4 rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5'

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
 <h2 id="general-stock-title" className="text-heading-lg">
 {t('wms.shelves.general.title')}
 </h2>
 <p className="text-heading-md text-ink-secondary">{t('wms.shelves.general.body')}</p>
 </div>
 <span dir="ltr" className="rounded-md bg-fill px-1.5 py-0.5 font-mono text-body-xs text-ink bg-surface/[0.06] text-ink-disabled">
 {general.code}
 </span>
 </div>
 <p className="text-display-md leading-9 tabular-nums">
 {general.onHand}
 <span className="ms-1.5 text-body-md font-normal text-ink-secondary">{t('wms.shelves.units')}</span>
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
 if (!d) return <span className="text-ink-disabled">{t('wms.shelves.unorg.unknown')}</span>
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
 <span dir="ltr" className="font-mono text-body-sm">
 {p.code}
 </span>
 <span className="min-w-0 flex-1 truncate text-body-sm text-ink-secondary">
 <DetectedWhere place={p} />
 </span>
 <span className="text-body-sm tabular-nums text-ink text-ink-disabled">
 {p.onHand}
 </span>
 </Button>
 </li>
 )

 return (
 <section className={cn(CARD, 'border-tone-warning/30')} aria-labelledby="unorganized-title">
 <div className="flex items-start gap-3">
 <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tone-warning/15 text-tone-warning-fg text-tone-warning">
 <Shuffle className="size-5" />
 </span>
 <div className="min-w-0 flex-1">
 <h2 id="unorganized-title" className="text-heading-lg">
 {t('wms.shelves.unorg.title')}
 </h2>
 <p className="text-heading-md text-ink-secondary">
 {t('wms.shelves.unorg.body', { n: unorganized.count, detected })}
 </p>
 </div>
 </div>
 <p className="text-display-md leading-9 tabular-nums">
 {unorganized.count}
 <span className="ms-1.5 text-body-md font-normal text-ink-secondary">
 {t('wms.shelves.unorg.count', { units: unorganized.onHand })}
 </span>
 </p>
 <div className="overflow-hidden rounded-xl border border-default border-default/[0.08]">
 <ul className="divide-y divide-subtle dark:divide-white/[0.06]">
 {unorganized.items.slice(0, PREVIEW_ROWS).map(renderRow)}
 </ul>
 <Collapsible open={showAll}>
 <CollapsibleContent>
 <ul className="divide-y divide-subtle border-t border-subtle dark:divide-white/[0.06] border-default/[0.06]">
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
