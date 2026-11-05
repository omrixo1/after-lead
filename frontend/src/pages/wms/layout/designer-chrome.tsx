import type { ReactNode } from 'react'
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

import { Button } from '@afterlead/ui'

import { cn } from '@/lib/utils'
import { ZONE_FILL } from '@/pages/wms/layout/layout-colors'
import type { LayoutTemplateId } from '@/pages/wms/layout/layout-templates'
import type { PaletteItem } from '@/pages/wms/layout/layout-palette-items'
import { namingExample } from '@/pages/wms/layout/layout-palette-items'

export function DesignerSegmented({
  value,
  onChange,
}: {
  value: 'design' | 'live'
  onChange: (v: 'design' | 'live') => void
}) {
  return (
    <div className="inline-flex h-8 rounded-lg border border-[var(--settings-border)] bg-[var(--settings-hover)] p-0.5">
      {(['design', 'live'] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          className={cn(
            'rounded-md px-3 text-[12px] font-medium transition-colors',
            value === m
              ? 'bg-[var(--card-bg)] text-[var(--settings-title)] shadow-sm'
              : 'text-[var(--settings-body)] hover:text-[var(--settings-label)]',
          )}
        >
          {m === 'design' ? 'Design' : 'Live map'}
        </button>
      ))}
    </div>
  )
}

export function DesignerToolbar({
  warehouseName,
  draftBadge,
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
  viewMode: 'design' | 'live'
  onViewMode: (v: 'design' | 'live') => void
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
  return (
    <header className="relative z-20 flex h-12 shrink-0 items-center gap-2 border-b border-[var(--settings-border)] bg-[var(--card-bg)] px-3">
      <button
        type="button"
        className="rounded-md p-1.5 text-[var(--settings-body)] hover:bg-[var(--settings-hover)]"
        onClick={onToggleLeft}
        title={leftOpen ? 'Hide palette' : 'Show palette'}
      >
        {leftOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
      </button>

      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold text-[var(--settings-title)]">
          {warehouseName || 'Warehouse'}
        </p>
        <p className="text-[11px] text-[var(--settings-body)]">{draftBadge}</p>
      </div>

      <div className="ms-2">
        <DesignerSegmented value={viewMode} onChange={onViewMode} />
      </div>

      <div className="ms-auto flex flex-wrap items-center gap-1">
        {viewMode === 'design' && canEdit ? (
          <>
            <IconBtn title="Undo" onClick={onUndo}>
              <Undo2 className="size-3.5" />
            </IconBtn>
            <IconBtn title="Redo" onClick={onRedo}>
              <Redo2 className="size-3.5" />
            </IconBtn>
            <Sep />
          </>
        ) : null}

        <IconBtn title="Zoom out" onClick={onZoomOut}>
          <Minus className="size-3.5" />
        </IconBtn>
        <span className="min-w-[3rem] text-center text-[12px] tabular-nums text-[var(--settings-label)]">
          {zoomPct}%
        </span>
        <IconBtn title="Zoom in" onClick={onZoomIn}>
          <Plus className="size-3.5" />
        </IconBtn>
        <IconBtn title="Fit to screen" onClick={onFit}>
          <Maximize2 className="size-3.5" />
        </IconBtn>
        <IconBtn
          title="Toggle grid"
          onClick={onToggleGrid}
          active={showGrid}
        >
          <Grid3x3 className="size-3.5" />
        </IconBtn>

        {viewMode === 'design' ? (
          <>
            <Sep />
            <Button type="button" variant="ghost" size="sm" onClick={onTemplates}>
              <Sparkles className="size-3.5" />
              Templates
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onPreview}>
              Preview codes
            </Button>
            {canEdit ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={onDiff}>
                  Diff
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onSave}>
                  <Save className="size-3.5" />
                  {saving ? 'Saving…' : 'Save draft'}
                </Button>
                <Button type="button" size="sm" disabled={publishing} onClick={onPublish}>
                  {publishing ? 'Publishing…' : 'Publish'}
                </Button>
              </>
            ) : null}
          </>
        ) : null}

        <div className="relative">
          <IconBtn title="Shortcuts" onClick={onToggleShortcuts} active={shortcutsOpen}>
            <HelpCircle className="size-3.5" />
          </IconBtn>
          {shortcutsOpen ? <ShortcutsPopover /> : null}
        </div>

        <IconBtn title={rightOpen ? 'Hide inspector' : 'Show inspector'} onClick={onToggleRight}>
          {rightOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
        </IconBtn>
      </div>
    </header>
  )
}

