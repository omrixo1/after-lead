import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva'
import type Konva from 'konva'
import {
  ArrowLeft,
  Copy,
  Grid3x3,
  Redo2,
  Save,
  Sparkles,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

import {
  DEFAULT_LAYOUT_NAMING_RULE,
  LAYOUT_STORAGE_KINDS,
  LAYOUT_STRUCTURE_KINDS,
  type LayoutElementDto,
  type LayoutElementKind,
} from '@afterlead/shared'
import { Button } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { fetchWarehouses } from '@/lib/inventory-api'
import { useMyAccess } from '@/lib/use-my-access'
import {
  diffWarehouseLayout,
  fetchLayoutBinDetail,
  fetchLayoutLive,
  fetchLayoutOccupancy,
  fetchLayoutPicks,
  fetchLayoutPutawaySuggestions,
  fetchWavePickPath,
  fetchWarehouseLayout,
  layoutOccupancyStreamUrl,
  previewWarehouseLayout,
  publishWarehouseLayout,
  saveWarehouseLayoutDraft,
  searchLayoutOccupancy,
  type OccupancyBin,
} from '@/lib/warehouse-layout-api'
import { cn } from '@/lib/utils'
import { useI18n } from '@/lib/i18n'
import { fillFor } from '@/pages/wms/layout/layout-colors'
import {
  LAYOUT_TEMPLATES,
  type LayoutTemplateId,
} from '@/pages/wms/layout/layout-templates'
import { useLayoutHistory } from '@/pages/wms/layout/use-layout-history'
import {
  OCCUPANCY_FILL_COLOR,
  elementFill,
  occupancyByLocation,
} from '@/pages/wms/layout/live-occupancy'

const PX_PER_M = 40
const SNAP = 0.25

const ZONE_TYPES = [
  'RECEIVING',
  'QUALITY_CHECK',
  'STORAGE',
  'PICKING',
  'PACKING',
  'SHIPPING',
  'RETURNS_QC',
  'QUARANTINE',
] as const

type PaletteItem = {
  kind: LayoutElementKind
  zoneType?: string
  label: string
  defaultW: number
  defaultH: number
}

function newKey() {
  return `el-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function snap(v: number) {
  return Math.round(v / SNAP) * SNAP
}

export function WarehouseLayoutPage() {
  const { warehouseId = '' } = useParams()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const { t } = useI18n()
  const canEdit = can('wms.layout') || can('inventory.adjust')

  const [whName, setWhName] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [namingRule, setNamingRule] = useState<string>(DEFAULT_LAYOUT_NAMING_RULE)
  const [widthM, setWidthM] = useState(20)
  const [heightM, setHeightM] = useState(15)
  const [scale, setScale] = useState(1)
  const [stagePos, setStagePos] = useState({ x: 40, y: 40 })
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [previewCodes, setPreviewCodes] = useState<string[]>([])
  const [diffSummary, setDiffSummary] = useState<string | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [showWizard, setShowWizard] = useState(false)
  const [wizardStep, setWizardStep] = useState(0)
  const [viewMode, setViewMode] = useState<'design' | 'live'>('design')
  const [occupancyBins, setOccupancyBins] = useState<OccupancyBin[]>([])
  const [zoneFilter, setZoneFilter] = useState<string>('ALL')
  const [liveSearch, setLiveSearch] = useState('')
  const [highlightIds, setHighlightIds] = useState<string[]>([])
  const [pickLocationIds, setPickLocationIds] = useState<string[]>([])
  const [putawayHints, setPutawayHints] = useState<string[]>([])
  const [pickPath, setPickPath] = useState<Array<{ x: number; y: number; code: string }>>([])
  const [waveIdInput, setWaveIdInput] = useState('')
  const [binDetail, setBinDetail] = useState<Awaited<
    ReturnType<typeof fetchLayoutBinDetail>
  > | null>(null)
  const [publishedElements, setPublishedElements] = useState<LayoutElementDto[]>([])
  const clipboard = useRef<LayoutElementDto[]>([])

  const history = useLayoutHistory([])
  const { elements, setElements, replaceWithoutHistory, undo, redo } = history
  const trRef = useRef<Konva.Transformer>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const liveElements = viewMode === 'live' ? publishedElements : elements
  const occByLoc = useMemo(() => occupancyByLocation(occupancyBins), [occupancyBins])
  const liveEdit = viewMode === 'design' && canEdit

  const selected = useMemo(
    () => elements.filter((e) => selectedIds.includes(e.clientKey)),
    [elements, selectedIds],
  )
  const primary = selected[0] ?? null

  useEffect(() => {
    if (!token || !warehouseId) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const whs = await fetchWarehouses(token)
        if (cancelled) return
        const wh = whs.find((w) => w.id === warehouseId)
        setWhName(wh?.name ?? warehouseId)
        try {
          const bundle = await fetchWarehouseLayout(token, warehouseId)
          if (cancelled) return
          setNamingRule(bundle.layout.namingRule || DEFAULT_LAYOUT_NAMING_RULE)
          setWidthM(bundle.layout.widthM)
          setHeightM(bundle.layout.heightM)
          const els = bundle.draft?.snapshot?.elements ?? []
          replaceWithoutHistory(els)
          if (els.length === 0) setShowWizard(true)
        } catch (layoutErr) {
          // Schema may not be deployed yet — still open the editor locally.
          if (!cancelled) {
            setError(
              layoutErr instanceof Error
                ? `${layoutErr.message} (editor open in local draft mode)`
                : 'Layout API unavailable — local draft mode',
            )
            replaceWithoutHistory([])
            setShowWizard(true)
          }
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Load failed')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token, warehouseId, replaceWithoutHistory])

  useEffect(() => {
    const tr = trRef.current
    const stage = stageRef.current
    if (!tr || !stage) return
    const nodes = selectedIds
      .map((id) => stage.findOne(`#${CSS.escape(id)}`))
      .filter(Boolean) as Konva.Node[]
    tr.nodes(nodes)
    tr.getLayer()?.batchDraw()
  }, [selectedIds, elements])

  useEffect(() => {
    if (viewMode !== 'live' || !token || !warehouseId) return
    let cancelled = false
    const refresh = async () => {
      try {
        const live = await fetchLayoutLive(token, warehouseId)
        if (cancelled) return
        setPublishedElements(live.published?.snapshot?.elements ?? [])
        setOccupancyBins(live.occupancy.bins)
        setWidthM(live.layout.widthM)
        setHeightM(live.layout.heightM)
        const [picks, put] = await Promise.all([
          fetchLayoutPicks(token, warehouseId),
          fetchLayoutPutawaySuggestions(token, warehouseId),
        ])
        if (cancelled) return
        setPickLocationIds(picks.locationIds)
        setPutawayHints(put.suggestedEmptyBins.map((b) => b.locationId))
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Live map failed')
      }
    }
    void refresh()
    // Bearer SSE via fetch (EventSource cannot set Authorization).
    const ac = new AbortController()
    void (async () => {
      try {
        const res = await fetch(layoutOccupancyStreamUrl(warehouseId), {
          headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
          signal: ac.signal,
        })
        if (!res.ok || !res.body) return
        const reader = res.body.getReader()
        const dec = new TextDecoder()
        let buf = ''
        while (!cancelled) {
          const { done, value } = await reader.read()
          if (done) break
          buf += dec.decode(value, { stream: true })
          if (buf.includes('stock.changed')) {
            buf = ''
            const o = await fetchLayoutOccupancy(token, warehouseId)
            if (!cancelled) setOccupancyBins(o.bins)
          }
          if (buf.length > 8000) buf = buf.slice(-2000)
        }
      } catch {
        /* poll fallback below */
      }
    })()
    const poll = setInterval(() => {
      void fetchLayoutOccupancy(token, warehouseId).then((o) => {
        if (!cancelled) setOccupancyBins(o.bins)
      })
    }, 30_000)
    return () => {
      cancelled = true
      clearInterval(poll)
      ac.abort()
    }
  }, [viewMode, token, warehouseId])

  useEffect(() => {
    if (viewMode !== 'live' || !token || !warehouseId || !liveSearch.trim()) {
      setHighlightIds([])
      return
    }
    const t = setTimeout(() => {
      void searchLayoutOccupancy(token, warehouseId, liveSearch.trim()).then((res) => {
        setHighlightIds(res.locationIds)
      })
    }, 250)
    return () => clearTimeout(t)
  }, [liveSearch, viewMode, token, warehouseId])

  const applyTemplate = (id: LayoutTemplateId) => {
    const tpl = LAYOUT_TEMPLATES.find((t) => t.id === id)
    if (!tpl) return
    setWidthM(tpl.widthM)
    setHeightM(tpl.heightM)
    setNamingRule(tpl.namingRule)
    replaceWithoutHistory(structuredClone(tpl.snapshot.elements))
    setSelectedIds([])
    setShowWizard(false)
  }

  const save = async () => {
    if (!token || !canEdit) return
    setSaving(true)
    setError(null)
    try {
      await saveWarehouseLayoutDraft(token, warehouseId, {
        snapshot: { elements },
        namingRule,
        widthM,
        heightM,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const runPreview = async () => {
    if (!token) return
    try {
      const res = await previewWarehouseLayout(token, warehouseId, {
        snapshot: { elements },
        namingRule,
      })
      setPreviewCodes(res.codes.slice(0, 40).map((c) => c.code))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed')
    }
  }

  const runDiff = async () => {
    if (!token || !canEdit) return
    setError(null)
    try {
      await saveWarehouseLayoutDraft(token, warehouseId, {
        snapshot: { elements },
        namingRule,
        widthM,
        heightM,
      })
      const res = await diffWarehouseLayout(token, warehouseId)
      if (!res.ok || !res.diff) {
        setDiffSummary(
          `Validation failed: ${(res.validation?.issues ?? []).map((i) => i.message).join('; ')}`,
        )
        return
      }
      setDiffSummary(
        `+${res.diff.added.length} locations, −${res.diff.removed.length}, renamed ${res.diff.renamed.length}, unchanged ${res.diff.unchanged}`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Diff failed')
    }
  }

  const runPublish = async () => {
    if (!token || !canEdit) return
    setPublishing(true)
    setError(null)
    try {
      await saveWarehouseLayoutDraft(token, warehouseId, {
        snapshot: { elements },
        namingRule,
        widthM,
        heightM,
      })
      const res = await publishWarehouseLayout(token, warehouseId, {})
      setDiffSummary(
        res.diff
          ? `Published v${res.version}: +${res.diff.added.length} −${res.diff.removed.length} ~${res.diff.renamed.length}`
          : `Published v${res.version}`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Publish failed')
    } finally {
      setPublishing(false)
    }
  }

  const updatePrimary = (patch: Partial<LayoutElementDto>) => {
    if (!primary) return
    setElements((prev) =>
      prev.map((e) => (e.clientKey === primary.clientKey ? { ...e, ...patch } : e)),
    )
  }

  const nudge = useCallback(
    (dx: number, dy: number) => {
      if (!selectedIds.length) return
      setElements((prev) =>
        prev.map((e) =>
          selectedIds.includes(e.clientKey)
            ? { ...e, x: snap(e.x + dx), y: snap(e.y + dy) }
            : e,
        ),
      )
    },
    [selectedIds, setElements],
  )

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const meta = ev.metaKey || ev.ctrlKey
      if (meta && ev.key.toLowerCase() === 'z') {
        ev.preventDefault()
        if (ev.shiftKey) redo()
        else undo()
        return
      }
      if (meta && ev.key.toLowerCase() === 's') {
        ev.preventDefault()
        void save()
        return
      }
      if (meta && ev.key.toLowerCase() === 'c' && selected.length) {
        clipboard.current = structuredClone(selected)
        return
      }
      if (meta && ev.key.toLowerCase() === 'v' && clipboard.current.length) {
        ev.preventDefault()
        const copies = clipboard.current.map((e) => ({
          ...structuredClone(e),
          clientKey: newKey(),
          x: e.x + 0.5,
          y: e.y + 0.5,
          name: e.name ? `${e.name} copy` : e.name,
        }))
        setElements((prev) => [...prev, ...copies])
        setSelectedIds(copies.map((c) => c.clientKey))
        return
      }
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        if ((ev.target as HTMLElement)?.tagName === 'INPUT') return
        if (!selectedIds.length) return
        ev.preventDefault()
        setElements((prev) => prev.filter((e) => !selectedIds.includes(e.clientKey)))
        setSelectedIds([])
        return
      }
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault()
        nudge(ev.shiftKey ? -1 : -SNAP, 0)
      }
      if (ev.key === 'ArrowRight') {
        ev.preventDefault()
        nudge(ev.shiftKey ? 1 : SNAP, 0)
      }
      if (ev.key === 'ArrowUp') {
        ev.preventDefault()
        nudge(0, ev.shiftKey ? -1 : -SNAP)
      }
      if (ev.key === 'ArrowDown') {
        ev.preventDefault()
        nudge(0, ev.shiftKey ? 1 : SNAP)
      }
      if (meta && ev.key.toLowerCase() === 'd' && selected.length) {
        ev.preventDefault()
        const copies = selected.map((e) => ({
          ...structuredClone(e),
          clientKey: newKey(),
          x: e.x + 0.5,
          y: e.y + 0.5,
        }))
        setElements((prev) => [...prev, ...copies])
        setSelectedIds(copies.map((c) => c.clientKey))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save intentionally stable enough
  }, [selected, selectedIds, nudge, undo, redo, setElements])

  const align = (mode: 'left' | 'right' | 'top' | 'bottom' | 'hcenter' | 'vcenter') => {
    if (selected.length < 2) return
    const xs = selected.map((e) => e.x)
    const ys = selected.map((e) => e.y)
    const rights = selected.map((e) => e.x + e.width)
    const bottoms = selected.map((e) => e.y + e.height)
    setElements((prev) =>
      prev.map((e) => {
        if (!selectedIds.includes(e.clientKey)) return e
        if (mode === 'left') return { ...e, x: Math.min(...xs) }
        if (mode === 'right') return { ...e, x: Math.max(...rights) - e.width }
        if (mode === 'top') return { ...e, y: Math.min(...ys) }
        if (mode === 'bottom') return { ...e, y: Math.max(...bottoms) - e.height }
        if (mode === 'hcenter') {
          const mid = (Math.min(...xs) + Math.max(...rights)) / 2
          return { ...e, x: mid - e.width / 2 }
        }
        const midY = (Math.min(...ys) + Math.max(...bottoms)) / 2
        return { ...e, y: midY - e.height / 2 }
      }),
    )
  }

  const distribute = (axis: 'x' | 'y') => {
    if (selected.length < 3) return
    const sorted = [...selected].sort((a, b) => (axis === 'x' ? a.x - b.x : a.y - b.y))
    const first = sorted[0]!
    const last = sorted[sorted.length - 1]!
    const span =
      axis === 'x'
        ? last.x + last.width - first.x
        : last.y + last.height - first.y
    const totalSize = sorted.reduce((s, e) => s + (axis === 'x' ? e.width : e.height), 0)
    const gap = (span - totalSize) / (sorted.length - 1)
    let cursor = axis === 'x' ? first.x : first.y
    const positions = new Map<string, number>()
    for (const el of sorted) {
      positions.set(el.clientKey, cursor)
      cursor += (axis === 'x' ? el.width : el.height) + gap
    }
    setElements((prev) =>
      prev.map((e) => {
        const p = positions.get(e.clientKey)
        if (p == null) return e
        return axis === 'x' ? { ...e, x: snap(p) } : { ...e, y: snap(p) }
      }),
    )
  }

  const addFromPalette = (item: PaletteItem) => {
    const el: LayoutElementDto = {
      clientKey: newKey(),
      kind: item.kind,
      zoneType: item.zoneType ?? (item.kind === 'ZONE' ? 'STORAGE' : null),
      name: item.label,
      x: snap(1),
      y: snap(1),
      width: item.defaultW,
      height: item.defaultH,
      rotationDeg: 0,
      zIndex: item.kind === 'ZONE' ? 0 : 2,
      config:
        LAYOUT_STORAGE_KINDS.includes(item.kind as (typeof LAYOUT_STORAGE_KINDS)[number])
          ? {
              aisle: 'A',
              bayCount: item.kind === 'FLOOR_BULK' ? 1 : 4,
              levelCount: item.kind === 'FLOOR_BULK' ? 1 : 3,
              positionsPerLevel: 1,
              pickable: true,
            }
          : {},
    }
    setElements((prev) => [...prev, el])
    setSelectedIds([el.clientKey])
  }

  const palette: PaletteItem[] = [
    ...LAYOUT_STRUCTURE_KINDS.map((kind) => ({
      kind,
      label: kind.replace('_', ' '),
      defaultW: kind === 'WALL' ? 4 : 0.8,
      defaultH: kind === 'WALL' ? 0.3 : 0.8,
    })),
    ...ZONE_TYPES.map((zoneType) => ({
      kind: 'ZONE' as const,
      zoneType,
      label: zoneType.replace('_', ' '),
      defaultW: 4,
      defaultH: 3,
    })),
    ...LAYOUT_STORAGE_KINDS.map((kind) => ({
      kind,
      label: kind.replace('_', ' '),
      defaultW: kind === 'FLOOR_BULK' ? 3 : 5,
      defaultH: kind === 'FLOOR_BULK' ? 3 : 0.9,
    })),
  ]

  const gridLines = useMemo(() => {
    const lines: ReactNode[] = []
    for (let x = 0; x <= widthM; x += 1) {
      lines.push(
        <Line
          key={`vx-${x}`}
          points={[x * PX_PER_M, 0, x * PX_PER_M, heightM * PX_PER_M]}
          stroke={x % 5 === 0 ? 'rgba(115,115,115,0.35)' : 'rgba(163,163,163,0.2)'}
          strokeWidth={x % 5 === 0 ? 1 : 0.5}
          listening={false}
        />,
      )
    }
    for (let y = 0; y <= heightM; y += 1) {
      lines.push(
        <Line
          key={`hy-${y}`}
          points={[0, y * PX_PER_M, widthM * PX_PER_M, y * PX_PER_M]}
          stroke={y % 5 === 0 ? 'rgba(115,115,115,0.35)' : 'rgba(163,163,163,0.2)'}
          strokeWidth={y % 5 === 0 ? 1 : 0.5}
          listening={false}
        />,
      )
    }
    return lines
  }, [widthM, heightM])

  if (loading) {
    return <p className="p-6 text-sm text-neutral-500">{t('common.loading')}</p>
  }

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col bg-neutral-50 dark:bg-neutral-950">
      <header className="flex flex-wrap items-center gap-2 border-b border-neutral-200 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900">
        <Link
          to="/app/products/locations"
          className="inline-flex items-center gap-1 text-[13px] text-neutral-600 hover:text-neutral-900 dark:text-neutral-300"
        >
          <ArrowLeft className="size-3.5" />
          {whName || 'Warehouse'}
        </Link>
        <span className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
          Layout
        </span>
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          <div className="me-1 flex rounded-md border border-neutral-300 p-0.5 dark:border-neutral-600">
            <button
              type="button"
              className={cn(
                'rounded px-2 py-1 text-[11px]',
                viewMode === 'design' ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : 'text-neutral-600',
              )}
              onClick={() => setViewMode('design')}
            >
              Design
            </button>
            <button
              type="button"
              className={cn(
                'rounded px-2 py-1 text-[11px]',
                viewMode === 'live' ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : 'text-neutral-600',
              )}
              onClick={() => setViewMode('live')}
            >
              Live map
            </button>
          </div>
          {viewMode === 'design' ? (
            <>
              <Button type="button" variant="ghost" size="sm" onClick={() => undo()} title="Undo">
                <Undo2 className="size-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => redo()} title="Redo">
                <Redo2 className="size-3.5" />
              </Button>
            </>
          ) : null}
          <Button type="button" variant="ghost" size="sm" onClick={() => setScale((s) => Math.min(2.5, s + 0.15))}>
            <ZoomIn className="size-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setScale((s) => Math.max(0.35, s - 0.15))}>
            <ZoomOut className="size-3.5" />
          </Button>
          {viewMode === 'design' ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setShowWizard(true)}>
                <Sparkles className="size-3.5" />
                Templates
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void runPreview()}>
                <Grid3x3 className="size-3.5" />
                Preview codes
              </Button>
              {liveEdit ? (
                <>
                  <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>
                    <Save className="size-3.5" />
                    {saving ? 'Saving…' : 'Save draft'}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => void runDiff()}>
                    Diff
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={publishing}
                    onClick={() => void runPublish()}
                  >
                    {publishing ? 'Publishing…' : 'Publish'}
                  </Button>
                </>
              ) : null}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                className="w-36 rounded-md border border-neutral-300 bg-white px-2 py-1 text-[12px] dark:border-neutral-600 dark:bg-neutral-950"
                placeholder="SKU / barcode / bin"
                value={liveSearch}
                onChange={(e) => setLiveSearch(e.target.value)}
              />
              <select
                className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-[12px] dark:border-neutral-600 dark:bg-neutral-950"
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
              >
                <option value="ALL">All zones</option>
                {ZONE_TYPES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
              <input
                className="w-28 rounded-md border border-neutral-300 bg-white px-2 py-1 text-[12px] dark:border-neutral-600 dark:bg-neutral-950"
                placeholder="Wave id"
                value={waveIdInput}
                onChange={(e) => setWaveIdInput(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!token || !waveIdInput.trim()) return
                  void fetchWavePickPath(token, warehouseId, waveIdInput.trim()).then((res) => {
                    setPickPath(res.stops.map((s) => ({ x: s.x, y: s.y, code: s.code })))
                  })
                }}
              >
                Pick path
              </Button>
            </div>
          )}
        </div>
      </header>

      {error ? (
        <p className="bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}
      {diffSummary ? (
        <p className="bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
          {diffSummary}
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        {/* Palette / live legend */}
        <aside className="w-52 shrink-0 overflow-y-auto border-e border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-neutral-900">
          {viewMode === 'design' ? (
            <>
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                Palette
              </p>
              <div className="flex flex-col gap-1">
                {palette.map((item) => (
                  <button
                    key={`${item.kind}-${item.zoneType ?? ''}`}
                    type="button"
                    disabled={!liveEdit}
                    onClick={() => addFromPalette(item)}
                    className="rounded-md border border-neutral-200 px-2 py-1.5 text-start text-[12px] hover:border-brand-orange/50 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                Occupancy
              </p>
              <ul className="space-y-1 text-[12px] text-neutral-600 dark:text-neutral-300">
                {(['empty', 'partial', 'full', 'over'] as const).map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <span
                      className="inline-block size-3 rounded-sm"
                      style={{ background: OCCUPANCY_FILL_COLOR[f] }}
                    />
                    {f} ({occupancyBins.filter((b) => b.fill === f).length})
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] text-neutral-500">
                Open picks: {pickLocationIds.length} bins · Putaway hints:{' '}
                {putawayHints.length}
              </p>
            </>
          )}
        </aside>

        {/* Canvas */}
        <div className="relative min-w-0 flex-1 overflow-hidden bg-[radial-gradient(circle_at_1px_1px,rgba(0,0,0,0.06)_1px,transparent_0)] bg-[length:16px_16px] dark:bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.06)_1px,transparent_0)]">
          <Stage
            ref={stageRef}
            width={typeof window !== 'undefined' ? window.innerWidth - 520 : 900}
            height={typeof window !== 'undefined' ? window.innerHeight - 120 : 640}
            scaleX={scale}
            scaleY={scale}
            x={stagePos.x}
            y={stagePos.y}
            draggable
            onDragEnd={(e) => {
              if (e.target === stageRef.current) {
                setStagePos({ x: e.target.x(), y: e.target.y() })
              }
            }}
            onMouseDown={(e) => {
              if (e.target === e.target.getStage()) setSelectedIds([])
            }}
            onWheel={(e) => {
              e.evt.preventDefault()
              const dir = e.evt.deltaY > 0 ? -0.08 : 0.08
              setScale((s) => Math.min(2.5, Math.max(0.35, s + dir)))
            }}
          >
            <Layer>
              <Rect
                x={0}
                y={0}
                width={widthM * PX_PER_M}
                height={heightM * PX_PER_M}
                fill="rgba(255,255,255,0.55)"
                stroke="rgba(82,82,91,0.4)"
                strokeWidth={2}
                listening={false}
              />
              {gridLines}
              {[...liveElements]
                .filter((el) =>
                  viewMode !== 'live' || zoneFilter === 'ALL'
                    ? true
                    : el.zoneType === zoneFilter || el.kind !== 'ZONE',
                )
                .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
                .map((el) => {
                  const fillBand =
                    viewMode === 'live' ? elementFill(el.locationMap, occByLoc) : null
                  const locIds = el.locationMap ? Object.values(el.locationMap) : []
                  const highlighted =
                    viewMode === 'live' &&
                    locIds.some(
                      (id) =>
                        highlightIds.includes(id) ||
                        pickLocationIds.includes(id) ||
                        putawayHints.includes(id),
                    )
                  return (
                    <Rect
                      key={el.clientKey}
                      id={el.clientKey}
                      x={el.x * PX_PER_M}
                      y={el.y * PX_PER_M}
                      width={el.width * PX_PER_M}
                      height={el.height * PX_PER_M}
                      rotation={el.rotationDeg ?? 0}
                      fill={
                        fillBand
                          ? OCCUPANCY_FILL_COLOR[fillBand]
                          : fillFor(el)
                      }
                      stroke={
                        highlighted
                          ? '#fbbf24'
                          : selectedIds.includes(el.clientKey)
                            ? '#fc5a31'
                            : 'rgba(0,0,0,0.35)'
                      }
                      strokeWidth={highlighted || selectedIds.includes(el.clientKey) ? 2.5 : 1}
                      draggable={liveEdit}
                      onClick={(e) => {
                        if (viewMode === 'live') {
                          const first = locIds[0]
                          if (first && token) {
                            void fetchLayoutBinDetail(token, warehouseId, first).then(setBinDetail)
                          }
                          return
                        }
                        const multi = e.evt.shiftKey || e.evt.metaKey
                        setSelectedIds((prev) =>
                          multi
                            ? prev.includes(el.clientKey)
                              ? prev.filter((id) => id !== el.clientKey)
                              : [...prev, el.clientKey]
                            : [el.clientKey],
                        )
                      }}
                      onDragEnd={(e) => {
                        if (!liveEdit) return
                        const node = e.target
                        setElements((prev) =>
                          prev.map((row) =>
                            row.clientKey === el.clientKey
                              ? {
                                  ...row,
                                  x: snap(node.x() / PX_PER_M),
                                  y: snap(node.y() / PX_PER_M),
                                }
                              : row,
                          ),
                        )
                      }}
                      onTransformEnd={(e) => {
                        if (!liveEdit) return
                        const node = e.target
                        const scaleX = node.scaleX()
                        const scaleY = node.scaleY()
                        node.scaleX(1)
                        node.scaleY(1)
                        setElements((prev) =>
                          prev.map((row) =>
                            row.clientKey === el.clientKey
                              ? {
                                  ...row,
                                  x: snap(node.x() / PX_PER_M),
                                  y: snap(node.y() / PX_PER_M),
                                  width: snap(Math.max(SNAP, (node.width() * scaleX) / PX_PER_M)),
                                  height: snap(Math.max(SNAP, (node.height() * scaleY) / PX_PER_M)),
                                  rotationDeg: node.rotation(),
                                }
                              : row,
                          ),
                        )
                      }}
                    />
                  )
                })}
              {liveElements.map((el) => (
                <Text
                  key={`lbl-${el.clientKey}`}
                  x={el.x * PX_PER_M + 4}
                  y={el.y * PX_PER_M + 4}
                  text={el.name || el.kind}
                  fontSize={11}
                  fill="#171717"
                  listening={false}
                />
              ))}
              {viewMode === 'live' && pickPath.length > 1 ? (
                <Line
                  points={pickPath.flatMap((p) => [p.x * PX_PER_M, p.y * PX_PER_M])}
                  stroke="#fc5a31"
                  strokeWidth={3}
                  dash={[8, 6]}
                  lineCap="round"
                  lineJoin="round"
                  listening={false}
                />
              ) : null}
              {viewMode === 'design' ? (
                <Transformer
                  ref={trRef}
                  rotateEnabled={liveEdit}
                  enabledAnchors={
                    liveEdit
                      ? ['top-left', 'top-right', 'bottom-left', 'bottom-right']
                      : []
                  }
                />
              ) : null}
            </Layer>
          </Stage>

          {/* Minimap */}
          <div className="absolute bottom-3 end-3 rounded-md border border-neutral-300 bg-white/90 p-1 shadow-sm dark:border-neutral-600 dark:bg-neutral-900/90">
            <svg width={120} height={80} viewBox={`0 0 ${widthM} ${heightM}`}>
              <rect width={widthM} height={heightM} fill="#f5f5f5" stroke="#a3a3a3" strokeWidth={0.1} />
              {liveElements.map((el) => (
                <rect
                  key={el.clientKey}
                  x={el.x}
                  y={el.y}
                  width={el.width}
                  height={el.height}
                  fill={selectedIds.includes(el.clientKey) ? '#fc5a31' : '#737373'}
                  opacity={0.7}
                />
              ))}
            </svg>
          </div>
        </div>

        {/* Inspector / bin drawer */}
        <aside className="w-72 shrink-0 overflow-y-auto border-s border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          {viewMode === 'live' && binDetail ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                    Bin
                  </p>
                  <p className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
                    {binDetail.location.code}
                  </p>
                  <p className="text-[12px] text-neutral-500">
                    {binDetail.location.zoneName} · {binDetail.fill} · {binDetail.onHand}
                    {binDetail.location.capacity != null
                      ? ` / ${binDetail.location.capacity}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="text-[12px] text-neutral-500 hover:text-neutral-800"
                  onClick={() => setBinDetail(null)}
                >
                  Close
                </button>
              </div>
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase text-neutral-500">Contents</p>
                <ul className="max-h-40 space-y-1 overflow-y-auto text-[12px]">
                  {binDetail.contents.map((c) => (
                    <li key={c.variantId} className="rounded border border-neutral-200 px-2 py-1 dark:border-neutral-700">
                      <span className="font-medium">{c.title}</span>
                      <span className="text-neutral-500"> · {c.sku} ×{c.onHand}</span>
                    </li>
                  ))}
                  {!binDetail.contents.length ? (
                    <li className="text-neutral-500">Empty</li>
                  ) : null}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase text-neutral-500">
                  FIFO layers
                </p>
                <ul className="max-h-28 space-y-1 overflow-y-auto text-[11px] text-neutral-600">
                  {binDetail.fifoLayers.map((l) => (
                    <li key={l.id}>
                      ×{l.qtyRemaining} · {new Date(l.receivedAt).toLocaleDateString()}
                      {l.expiryDate ? ` · exp ${new Date(l.expiryDate).toLocaleDateString()}` : ''}
                    </li>
                  ))}
                  {!binDetail.fifoLayers.length ? <li>None</li> : null}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase text-neutral-500">
                  Last movements
                </p>
                <ul className="max-h-28 space-y-1 overflow-y-auto text-[11px] text-neutral-600">
                  {binDetail.recentMovements.map((m) => (
                    <li key={m.id}>
                      {m.type} {m.qty} · {new Date(m.createdAt).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-col gap-1">
                <Link
                  className="rounded-md border border-neutral-300 px-2 py-1.5 text-center text-[12px] dark:border-neutral-600"
                  to={`/app/wms/move?to=${binDetail.location.id}`}
                >
                  Move stock
                </Link>
                <Link
                  className="rounded-md border border-neutral-300 px-2 py-1.5 text-center text-[12px] dark:border-neutral-600"
                  to="/app/wms/labels"
                >
                  Print label
                </Link>
                <Link
                  className="rounded-md border border-neutral-300 px-2 py-1.5 text-center text-[12px] dark:border-neutral-600"
                  to="/app/wms/cycle-counts"
                >
                  Count
                </Link>
              </div>
            </div>
          ) : null}
          {viewMode === 'live' && !binDetail ? (
            <p className="text-[12px] text-neutral-500">Select a rack/bin to open the drawer.</p>
          ) : null}
          {viewMode === 'design' ? (
            <>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            Inspector
          </p>
          <label className="mb-2 block text-[12px] text-neutral-600">
            Naming rule
            <input
              className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-[12px] dark:border-neutral-600 dark:bg-neutral-950"
              value={namingRule}
              disabled={!canEdit}
              onChange={(e) => setNamingRule(e.target.value)}
            />
          </label>
          <div className="mb-3 grid grid-cols-2 gap-2">
            <label className="text-[12px] text-neutral-600">
              Width (m)
              <input
                type="number"
                min={5}
                className="mt-1 w-full rounded-md border border-neutral-300 px-2 py-1.5 text-[12px] dark:border-neutral-600 dark:bg-neutral-950"
                value={widthM}
                disabled={!canEdit}
                onChange={(e) => setWidthM(Math.max(5, Number(e.target.value) || 5))}
              />
            </label>
            <label className="text-[12px] text-neutral-600">
              Height (m)
              <input
                type="number"
                min={5}
                className="mt-1 w-full rounded-md border border-neutral-300 px-2 py-1.5 text-[12px] dark:border-neutral-600 dark:bg-neutral-950"
                value={heightM}
                disabled={!canEdit}
                onChange={(e) => setHeightM(Math.max(5, Number(e.target.value) || 5))}
              />
            </label>
          </div>

          {selected.length > 1 ? (
            <div className="mb-3 space-y-1">
              <p className="text-[12px] font-medium">{selected.length} selected</p>
              <div className="flex flex-wrap gap-1">
                {(['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom'] as const).map((m) => (
                  <Button key={m} type="button" size="sm" variant="outline" onClick={() => align(m)}>
                    {m}
                  </Button>
                ))}
                <Button type="button" size="sm" variant="outline" onClick={() => distribute('x')}>
                  Dist. X
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => distribute('y')}>
                  Dist. Y
                </Button>
              </div>
            </div>
          ) : null}

          {!primary ? (
            <p className="text-[12px] text-neutral-500">Select an element to edit.</p>
          ) : (
            <div className="space-y-2">
              <Field
                label="Name"
                value={primary.name ?? ''}
                disabled={!canEdit}
                onChange={(v) => updatePrimary({ name: v })}
              />
              {primary.kind === 'ZONE' || LAYOUT_STORAGE_KINDS.includes(primary.kind as never) ? (
                <label className="block text-[12px] text-neutral-600">
                  Zone
                  <select
                    className="mt-1 w-full rounded-md border border-neutral-300 px-2 py-1.5 text-[12px] dark:border-neutral-600 dark:bg-neutral-950"
                    value={primary.zoneType ?? 'STORAGE'}
                    disabled={!canEdit}
                    onChange={(e) => updatePrimary({ zoneType: e.target.value })}
                  >
                    {ZONE_TYPES.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <Field
                  label="X (m)"
                  type="number"
                  value={String(primary.x)}
                  disabled={!canEdit}
                  onChange={(v) => updatePrimary({ x: snap(Number(v) || 0) })}
                />
                <Field
                  label="Y (m)"
                  type="number"
                  value={String(primary.y)}
                  disabled={!canEdit}
                  onChange={(v) => updatePrimary({ y: snap(Number(v) || 0) })}
                />
                <Field
                  label="W (m)"
                  type="number"
                  value={String(primary.width)}
                  disabled={!canEdit}
                  onChange={(v) => updatePrimary({ width: snap(Math.max(SNAP, Number(v) || SNAP)) })}
                />
                <Field
                  label="H (m)"
                  type="number"
                  value={String(primary.height)}
                  disabled={!canEdit}
                  onChange={(v) => updatePrimary({ height: snap(Math.max(SNAP, Number(v) || SNAP)) })}
                />
              </div>
              {LAYOUT_STORAGE_KINDS.includes(primary.kind as never) ? (
                <RackFields
                  el={primary}
                  disabled={!canEdit}
                  onChange={(config) => updatePrimary({ config })}
                />
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  if (!primary) return
                  clipboard.current = [structuredClone(primary)]
                }}
              >
                <Copy className="size-3.5" />
                Copy
              </Button>
            </div>
          )}

          {previewCodes.length ? (
            <div className="mt-4 rounded-md border border-neutral-200 p-2 dark:border-neutral-700">
              <p className="mb-1 text-[11px] font-semibold uppercase text-neutral-500">
                Code preview
              </p>
              <ul className="max-h-40 space-y-0.5 overflow-y-auto font-mono text-[11px] text-neutral-700 dark:text-neutral-300">
                {previewCodes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          ) : null}
            </>
          ) : null}
        </aside>
      </div>

      {showWizard ? (
        <WizardModal
          step={wizardStep}
          setStep={setWizardStep}
          widthM={widthM}
          heightM={heightM}
          setWidthM={setWidthM}
          setHeightM={setHeightM}
          onPickTemplate={applyTemplate}
          onClose={() => setShowWizard(false)}
        />
      ) : null}
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  disabled,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  type?: string
}) {
  return (
    <label className="block text-[12px] text-neutral-600">
      {label}
      <input
        type={type}
        className="mt-1 w-full rounded-md border border-neutral-300 px-2 py-1.5 text-[12px] dark:border-neutral-600 dark:bg-neutral-950"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

function RackFields({
  el,
  disabled,
  onChange,
}: {
  el: LayoutElementDto
  disabled?: boolean
  onChange: (config: Record<string, unknown>) => void
}) {
  const cfg = (el.config ?? {}) as Record<string, unknown>
  const set = (key: string, value: unknown) => onChange({ ...cfg, [key]: value })
  return (
    <div className="space-y-2 rounded-md border border-neutral-200 p-2 dark:border-neutral-700">
      <p className="text-[11px] font-semibold uppercase text-neutral-500">Rack</p>
      <Field label="Aisle" value={String(cfg.aisle ?? '')} disabled={disabled} onChange={(v) => set('aisle', v)} />
      <div className="grid grid-cols-3 gap-1">
        <Field
          label="Bays"
          type="number"
          value={String(cfg.bayCount ?? 1)}
          disabled={disabled}
          onChange={(v) => set('bayCount', Math.max(1, Number(v) || 1))}
        />
        <Field
          label="Levels"
          type="number"
          value={String(cfg.levelCount ?? 1)}
          disabled={disabled}
          onChange={(v) => set('levelCount', Math.max(1, Number(v) || 1))}
        />
        <Field
          label="Pos/lvl"
          type="number"
          value={String(cfg.positionsPerLevel ?? 1)}
          disabled={disabled}
          onChange={(v) => set('positionsPerLevel', Math.max(1, Number(v) || 1))}
        />
      </div>
      <Field
        label="Max weight kg"
        type="number"
        value={cfg.maxWeightKg == null ? '' : String(cfg.maxWeightKg)}
        disabled={disabled}
        onChange={(v) => set('maxWeightKg', v === '' ? null : Number(v))}
      />
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          checked={cfg.pickable !== false}
          disabled={disabled}
          onChange={(e) => set('pickable', e.target.checked)}
        />
        Pickable
      </label>
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          checked={cfg.isReserve === true}
          disabled={disabled}
          onChange={(e) => set('isReserve', e.target.checked)}
        />
        Reserve
      </label>
    </div>
  )
}

function WizardModal({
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
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-5 shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
        <p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
          Layout setup — step {step + 1} / 4
        </p>
        {step === 0 ? (
          <div className="mt-3 space-y-2">
            <p className="text-[13px] text-neutral-600">Room size (meters)</p>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Width" type="number" value={String(widthM)} onChange={(v) => setWidthM(Number(v) || 20)} />
              <Field label="Height" type="number" value={String(heightM)} onChange={(v) => setHeightM(Number(v) || 15)} />
            </div>
          </div>
        ) : null}
        {step === 1 ? (
          <div className="mt-3 space-y-2">
            <p className="text-[13px] text-neutral-600">Start from a template or blank canvas</p>
            <div className="grid gap-2">
              {(
                [
                  ['blank', 'Start from scratch'],
                  ['stockroom', 'Small stockroom'],
                  ['ecommerce_300', '300 m² e-commerce'],
                  ['fulfillment_900', '900 m² fulfillment center'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={cn(
                    'rounded-lg border px-3 py-2 text-start text-[13px]',
                    'border-neutral-200 hover:border-brand-orange/50 dark:border-neutral-700',
                  )}
                  onClick={() => {
                    onPickTemplate(id)
                    setStep(3)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {step === 2 ? (
          <p className="mt-3 text-[13px] text-neutral-600">
            Drag zones and racks from the left palette. Place Receiving, Packing and Shipping first.
          </p>
        ) : null}
        {step === 3 ? (
          <p className="mt-3 text-[13px] text-neutral-600">
            Review the plan, use Preview codes, then Save draft. Publish comes in the next phase.
          </p>
        ) : null}
        <div className="mt-4 flex justify-between">
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
          <div className="flex gap-2">
            {step > 0 ? (
              <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            ) : null}
            {step < 3 ? (
              <Button type="button" onClick={() => setStep(step + 1)}>
                Next
              </Button>
            ) : (
              <Button type="button" onClick={onClose}>
                Open editor
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
