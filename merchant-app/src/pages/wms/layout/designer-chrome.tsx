import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import {
  Box,
  Columns2,
  DoorOpen,
  Grid3x3,
  HelpCircle,
  Maximize2,
  Minus,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  BrickWall,
  MapPin,
} from 'lucide-react'

import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  MOTION_INSTANT,
  MOTION_SPRING,
  WizardProgress,
  WizardStep,
  useMotionEnabled,
} from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { ZONE_FILL } from '@/pages/wms/layout/layout-colors'
import type { LayoutTemplateId } from '@/pages/wms/layout/layout-templates'
import type { PaletteItem } from '@/pages/wms/layout/layout-palette-items'
import { namingExample } from '@/pages/wms/layout/layout-palette-items'

export type DesignerViewMode = 'design' | 'live' | '3d'

export function DesignerSegmented({
  value,
  onChange,
}: {
  value: DesignerViewMode
  onChange: (v: DesignerViewMode) => void
}) {
  const { t } = useI18n()
  const modes: Array<{ id: DesignerViewMode; label: string }> = [
    { id: 'design', label: t('wms.layout.mode.design') },
    { id: 'live', label: t('wms.layout.mode.live') },
    { id: '3d', label: t('wms.layout.mode.3d') },
  ]
  return (
    <div className="wms-segment">
      {modes.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => onChange(m.id)}
          className={cn('wms-segment__btn', value === m.id && 'is-active')}
        >
          {m.label}
        </button>
      ))}
    </div>
  )
}