function IconBtn({
  children,
  onClick,
  title,
  active,
}: {
  children: ReactNode
  onClick: () => void
  title: string
  active?: boolean
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-md text-[var(--settings-body)] hover:bg-[var(--settings-hover)] hover:text-[var(--settings-label)]',
        active && 'bg-[var(--settings-primary-soft)] text-[var(--settings-title)]',
      )}
    >
      {children}
    </button>
  )
}

function Sep() {
  return <span className="mx-1 h-5 w-px bg-[var(--settings-border)]" />
}

function ShortcutsPopover() {
  const rows = [
    ['V', 'Select'],
    ['H', 'Pan'],
    ['R', 'Place rack'],
    ['Z', 'Place zone'],
    ['Del', 'Delete'],
    ['⌘/Ctrl+D', 'Duplicate'],
    ['⌘/Ctrl+Z', 'Undo'],
    ['⌘/Ctrl+S', 'Save draft'],
  ]
  return (
    <div className="absolute end-0 top-full z-50 mt-2 w-56 rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-3 shadow-lg">
      <p className="mb-2 text-[12px] font-semibold text-[var(--settings-title)]">Shortcuts</p>
      <ul className="space-y-1.5">
        {rows.map(([k, v]) => (
          <li key={k} className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-[var(--settings-body)]">{v}</span>
            <kbd className="rounded border border-[var(--settings-border)] bg-[var(--settings-hover)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--settings-label)]">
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
  const q = query.trim().toLowerCase()
  const filtered = q
    ? items.filter(
        (i) =>
          i.label.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          i.kind.toLowerCase().includes(q),
      )
    : items

  const groups: Array<{ id: PaletteItem['group']; title: string }> = [
    { id: 'structure', title: 'Structure' },
    { id: 'zones', title: 'Areas' },
    { id: 'storage', title: 'Storage' },
    { id: 'flow', title: 'Flow' },
  ]

  return (
    <aside className="flex h-full w-[240px] shrink-0 flex-col border-e border-[var(--settings-border)] bg-[var(--card-bg)]">
      <div className="border-b border-[var(--settings-border)] p-2">
        <label className="relative block">
          <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-[var(--settings-body)]" />
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Search tools…"
            className="h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] pe-2 ps-7 text-[12px] text-[var(--settings-label)] outline-none focus:border-[var(--brand-accent,#f05a28)]"
          />
        </label>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {groups.map((g) => {
          const rows = filtered.filter((i) => i.group === g.id)
          if (!rows.length) return null
          return (
            <div key={g.id} className="mb-3">
              <p className="mb-1.5 px-1 text-[11px] font-medium text-[var(--settings-nav-group)]">
                {g.title}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {rows.map((item) => (
                  <button
                    key={`${item.kind}-${item.zoneType ?? ''}-${item.entrance ? 'ent' : ''}`}
                    type="button"
                    disabled={disabled}
                    title={item.description}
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
                    <span className="text-[11px] font-medium leading-tight text-[var(--settings-label)]">
                      {item.label}
                    </span>
                    <span className="hidden text-[10px] text-[var(--settings-body)] group-hover:block">
                      {item.description}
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
  const cards: Array<{ id: LayoutTemplateId; title: string; blurb: string }> = [
    { id: 'stockroom', title: 'Small stockroom', blurb: '~12×8 m storage + entrance' },
    { id: 'l_shape', title: 'L-shaped warehouse', blurb: 'Polygon room + storage areas' },
    { id: 'ecommerce_300', title: 'E-commerce 300 m²', blurb: 'Dense rack storage' },
  ]
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-6 shadow-xl">
        <p className="text-[15px] font-semibold text-[var(--settings-title)]">Start from a template</p>
        <p className="mt-1 text-[13px] text-[var(--settings-body)]">
          Pick a starting plan, or draw the room from scratch.
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onTemplate(c.id)}
              className="rounded-xl border border-[var(--settings-border)] bg-[var(--settings-surface)] p-3 text-start hover:border-[var(--brand-accent,#f05a28)]/50 hover:bg-[var(--settings-hover)]"
            >
              <p className="text-[13px] font-medium text-[var(--settings-title)]">{c.title}</p>
              <p className="mt-1 text-[11px] text-[var(--settings-body)]">{c.blurb}</p>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onScratch}
          className="mt-4 w-full rounded-xl border border-dashed border-[var(--settings-border)] px-3 py-2.5 text-[13px] font-medium text-[var(--settings-label)] hover:bg-[var(--settings-hover)]"
        >
          Draw from scratch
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
  return (
    <div className="mx-auto mt-4 flex max-w-md items-start gap-3 rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-4 shadow-sm">
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-[var(--settings-title)]">Couldn’t load layout</p>
        <p className="mt-1 text-[12px] text-[var(--settings-body)]">{message}</p>
        <Button type="button" size="sm" className="mt-3" onClick={onRetry}>
          Retry
        </Button>
      </div>
    </div>
  )
}

export function LayoutUnavailableCard() {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-8 text-center">
      <p className="text-[15px] font-semibold text-[var(--settings-title)]">Layout not available yet</p>
      <p className="mt-2 text-[13px] text-[var(--settings-body)]">
        Warehouse layout tables are not deployed for this environment. The designer stays closed until
        migration is applied.
      </p>
    </div>
  )
}

export function LiveLegend({
  counts,
}: {
  counts: { empty: number; partial: number; full: number; over: number }
}) {
  const rows: Array<{ key: keyof typeof counts; label: string; color: string }> = [
    { key: 'empty', label: 'Empty', color: 'rgba(148,163,184,0.45)' },
    { key: 'partial', label: 'Partial', color: 'rgba(56,189,248,0.55)' },
    { key: 'full', label: 'Full', color: 'rgba(34,197,94,0.55)' },
    { key: 'over', label: 'Over', color: 'rgba(239,68,68,0.55)' },
  ]
  return (
    <div className="absolute bottom-3 start-3 z-10 rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)]/95 px-3 py-2 shadow-md backdrop-blur">
      <p className="mb-1 text-[11px] font-medium text-[var(--settings-nav-group)]">Occupancy</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2 text-[12px] text-[var(--settings-label)]">
            <span className="size-2.5 rounded-sm" style={{ background: r.color }} />
            {r.label}
            <span className="ms-auto tabular-nums text-[var(--settings-body)]">{counts[r.key]}</span>
          </li>
        ))}
        <li className="flex items-center gap-2 border-t border-[var(--settings-border)] pt-1 text-[12px] text-[var(--settings-label)]">
          <span className="size-2.5 rounded-full bg-[rgba(249,115,22,0.85)]" />
          Entrance / dock
        </li>
        <li className="flex items-center gap-2 text-[12px] text-[var(--settings-label)]">
          <span className="size-2.5 rounded-sm bg-[rgba(16,185,129,0.45)]" />
          Storage area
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
  return (
    <div className="pointer-events-none absolute start-1/2 top-3 z-10 -translate-x-1/2">
      <label className="pointer-events-auto relative block w-[min(420px,70vw)]">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-[var(--settings-body)]" />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Search SKU, barcode, or bin…"
          className="h-10 w-full rounded-full border border-[var(--settings-border)] bg-[var(--card-bg)]/95 pe-4 ps-10 text-[13px] text-[var(--settings-label)] shadow-md outline-none backdrop-blur focus:border-[var(--brand-accent,#f05a28)]"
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
      <summary className="cursor-pointer list-none text-[12px] font-semibold text-[var(--settings-title)] marker:content-none">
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
    <label className="block text-[12px] text-[var(--settings-body)]">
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
        <span className="flex-1 text-center text-[12px] tabular-nums text-[var(--settings-label)]">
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
  return (
    <div className="space-y-3">
      <p className="text-[12px] font-semibold text-[var(--settings-title)]">Warehouse settings</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[12px] text-[var(--settings-body)]">
          Width (m)
          <input
            type="number"
            min={5}
            disabled={!canEdit}
            value={widthM}
            onChange={(e) => onWidth(Math.max(5, Number(e.target.value) || 5))}
            className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 text-[12px] text-[var(--settings-label)]"
          />
        </label>
        <label className="text-[12px] text-[var(--settings-body)]">
          Depth (m)
          <input
            type="number"
            min={5}
            disabled={!canEdit}
            value={heightM}
            onChange={(e) => onHeight(Math.max(5, Number(e.target.value) || 5))}
            className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 text-[12px] text-[var(--settings-label)]"
          />
        </label>
      </div>
      <label className="block text-[12px] text-[var(--settings-body)]">
        Naming rule
        <input
          disabled={!canEdit}
          value={namingRule}
          onChange={(e) => onNaming(e.target.value)}
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 font-mono text-[12px] text-[var(--settings-label)]"
        />
        <span className="mt-1 block text-[11px] text-[var(--settings-body)]">
          Example: <span className="font-mono text-[var(--settings-label)]">{namingExample(namingRule)}</span>
        </span>
      </label>
      <label className="block text-[12px] text-[var(--settings-body)]">
        Default bin capacity
        <input
          type="number"
          min={1}
          disabled={!canEdit}
          value={defaultBinCapacity}
          onChange={(e) => onCapacity(Math.max(1, Number(e.target.value) || 1))}
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 text-[12px] text-[var(--settings-label)]"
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
        Delete
      </Button>
      {reason ? (
        <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">{reason}</p>
      ) : null}
    </div>
  )
}

export function DesignerWizard({
  step,
  setStep,
  widthM,
  heightM,
  setWidthM,
  setHeightM,
  onPickTemplate,
  onClose,
}: {
  step: number
  setStep: (n: number) => void
  widthM: number
  heightM: number
  setWidthM: (n: number) => void
  setHeightM: (n: number) => void
  onPickTemplate: (id: LayoutTemplateId) => void
  onClose: () => void
}) {
  const total = 4
  const pct = ((step + 1) / total) * 100
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] shadow-2xl">
        <div className="h-1 bg-[var(--settings-hover)]">
          <div className="h-full bg-[var(--brand-accent,#f05a28)] transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="p-6">
          <p className="text-[11px] font-medium text-[var(--settings-nav-group)]">
            Step {step + 1} of {total}
          </p>
          <p className="mt-1 text-[17px] font-semibold text-[var(--settings-title)]">
            {step === 0 && 'Room size'}
            {step === 1 && 'Choose a starting point'}
            {step === 2 && 'Place storage & entrance'}
            {step === 3 && 'Review & publish later'}
          </p>

          {step === 0 ? (
            <div className="mt-4 space-y-3">
              <div className="flex h-28 items-center justify-center rounded-xl bg-[var(--settings-hover)]">
                <div
                  className="rounded border-2 border-dashed border-[var(--settings-border)] bg-[var(--card-bg)]"
                  style={{ width: Math.min(160, widthM * 6), height: Math.min(90, heightM * 6) }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[12px] text-[var(--settings-body)]">
                  Width (m)
                  <input
                    type="number"
                    value={widthM}
                    onChange={(e) => setWidthM(Number(e.target.value) || 20)}
                    className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-[13px]"
                  />
                </label>
                <label className="text-[12px] text-[var(--settings-body)]">
                  Depth (m)
                  <input
                    type="number"
                    value={heightM}
                    onChange={(e) => setHeightM(Number(e.target.value) || 15)}
                    className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-[13px]"
                  />
                </label>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="mt-4 grid gap-2">
              {(
                [
                  ['blank', 'Draw from scratch', 'Empty room outline'],
                  ['stockroom', 'Small stockroom', 'Compact 2-rack storage'],
                  ['l_shape', 'L-shaped warehouse', 'Polygon room + storage areas'],
                  ['ecommerce_300', 'E-commerce 300 m²', 'Dense rack storage'],
                ] as const
              ).map(([id, title, blurb]) => (
                <button
                  key={id}
                  type="button"
                  className="rounded-xl border border-[var(--settings-border)] px-3 py-3 text-start hover:border-[var(--brand-accent,#f05a28)]/50 hover:bg-[var(--settings-hover)]"
                  onClick={() => {
                    onPickTemplate(id)
                    setStep(3)
                  }}
                >
                  <p className="text-[13px] font-medium text-[var(--settings-title)]">{title}</p>
                  <p className="text-[12px] text-[var(--settings-body)]">{blurb}</p>
                </button>
              ))}
            </div>
          ) : null}

          {step === 2 ? (
            <div className="mt-4 space-y-2 text-[13px] text-[var(--settings-body)]">
              <div className="flex h-24 items-center justify-center rounded-xl bg-[var(--settings-hover)] text-[12px]">
                Palette → canvas · drag or click to place
              </div>
              <p>
                Draw a Storage area, place racks inside it (or directly in the room), and add an
                Entrance / dock as the origin for putaway and pick paths.
              </p>
            </div>
          ) : null}

          {step === 3 ? (
            <p className="mt-4 text-[13px] text-[var(--settings-body)]">
              Use Preview codes to verify naming, Save draft often, then Publish when ready. Stocked
              bins block removals.
            </p>
          ) : null}

          <div className="mt-6 flex items-center justify-between gap-2">
            <button
              type="button"
              className="text-[12px] text-[var(--settings-body)] hover:text-[var(--settings-label)]"
              onClick={onClose}
            >
              Skip
            </button>
            <div className="flex gap-2">
              {step > 0 ? (
                <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
                  Back
                </Button>
              ) : null}
              {step < 3 ? (
                <Button type="button" onClick={() => setStep(step + 1)}>
                  Continue
                </Button>
              ) : (
                <Button type="button" onClick={onClose}>
                  Open designer
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