export function DesignerToolbar({
  warehouseName,
  draftBadge,
  saveState = 'idle',
  viewMode,
  onViewMode,
  canEdit,
  zoomPct,
  onZoomIn,
  onZoomOut,
  onFit,
  showGrid,
  onToggleGrid,
  onUndo,
  onRedo,
  onTemplates,
  onPreview,
  onDiff,
  onSave,
  onPublish,
  saving,
  publishing,
  leftOpen,
  rightOpen,
  onToggleLeft,
  onToggleRight,
  shortcutsOpen,
  onToggleShortcuts,
}: {
  warehouseName: string
  draftBadge: string
  saveState?: 'idle' | 'saving' | 'saved' | 'conflict' | 'error'
  viewMode: DesignerViewMode
  onViewMode: (v: DesignerViewMode) => void
  canEdit: boolean
  zoomPct: number
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  showGrid: boolean
  onToggleGrid: () => void
  onUndo: () => void
  onRedo: () => void
  onTemplates: () => void
  onPreview: () => void
  onDiff: () => void
  onSave: () => void
  onPublish: () => void
  saving: boolean
  publishing: boolean
  leftOpen: boolean
  rightOpen: boolean
  onToggleLeft: () => void
  onToggleRight: () => void
  shortcutsOpen: boolean
  onToggleShortcuts: () => void
}) {
  const { t } = useI18n()
  return (
    <header className="wms-floating wms-floating--top">
      <button
        type="button"
        className="wms-icon-btn"
        onClick={onToggleLeft}
        title={leftOpen ? t('wms.layout.hidePalette') : t('wms.layout.showPalette')}
      >
        {leftOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
      </button>

      <div className="min-w-0 max-w-[200px]">
        <p className="truncate text-heading-md text-[var(--settings-title)]">
          {warehouseName || t('wms.layout.warehouse')}
        </p>
        <p className="flex items-center gap-1.5 text-badge text-[var(--settings-body)]">
          <span>{draftBadge}</span>
          <span
            className={cn('wms-saved-fade', saveState === 'saved' && 'is-visible')}
            aria-live="polite"
          >
            {t('wms.layout.savedCheck')}
          </span>
        </p>
      </div>

      <DesignerSegmented value={viewMode} onChange={onViewMode} />

      <div className="ms-auto flex flex-wrap items-center gap-1">
        {viewMode === 'design' && canEdit ? (
          <>
            <button type="button" className="wms-icon-btn" title={t('wms.layout.undo')} onClick={onUndo}>
              <Undo2 className="size-3.5" />
            </button>
            <button type="button" className="wms-icon-btn" title={t('wms.layout.redo')} onClick={onRedo}>
              <Redo2 className="size-3.5" />
            </button>
          </>
        ) : null}

        <div className="wms-zoom-pill">
          <button type="button" className="wms-icon-btn" title={t('wms.layout.zoomOut')} onClick={onZoomOut}>
            <Minus className="size-3.5" />
          </button>
          <span className="min-w-[2.75rem] text-center text-button tabular-nums text-[var(--settings-label)]">
            {zoomPct}%
          </span>
          <button type="button" className="wms-icon-btn" title={t('wms.layout.zoomIn')} onClick={onZoomIn}>
            <Plus className="size-3.5" />
          </button>
          <button type="button" className="wms-icon-btn" title={t('wms.layout.fit')} onClick={onFit}>
            <Maximize2 className="size-3.5" />
          </button>
        </div>

        <button
          type="button"
          className={cn('wms-icon-btn', showGrid && 'is-active')}
          title={t('wms.layout.grid')}
          onClick={onToggleGrid}
        >
          <Grid3x3 className="size-3.5" />
        </button>

        {viewMode === 'design' ? (
          <>
            <Button type="button" variant="ghost" size="sm" onClick={onTemplates}>
              <Sparkles className="size-3.5" />
              {t('wms.layout.templates')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onPreview}>
              {t('wms.layout.previewCodes')}
            </Button>
            {canEdit ? (
              <>
                <Button type="button" variant="ghost" size="sm" onClick={onDiff}>
                  {t('wms.layout.diff')}
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onSave}>
                  <Save className="size-3.5" />
                  {saving ? t('wms.layout.saving') : t('wms.layout.saveDraft')}
                </Button>
                <Button type="button" size="sm" disabled={publishing} onClick={onPublish}>
                  {publishing ? t('wms.layout.publishing') : t('wms.layout.publish')}
                </Button>
              </>
            ) : null}
          </>
        ) : null}

        <div className="relative">
          <button
            type="button"
            className={cn('wms-icon-btn', shortcutsOpen && 'is-active')}
            title={t('wms.layout.shortcuts')}
            onClick={onToggleShortcuts}
          >
            <HelpCircle className="size-3.5" />
          </button>
          {shortcutsOpen ? <ShortcutsPopover /> : null}
        </div>

        <button
          type="button"
          className="wms-icon-btn"
          title={rightOpen ? t('wms.layout.hideInspector') : t('wms.layout.showInspector')}
          onClick={onToggleRight}
        >
          {rightOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
        </button>
      </div>
    </header>
  )
}

function ShortcutsPopover() {
  const { t } = useI18n()
  const rows = [
    ['V', t('wms.layout.shortcut.select')],
    ['H', t('wms.layout.shortcut.pan')],
    ['R', t('wms.layout.shortcut.rack')],
    ['Z', t('wms.layout.shortcut.zone')],
    ['Del', t('wms.layout.shortcut.delete')],
    ['⌘/Ctrl+D', t('wms.layout.shortcut.duplicate')],
    ['⌘/Ctrl+Z', t('wms.layout.shortcut.undo')],
    ['⌘/Ctrl+S', t('wms.layout.shortcut.save')],
  ]
  return (
    <div className="absolute end-0 top-full z-50 mt-2 w-56 rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-3 shadow-lg">
      <p className="mb-2 text-body-sm text-[var(--settings-title)]">{t('wms.layout.shortcuts')}</p>
      <ul className="space-y-1.5">
        {rows.map(([k, v]) => (
          <li key={k} className="flex items-center justify-between gap-2 text-body-sm">
            <span className="text-[var(--settings-body)]">{v}</span>
            <kbd className="rounded border border-[var(--settings-border)] bg-[var(--settings-hover)] px-1.5 py-0.5 font-mono text-body-xs text-[var(--settings-label)]">
              {k}
            </kbd>
          </li>
        ))}
      </ul>
    </div>
  )
}

function paletteIcon(item: PaletteItem) {
  if (item.entrance) return <MapPin className="size-4" />
  if (item.kind === 'WALL') return <BrickWall className="size-4" />
  if (item.kind === 'DOOR') return <DoorOpen className="size-4" />
  if (item.kind === 'COLUMN') return <Square className="size-4" />
  if (item.kind === 'NO_GO') return <ShieldAlert className="size-4" />
  if (item.kind === 'ZONE') return <Box className="size-4" />
  if (item.kind === 'FLOOR_BULK') return <Package className="size-4" />
  return <Columns2 className="size-4" />
}

export function DesignerPalette({
  items,
  query,
  onQuery,
  disabled,
  onPlace,
}: {
  items: PaletteItem[]
  query: string
  onQuery: (q: string) => void
  disabled?: boolean
  onPlace: (item: PaletteItem) => void
}) {
  const { t } = useI18n()
  const q = query.trim().toLowerCase()
  const filtered = q
    ? items.filter(
        (i) =>
          t(i.labelKey).toLowerCase().includes(q) ||
          t(i.descriptionKey).toLowerCase().includes(q) ||
          i.kind.toLowerCase().includes(q),
      )
    : items

  const groups: Array<{ id: PaletteItem['group']; title: string }> = [
    { id: 'structure', title: t('wms.layout.group.structure') },
    { id: 'zones', title: t('wms.layout.group.areas') },
    { id: 'storage', title: t('wms.layout.group.storage') },
    { id: 'flow', title: t('wms.layout.group.flow') },
  ]

  return (
    <aside className="flex h-full w-[240px] shrink-0 flex-col border-e border-[var(--settings-border)] bg-[var(--card-bg)]">
      <div className="border-b border-[var(--settings-border)] p-2">
        <label className="relative block">
          <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-[var(--settings-body)]" />
          <input
            type="search"
            name="app-search"
            autoComplete="off"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={t('wms.layout.searchTools')}
            className="h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] pe-2 ps-7 text-label-sm text-[var(--settings-label)] outline-none focus:border-[var(--brand-accent,#f05a28)]"
          />
        </label>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {groups.map((g) => {
          const rows = filtered.filter((i) => i.group === g.id)
          if (!rows.length) return null
          return (
            <div key={g.id} className="mb-3">
              <p className="mb-1.5 px-1 text-body-xs text-[var(--settings-nav-group)]">
                {g.title}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {rows.map((item) => (
                  <button
                    key={`${item.kind}-${item.zoneType ?? ''}-${item.entrance ? 'ent' : ''}`}
                    type="button"
                    disabled={disabled}
                    title={t(item.descriptionKey)}
                    draggable={!disabled}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-layout-palette', JSON.stringify(item))
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    onClick={() => onPlace(item)}
                    className="group flex flex-col items-center gap-1 rounded-lg border border-[var(--settings-border)] bg-[var(--settings-surface)] px-1.5 py-2 text-center transition hover:border-[var(--brand-accent,#f05a28)]/40 hover:bg-[var(--settings-hover)] disabled:opacity-40"
                  >
                    <span className="relative text-[var(--settings-label)]">
                      {paletteIcon(item)}
                      {item.zoneType ? (
                        <span
                          className="absolute -end-1.5 -top-1 size-2 rounded-full ring-1 ring-[var(--card-bg)]"
                          style={{
                            background:
                              (ZONE_FILL[item.zoneType] ?? 'rgba(148,163,184,0.5)').replace(
                                /[\d.]+\)$/,
                                '1)',
                              ) || '#94a3b8',
                          }}
                        />
                      ) : null}
                    </span>
                    <span className="text-body-xs leading-tight text-[var(--settings-label)]">
                      {t(item.labelKey)}
                    </span>
                    <span className="hidden text-body-xs text-[var(--settings-body)] group-hover:block">
                      {t(item.descriptionKey)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}

export function EmptyCanvasCard({
  onTemplate,
  onScratch,
}: {
  onTemplate: (id: LayoutTemplateId) => void
  onScratch: () => void
}) {
  const { t } = useI18n()
  const cards: Array<{ id: LayoutTemplateId; title: string; blurb: string }> = [
    { id: 'stockroom', title: t('wms.layout.tpl.stockroom'), blurb: t('wms.layout.tpl.stockroom.blurb') },
    { id: 'l_shape', title: t('wms.layout.tpl.lShape'), blurb: t('wms.layout.tpl.lShape.blurb') },
    { id: 'ecommerce_300', title: t('wms.layout.tpl.ecom'), blurb: t('wms.layout.tpl.ecom.blurb') },
  ]
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-6 shadow-xl">
        <p className="text-heading-lg text-[var(--settings-title)]">{t('wms.layout.empty.title')}</p>
        <p className="mt-1 text-heading-md text-[var(--settings-body)]">
          {t('wms.layout.empty.body')}
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onTemplate(c.id)}
              className="rounded-xl border border-[var(--settings-border)] bg-[var(--settings-surface)] p-3 text-start hover:border-[var(--brand-accent,#f05a28)]/50 hover:bg-[var(--settings-hover)]"
            >
              <p className="text-heading-md text-[var(--settings-title)]">{c.title}</p>
              <p className="mt-1 text-body-xs text-[var(--settings-body)]">{c.blurb}</p>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onScratch}
          className="mt-4 w-full rounded-xl border border-dashed border-[var(--settings-border)] px-3 py-2.5 text-label text-[var(--settings-label)] hover:bg-[var(--settings-hover)]"
        >
          {t('wms.layout.empty.scratch')}
        </button>
      </div>
    </div>
  )
}

export function LayoutRetryCard({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="mx-auto mt-4 flex max-w-md items-start gap-3 rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-4 shadow-sm">
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
      <div className="min-w-0 flex-1">
        <p className="text-heading-md text-[var(--settings-title)]">{t('wms.layout.retry.title')}</p>
        <p className="mt-1 text-button text-[var(--settings-body)]">{message}</p>
        <Button type="button" size="sm" className="mt-3" onClick={onRetry}>
          {t('wms.layout.retry')}
        </Button>
      </div>
    </div>
  )
}

export function LayoutUnavailableCard() {
  const { t } = useI18n()
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-8 text-center">
      <p className="text-heading-lg text-[var(--settings-title)]">{t('wms.layout.unavailable.title')}</p>
      <p className="mt-2 text-heading-md text-[var(--settings-body)]">
        {t('wms.layout.unavailable.body')}
      </p>
    </div>
  )
}

export function LiveLegend({
  counts,
}: {
  counts: { empty: number; partial: number; full: number; over: number }
}) {
  const { t } = useI18n()
  const rows: Array<{ key: keyof typeof counts; label: string; color: string }> = [
    { key: 'empty', label: t('wms.layout.occ.empty'), color: 'rgba(148,163,184,0.45)' },
    { key: 'partial', label: t('wms.layout.occ.partial'), color: 'rgba(56,189,248,0.55)' },
    { key: 'full', label: t('wms.layout.occ.full'), color: 'rgba(34,197,94,0.55)' },
    { key: 'over', label: t('wms.layout.occ.over'), color: 'rgba(239,68,68,0.55)' },
  ]
  return (
    <div className="absolute bottom-3 start-3 z-10 rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)]/95 px-3 py-2 shadow-md backdrop-blur">
      <p className="mb-1 text-body-xs text-[var(--settings-nav-group)]">{t('wms.layout.occupancy')}</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2 text-label-sm text-[var(--settings-label)]">
            <span className="size-2.5 rounded-sm" style={{ background: r.color }} />
            {r.label}
            <span className="ms-auto tabular-nums text-[var(--settings-body)]">{counts[r.key]}</span>
          </li>
        ))}
        <li className="flex items-center gap-2 border-t border-[var(--settings-border)] pt-1 text-label-sm text-[var(--settings-label)]">
          <span className="size-2.5 rounded-full bg-[rgba(249,115,22,0.85)]" />
          {t('wms.layout.entrance')}
        </li>
        <li className="flex items-center gap-2 text-label-sm text-[var(--settings-label)]">
          <span className="size-2.5 rounded-sm bg-[rgba(16,185,129,0.45)]" />
          {t('wms.layout.storageArea')}
        </li>
      </ul>
    </div>
  )
}

export function LiveSearchBar({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  const { t } = useI18n()
  return (
    <div className="pointer-events-none absolute start-1/2 top-3 z-10 -translate-x-1/2">
      <label className="pointer-events-auto relative block w-[min(420px,70vw)]">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-[var(--settings-body)]" />
        <input
          type="search"
          name="app-search"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t('wms.layout.searchLive')}
          className="h-10 w-full rounded-full border border-[var(--settings-border)] bg-[var(--card-bg)]/95 pe-4 ps-10 text-label text-[var(--settings-label)] shadow-md outline-none backdrop-blur focus:border-[var(--brand-accent,#f05a28)]"
        />
      </label>
    </div>
  )
}

export function InspectorSection({
  title,
  children,
  defaultOpen = true,
}: {
  title: string
  children: ReactNode
  defaultOpen?: boolean
}) {
  return (
    <details open={defaultOpen} className="group border-b border-[var(--settings-border)] py-2">
      <summary className="cursor-pointer list-none text-body-sm text-[var(--settings-title)] marker:content-none">
        <span className="inline-flex items-center gap-1">
          <span className="text-[var(--settings-body)] transition group-open:rotate-90">▸</span>
          {title}
        </span>
      </summary>
      <div className="mt-2 space-y-2">{children}</div>
    </details>
  )
}

export function StepperField({
  label,
  value,
  min = 1,
  disabled,
  onChange,
}: {
  label: string
  value: number
  min?: number
  disabled?: boolean
  onChange: (n: number) => void
}) {
  return (
    <label className="block text-label-sm text-[var(--settings-body)]">
      {label}
      <div className="mt-1 flex h-8 items-center overflow-hidden rounded-md border border-[var(--settings-border)]">
        <button
          type="button"
          disabled={disabled || value <= min}
          className="grid h-full w-8 place-items-center border-e border-[var(--settings-border)] hover:bg-[var(--settings-hover)] disabled:opacity-40"
          onClick={() => onChange(Math.max(min, value - 1))}
        >
          <Minus className="size-3" />
        </button>
        <span className="flex-1 text-center text-button tabular-nums text-[var(--settings-label)]">
          {value}
        </span>
        <button
          type="button"
          disabled={disabled}
          className="grid h-full w-8 place-items-center border-s border-[var(--settings-border)] hover:bg-[var(--settings-hover)] disabled:opacity-40"
          onClick={() => onChange(value + 1)}
        >
          <Plus className="size-3" />
        </button>
      </div>
    </label>
  )
}

export function WarehouseSettingsPanel({
  widthM,
  heightM,
  namingRule,
  defaultBinCapacity,
  canEdit,
  onWidth,
  onHeight,
  onNaming,
  onCapacity,
}: {
  widthM: number
  heightM: number
  namingRule: string
  defaultBinCapacity: number
  canEdit: boolean
  onWidth: (n: number) => void
  onHeight: (n: number) => void
  onNaming: (s: string) => void
  onCapacity: (n: number) => void
}) {
  const { t } = useI18n()
  return (
    <div className="space-y-3">
      <p className="text-body-sm text-[var(--settings-title)]">
        {t('wms.layout.warehouseSettings')}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-label-sm text-[var(--settings-body)]">
          {t('wms.layout.width')} {t('wms.layout.metersShort')}
          <input
            type="number"
            min={5}
            disabled={!canEdit}
            value={widthM}
            onChange={(e) => onWidth(Math.max(5, Number(e.target.value) || 5))}
            className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 text-label-sm text-[var(--settings-label)]"
            dir="ltr"
          />
        </label>
        <label className="text-label-sm text-[var(--settings-body)]">
          {t('wms.layout.depth')} {t('wms.layout.metersShort')}
          <input
            type="number"
            min={5}
            disabled={!canEdit}
            value={heightM}
            onChange={(e) => onHeight(Math.max(5, Number(e.target.value) || 5))}
            className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 text-label-sm text-[var(--settings-label)]"
            dir="ltr"
          />
        </label>
      </div>
      <label className="block text-label-sm text-[var(--settings-body)]">
        {t('wms.layout.namingRule')}
        <textarea
          disabled={!canEdit}
          value={namingRule}
          title={namingRule}
          rows={2}
          onChange={(e) => onNaming(e.target.value)}
          className="mt-1 min-h-[2.5rem] w-full resize-y rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 py-1.5 font-mono text-label-sm text-[var(--settings-label)]"
          dir="ltr"
        />
        <span className="mt-1 block text-body-xs text-[var(--settings-body)]">
          {t('wms.layout.example')}:{' '}
          <span className="font-mono text-[var(--settings-label)]" dir="ltr" title={namingExample(namingRule)}>
            {namingExample(namingRule)}
          </span>
        </span>
      </label>
      <label className="block text-label-sm text-[var(--settings-body)]">
        {t('wms.layout.defaultBinCapacity')}
        <input
          type="number"
          min={1}
          disabled={!canEdit}
          value={defaultBinCapacity}
          onChange={(e) => onCapacity(Math.max(1, Number(e.target.value) || 1))}
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 text-label-sm text-[var(--settings-label)]"
          dir="ltr"
        />
      </label>
    </div>
  )
}

export function DeleteElementButton({
  disabled,
  reason,
  onClick,
}: {
  disabled?: boolean
  reason?: string | null
  onClick: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="mt-4 border-t border-[var(--settings-border)] pt-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full text-red-600 dark:text-red-400"
        disabled={disabled || Boolean(reason)}
        onClick={onClick}
      >
        <Trash2 className="size-3.5" />
        {t('wms.layout.delete')}
      </Button>
      {reason ? (
        <p className="mt-1.5 text-body-xs text-amber-700 dark:text-amber-300">{reason}</p>
      ) : null}
    </div>
  )
}

export function DesignerWizard({
  open,
  step,
  setStep,
  widthM,
  heightM,
  setWidthM,
  setHeightM,
  onPickTemplate,
  onClose,
}: {
  open: boolean
  step: number
  setStep: (n: number) => void
  widthM: number
  heightM: number
  setWidthM: (n: number) => void
  setHeightM: (n: number) => void
  onPickTemplate: (id: LayoutTemplateId) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const total = 4
  return (
    <Modal open={open} onOpenChange={(next) => !next && onClose()}>
      <ModalContent
        size="lg"
        overlayClassName="bg-black/45 backdrop-blur-[2px]"
        className="border-[var(--settings-border)] bg-[var(--card-bg)] shadow-2xl"
      >
        <ModalBody className="gap-0 p-0">
        <WizardProgress
          value={step + 1}
          total={total}
          trackClassName="bg-[var(--settings-hover)]"
          fillClassName="bg-[var(--brand-accent,#f05a28)]"
        />
        <WizardStep stepKey={step} index={step} className="p-6">
          <p className="text-body-xs text-[var(--settings-nav-group)]">
            {t('wms.layout.wizard.stepOf', { n: step + 1, total })}
          </p>
          <ModalHeader
            className="border-0 px-0 pb-0 pt-1"
            title={
              step === 0
                ? t('wms.layout.wizard.roomSize')
                : step === 1
                  ? t('wms.layout.wizard.chooseStart')
                  : step === 2
                    ? t('wms.layout.wizard.placeStorage')
                    : t('wms.layout.wizard.reviewLater')
            }
            description={t('wms.layout.wizard.desc')}
          />

          {step === 0 ? (
            <div className="mt-4 space-y-3">
              <div className="flex h-28 items-center justify-center rounded-xl bg-[var(--settings-hover)]">
                <RoomSizePreview widthM={widthM} heightM={heightM} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-label-sm font-medium text-[var(--settings-body)]">
                  <span className="mb-1 block">{t('wms.layout.width')} {t('wms.layout.metersShort')}</span>
                  <input
                    type="number"
                    value={widthM}
                    onChange={(e) => setWidthM(Number(e.target.value) || 20)}
                    className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-label"
                    dir="ltr"
                  />
                </label>
                <label className="block text-label-sm font-medium text-[var(--settings-body)]">
                  <span className="mb-1 block">{t('wms.layout.depth')} {t('wms.layout.metersShort')}</span>
                  <input
                    type="number"
                    value={heightM}
                    onChange={(e) => setHeightM(Number(e.target.value) || 15)}
                    className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-label"
                    dir="ltr"
                  />
                </label>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="mt-4 grid gap-2">
              {(
                [
                  ['blank', 'wms.layout.wizard.blank', 'wms.layout.wizard.blank.blurb'],
                  ['stockroom', 'wms.layout.tpl.stockroom', 'wms.layout.wizard.stockroom.blurb'],
                  ['l_shape', 'wms.layout.tpl.lShape', 'wms.layout.tpl.lShape.blurb'],
                  ['ecommerce_300', 'wms.layout.tpl.ecom', 'wms.layout.tpl.ecom.blurb'],
                ] as const
              ).map(([id, titleKey, blurbKey]) => (
                <button
                  key={id}
                  type="button"
                  className="rounded-xl border border-[var(--settings-border)] px-3 py-3 text-start hover:border-[var(--brand-accent,#f05a28)]/50 hover:bg-[var(--settings-hover)]"
                  onClick={() => {
                    onPickTemplate(id)
                    setStep(3)
                  }}
                >
                  <p className="text-heading-md text-[var(--settings-title)]">{t(titleKey)}</p>
                  <p className="text-button text-[var(--settings-body)]">{t(blurbKey)}</p>
                </button>
              ))}
            </div>
          ) : null}

          {step === 2 ? (
            <div className="mt-4 space-y-2 text-body-md text-[var(--settings-body)]">
              <div className="flex h-24 items-center justify-center rounded-xl bg-[var(--settings-hover)] text-details">
                {t('wms.layout.wizard.paletteHint')}
              </div>
              <p>{t('wms.layout.wizard.placeBody')}</p>
            </div>
          ) : null}

          {step === 3 ? (
            <p className="mt-4 text-body-md text-[var(--settings-body)]">
              {t('wms.layout.wizard.reviewBody')}
            </p>
          ) : null}

          <div className="mt-6 flex items-center justify-between gap-2">
            <button
              type="button"
              className="text-button text-[var(--settings-body)] hover:text-[var(--settings-label)]"
              onClick={onClose}
            >
              {t('wms.layout.tour.skip')}
            </button>
            <div className="flex gap-2">
              {step > 0 ? (
                <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
                  {t('wms.layout.tour.back')}
                </Button>
              ) : null}
              {step < 3 ? (
                <Button type="button" onClick={() => setStep(step + 1)}>
                  {t('wms.layout.wizard.continue')}
                </Button>
              ) : (
                <Button type="button" onClick={onClose}>
                  {t('wms.layout.wizard.open')}
                </Button>
              )}
            </div>
          </div>
        </WizardStep>
        </ModalBody>
      </ModalContent>
    </Modal>
  )
}

const PREVIEW_W = 160
const PREVIEW_H = 90

function RoomSizePreview({ widthM, heightM }: { widthM: number; heightM: number }) {
  const enabled = useMotionEnabled()
  const scaleX = Math.max(0.05, Math.min(PREVIEW_W, widthM * 6) / PREVIEW_W)
  const scaleY = Math.max(0.05, Math.min(PREVIEW_H, heightM * 6) / PREVIEW_H)
  return (
    <svg viewBox={`-2 -2 ${PREVIEW_W + 4} ${PREVIEW_H + 4}`} className="h-[94px] w-[164px]" aria-hidden>
      <motion.rect
        width={PREVIEW_W}
        height={PREVIEW_H}
        rx={4}
        initial={false}
        animate={{ scaleX, scaleY }}
        transition={enabled ? MOTION_SPRING.gentle : MOTION_INSTANT}
        style={{ originX: 0.5, originY: 0.5 }}
        strokeWidth={2}
        strokeDasharray="5 4"
        vectorEffect="non-scaling-stroke"
        className="fill-[var(--card-bg)] stroke-[var(--settings-border)]"
      />
    </svg>
  )
}
