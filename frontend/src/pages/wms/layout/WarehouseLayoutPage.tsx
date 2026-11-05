import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Circle, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva'
import type Konva from 'konva'

import {
  DEFAULT_LAYOUT_NAMING_RULE,
  LAYOUT_ENTRANCE_ROLE,
  LAYOUT_STORAGE_KINDS,
  isLayoutEntranceMarker,
  pointsBounds,
  polygonAreaM2,
  type LayoutElementDto,
  type LayoutFloorPlanMeta,
  type LayoutPoint,
  type LayoutSnapshotMeta,
  ROOM_STARTERS,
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
import { writeLastWarehouseId } from '@/lib/wms-warehouse'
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
import {
  DESIGNER_ZONE_TYPE,
  buildPaletteItems,
  isEntranceMarker,
  normalizeLayoutElementsForDesigner,
  type PaletteItem,
} from '@/pages/wms/layout/layout-palette-items'
import {
  DeleteElementButton,
  DesignerPalette,
  DesignerToolbar,
  DesignerWizard,
  EmptyCanvasCard,
  InspectorSection,
  LayoutRetryCard,
  LayoutUnavailableCard,
  LiveLegend,
  LiveSearchBar,
  StepperField,
  WarehouseSettingsPanel,
} from '@/pages/wms/layout/designer-chrome'
import {
  defaultRoomPoints,
  dragVertex,
  ensureZonePoints,
  flatPoints,
  insertVertexOnEdge,
  midEdgeLabel,
  roomFromMeta,
  setEdgeLength,
  snapRotation,
  syncElementBounds,
  withRoomMeta,
} from '@/pages/wms/layout/layout-geo'
import { calibrateMetersPerPx, fileToFloorPlan } from '@/pages/wms/layout/floor-plan'
import {
  ValidationIssuesPanel,
  type LayoutUiIssue,
} from '@/pages/wms/layout/ValidationIssuesPanel'

const PX_PER_M = 40
const SNAP = 0.25
const RULER = 28

function newKey() {
  return `el-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function snap(v: number) {
  return Math.round(v / SNAP) * SNAP
}

function isMissingTablesError(msg: string) {
  const m = msg.toLowerCase()
  return (
    m.includes('does not exist') ||
    m.includes('warehouselayout') ||
    m.includes('p2021') ||
    m.includes('layout tables') ||
    (m.includes('relation') && m.includes('exist'))
  )
}

export function WarehouseLayoutPage() {
  const { warehouseId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const { t } = useI18n()
  const canEdit = can('wms.layout') || can('inventory.adjust')

  const modeParam = searchParams.get('mode')
  const [viewMode, setViewMode] = useState<'design' | 'live'>(
    modeParam === 'design' ? 'design' : 'live',
  )

  const [whName, setWhName] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadKey, setLoadKey] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [layoutUnavailable, setLayoutUnavailable] = useState(false)
  const [namingRule, setNamingRule] = useState<string>(DEFAULT_LAYOUT_NAMING_RULE)
  const [widthM, setWidthM] = useState(20)
  const [heightM, setHeightM] = useState(15)
  const [defaultBinCapacity, setDefaultBinCapacity] = useState(10)
  const [scale, setScale] = useState(1)
  const [stagePos, setStagePos] = useState({ x: RULER + 16, y: RULER + 16 })
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [previewCodes, setPreviewCodes] = useState<string[]>([])
  const [diffSummary, setDiffSummary] = useState<string | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [showWizard, setShowWizard] = useState(false)
  const [wizardStep, setWizardStep] = useState(0)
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
  const [draftBadge, setDraftBadge] = useState('Draft')
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [showGrid, setShowGrid] = useState(true)
  const [paletteQuery, setPaletteQuery] = useState('')
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [tool, setTool] = useState<'select' | 'pan'>('select')
  const [hoverTip, setHoverTip] = useState<{ x: number; y: number; text: string } | null>(null)
  const [dragGuide, setDragGuide] = useState<{ x?: number; y?: number } | null>(null)
  const [pulseTick, setPulseTick] = useState(0)
  const [layoutMeta, setLayoutMeta] = useState<LayoutSnapshotMeta>({})
  const [roomPoints, setRoomPoints] = useState<LayoutPoint[]>(() => defaultRoomPoints(20, 15))
  const [selectedRoomVertex, setSelectedRoomVertex] = useState<number | null>(null)
  const [selectedZoneVertex, setSelectedZoneVertex] = useState<number | null>(null)
  const [edgeEdit, setEdgeEdit] = useState<{
    target: 'room' | 'zone'
    edgeIndex: number
    value: string
  } | null>(null)
  const [drawMode, setDrawMode] = useState<'off' | 'room' | 'zone'>('off')
  const [drawPoints, setDrawPoints] = useState<LayoutPoint[]>([])
  const [validationIssues, setValidationIssues] = useState<LayoutUiIssue[]>([])
  const [floorPlan, setFloorPlan] = useState<LayoutFloorPlanMeta | null>(null)
  const [floorImg, setFloorImg] = useState<HTMLImageElement | null>(null)
  const [calibratePts, setCalibratePts] = useState<Array<{ xPx: number; yPx: number }> | null>(
    null,
  )
  const clipboard = useRef<LayoutElementDto[]>([])
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const [stageSize, setStageSize] = useState({ w: 900, h: 640 })
  const roomArea = useMemo(() => polygonAreaM2(roomPoints), [roomPoints])

  const history = useLayoutHistory([])
  const { elements, setElements, replaceWithoutHistory, undo, redo } = history
  const trRef = useRef<Konva.Transformer>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const liveElements = viewMode === 'live' ? publishedElements : elements
  const occByLoc = useMemo(() => occupancyByLocation(occupancyBins), [occupancyBins])
  const liveEdit = viewMode === 'design' && canEdit
  const paletteItems = useMemo(() => buildPaletteItems(), [])

  const selected = useMemo(
    () => elements.filter((e) => selectedIds.includes(e.clientKey)),
    [elements, selectedIds],
  )
  const primary = selected[0] ?? null

  const setMode = useCallback(
    (mode: 'design' | 'live') => {
      setViewMode(mode)
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('mode', mode)
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  useEffect(() => {
    if (modeParam === 'design' || modeParam === 'live') {
      setViewMode(modeParam)
    } else if (!modeParam) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('mode', 'live')
          return next
        },
        { replace: true },
      )
    }
  }, [modeParam, setSearchParams])

  useEffect(() => {
    if (warehouseId) writeLastWarehouseId(warehouseId)
  }, [warehouseId])

  useEffect(() => {
    const el = canvasHostRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      setStageSize({ w: el.clientWidth, h: el.clientHeight })
    })
    ro.observe(el)
    setStageSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [leftOpen, rightOpen, loading])

  useEffect(() => {
    if (!token || !warehouseId) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      setLayoutUnavailable(false)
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
          const snap = bundle.draft?.snapshot
          const meta = (snap?.meta ?? {}) as LayoutSnapshotMeta
          setLayoutMeta(meta)
          const room = roomFromMeta(meta, bundle.layout.widthM, bundle.layout.heightM)
          setRoomPoints(room)
          setFloorPlan((meta.floorPlan as LayoutFloorPlanMeta | null | undefined) ?? null)
          const els = normalizeLayoutElementsForDesigner(snap?.elements ?? []).map((e) =>
            e.kind === 'ZONE' ? ensureZonePoints(e) : e,
          )
          replaceWithoutHistory(els)
          if (bundle.published) {
            setDraftBadge(
              bundle.draft && bundle.draft.version !== bundle.published.version
                ? `Draft v${bundle.draft.version} · Published v${bundle.published.version}`
                : `Published v${bundle.published.version}`,
            )
          } else if (bundle.draft) {
            setDraftBadge(`Draft v${bundle.draft.version}`)
          } else {
            setDraftBadge('Draft')
          }
          if (els.length === 0 && canEdit) setShowWizard(true)
        } catch (layoutErr) {
          if (cancelled) return
          const msg =
            layoutErr instanceof Error ? layoutErr.message : 'Layout API unavailable'
          if (isMissingTablesError(msg)) {
            setLayoutUnavailable(true)
          } else {
            setError(msg)
          }
          replaceWithoutHistory([])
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
  }, [token, warehouseId, replaceWithoutHistory, loadKey, canEdit])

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
        const liveMeta = (live.published?.snapshot?.meta ?? {}) as LayoutSnapshotMeta
        if (liveMeta.room?.points?.length) setRoomPoints(liveMeta.room.points)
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
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : 'Live map failed'
          if (isMissingTablesError(msg)) setLayoutUnavailable(true)
          else setError(msg)
        }
      }
    }
    void refresh()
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
        /* poll fallback */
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
    const timer = setTimeout(() => {
      void searchLayoutOccupancy(token, warehouseId, liveSearch.trim()).then((res) => {
        setHighlightIds(res.locationIds)
      })
    }, 250)
    return () => clearTimeout(timer)
  }, [liveSearch, viewMode, token, warehouseId])

  useEffect(() => {
    if (viewMode !== 'live' || !highlightIds.length) return
    const id = setInterval(() => setPulseTick((n) => n + 1), 600)
    return () => clearInterval(id)
  }, [viewMode, highlightIds.length])

  const fitToScreen = useCallback(() => {
    const pad = 48 + RULER
    const availW = Math.max(200, stageSize.w - pad)
    const availH = Math.max(200, stageSize.h - pad)
    const sx = availW / (widthM * PX_PER_M)
    const sy = availH / (heightM * PX_PER_M)
    const next = Math.min(2.5, Math.max(0.25, Math.min(sx, sy)))
    setScale(next)
    setStagePos({ x: RULER + 16, y: RULER + 16 })
  }, [stageSize, widthM, heightM])

  const buildSnapshot = useCallback(() => {
    const bounds = pointsBounds(roomPoints)
    const meta: LayoutSnapshotMeta = {
      ...withRoomMeta(layoutMeta, roomPoints),
      floorPlan: floorPlan ?? null,
    }
    return {
      snapshot: { elements: normalizeLayoutElementsForDesigner(elements), meta },
      namingRule,
      widthM: Math.max(widthM, Math.ceil(bounds.x + bounds.width) || widthM),
      heightM: Math.max(heightM, Math.ceil(bounds.y + bounds.height) || heightM),
    }
  }, [elements, layoutMeta, roomPoints, floorPlan, namingRule, widthM, heightM])

  useEffect(() => {
    if (!floorPlan?.src) {
      setFloorImg(null)
      return
    }
    const img = new window.Image()
    img.onload = () => setFloorImg(img)
    img.onerror = () => setFloorImg(null)
    img.src = floorPlan.src
  }, [floorPlan?.src])

  const applyRoomStarter = (id: keyof typeof ROOM_STARTERS) => {
    const pts = ROOM_STARTERS[id].map((p) => ({ ...p }))
    setRoomPoints(pts)
    const b = pointsBounds(pts)
    setWidthM(Math.max(5, Math.ceil(b.x + b.width)))
    setHeightM(Math.max(5, Math.ceil(b.y + b.height)))
    setLayoutMeta((m) => withRoomMeta(m, pts))
    setSelectedRoomVertex(null)
  }

  const applyTemplate = (id: LayoutTemplateId) => {
    const tpl = LAYOUT_TEMPLATES.find((t) => t.id === id)
    if (!tpl) return
    setWidthM(tpl.widthM)
    setHeightM(tpl.heightM)
    setNamingRule(tpl.namingRule)
    const meta = (tpl.snapshot.meta ?? { template: id }) as LayoutSnapshotMeta
    const room = roomFromMeta(meta, tpl.widthM, tpl.heightM)
    setLayoutMeta(meta)
    setRoomPoints(room)
    setFloorPlan((meta.floorPlan as LayoutFloorPlanMeta | null | undefined) ?? null)
    replaceWithoutHistory(
      structuredClone(tpl.snapshot.elements).map((e) =>
        e.kind === 'ZONE' ? ensureZonePoints(e) : e,
      ),
    )
    setSelectedIds([])
    setShowWizard(false)
  }

  const save = async () => {
    if (!token || !canEdit) return
    setSaving(true)
    setError(null)
    try {
      await saveWarehouseLayoutDraft(token, warehouseId, buildSnapshot())
      setDiffSummary('Draft saved')
      setValidationIssues([])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const runPreview = async () => {
    if (!token) return
    try {
      const body = buildSnapshot()
      const res = await previewWarehouseLayout(token, warehouseId, {
        snapshot: body.snapshot,
        namingRule: body.namingRule,
      })
      setPreviewCodes(res.codes.slice(0, 40).map((c) => c.code))
      if (res.validationIssues?.length) {
        setValidationIssues(res.validationIssues)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed')
    }
  }

  const runDiff = async () => {
    if (!token || !canEdit) return
    setError(null)
    try {
      await saveWarehouseLayoutDraft(token, warehouseId, buildSnapshot())
      const res = await diffWarehouseLayout(token, warehouseId)
      if (!res.ok || !res.diff) {
        const issues = res.validation?.issues ?? []
        setValidationIssues(issues)
        setDiffSummary(
          `Validation failed: ${issues.map((i) => i.message).join('; ') || 'see issues'}`,
        )
        return
      }
      setValidationIssues([])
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
      await saveWarehouseLayoutDraft(token, warehouseId, buildSnapshot())
      const res = await publishWarehouseLayout(token, warehouseId, {})
      setValidationIssues([])
      setDiffSummary(
        res.diff
          ? `Published v${res.version}: +${res.diff.added.length} −${res.diff.removed.length} ~${res.diff.renamed.length}`
          : `Published v${res.version}`,
      )
      setDraftBadge(`Published v${res.version}`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Publish failed'
      const body =
        e && typeof e === 'object' && 'body' in e
          ? (e as { body?: { issues?: LayoutUiIssue[] } }).body
          : undefined
      if (body?.issues?.length) {
        setValidationIssues(body.issues)
        setDiffSummary('Publish blocked — fix validation issues')
      } else {
        setError(msg)
        setDiffSummary(msg)
      }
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

  const addFromPalette = useCallback(
    (item: PaletteItem, at?: { x: number; y: number }) => {
      const x = at?.x ?? snap(Math.max(0, widthM / 2 - item.defaultW / 2))
      const y = at?.y ?? snap(Math.max(0, heightM / 2 - item.defaultH / 2))
      const isStorage = LAYOUT_STORAGE_KINDS.includes(
        item.kind as (typeof LAYOUT_STORAGE_KINDS)[number],
      )
      let el: LayoutElementDto = {
        clientKey: newKey(),
        kind: item.kind,
        zoneType: item.zoneType ?? (item.kind === 'ZONE' ? DESIGNER_ZONE_TYPE : null),
        name: item.label,
        x,
        y,
        width: item.defaultW,
        height: item.defaultH,
        rotationDeg: 0,
        zIndex: item.kind === 'ZONE' ? 0 : item.entrance ? 3 : 2,
        config: isStorage
          ? {
              aisle: 'A',
              bayCount: item.kind === 'FLOOR_BULK' ? 1 : 4,
              levelCount: item.kind === 'FLOOR_BULK' ? 1 : 3,
              positionsPerLevel: 1,
              pickable: true,
              capacity: defaultBinCapacity,
            }
          : item.entrance
            ? { role: LAYOUT_ENTRANCE_ROLE }
            : item.kind === 'ZONE'
              ? { color: item.defaultColor ?? 'rgba(16, 185, 129, 0.2)' }
              : {},
      }
      if (item.kind === 'ZONE') el = ensureZonePoints(el)
      setElements((prev) => [...prev, el])
      setSelectedIds([el.clientKey])
      setShowWizard(false)
    },
    [widthM, heightM, defaultBinCapacity, setElements],
  )

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const meta = ev.metaKey || ev.ctrlKey
      if (ev.key.toLowerCase() === 'v' && !meta) {
        setTool('select')
        return
      }
      if (ev.key.toLowerCase() === 'h' && !meta) {
        setTool('pan')
        return
      }
      if (ev.key.toLowerCase() === 'r' && !meta && liveEdit) {
        const rack = paletteItems.find((p) => p.kind === 'RACK')
        if (rack) addFromPalette(rack)
        return
      }
      if (ev.key.toLowerCase() === 'z' && !meta && liveEdit) {
        const zone = paletteItems.find((p) => p.kind === 'ZONE' && p.zoneType === 'STORAGE')
        if (zone) addFromPalette(zone)
        return
      }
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
        if (!liveEdit) return
        if (selectedRoomVertex != null && roomPoints.length > 3) {
          ev.preventDefault()
          setRoomPoints((pts) => pts.filter((_, i) => i !== selectedRoomVertex))
          setSelectedRoomVertex(null)
          return
        }
        if (selectedZoneVertex != null && primary?.kind === 'ZONE' && primary.points) {
          if (primary.points.length > 3) {
            ev.preventDefault()
            const pts = primary.points.filter((_, i) => i !== selectedZoneVertex)
            const next = syncElementBounds({ ...primary, points: pts })
            setElements((prev) =>
              prev.map((e) => (e.clientKey === primary.clientKey ? next : e)),
            )
            setSelectedZoneVertex(null)
          }
          return
        }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save intentionally omitted
  }, [selected, selectedIds, nudge, undo, redo, setElements, liveEdit, paletteItems, addFromPalette])

  const deleteBlockedReason = useMemo(() => {
    if (!primary?.locationMap) return null
    const ids = Object.values(primary.locationMap)
    if (!ids.length) return null
    const stocked = occupancyBins.some(
      (b) => ids.includes(b.locationId) && b.fill !== 'empty' && (b.onHand ?? 0) > 0,
    )
    if (stocked) return 'Cannot delete: stock present on mapped locations'
    return null
  }, [primary, occupancyBins])

  const occCounts = useMemo(() => {
    const c = { empty: 0, partial: 0, full: 0, over: 0 }
    for (const b of occupancyBins) {
      if (b.fill in c) c[b.fill as keyof typeof c]++
    }
    return c
  }, [occupancyBins])

  const gridLines = useMemo(() => {
    if (!showGrid) return null
    const lines: ReactNode[] = []
    for (let x = 0; x <= widthM; x += 1) {
      lines.push(
        <Line
          key={`vx-${x}`}
          points={[x * PX_PER_M, 0, x * PX_PER_M, heightM * PX_PER_M]}
          stroke={x % 5 === 0 ? 'rgba(115,115,115,0.28)' : 'rgba(163,163,163,0.12)'}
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
          stroke={y % 5 === 0 ? 'rgba(115,115,115,0.28)' : 'rgba(163,163,163,0.12)'}
          strokeWidth={y % 5 === 0 ? 1 : 0.5}
          listening={false}
        />,
      )
    }
    return lines
  }, [widthM, heightM, showGrid])

  const primaryCodes = useMemo(() => {
    if (!primary) return []
    if (primary.locationMap) {
      return Object.keys(primary.locationMap).slice(0, 12)
    }
    return previewCodes.filter((c) => c.includes(String(primary.config?.aisle ?? ''))).slice(0, 12)
  }, [primary, previewCodes])

  if (loading) {
    return <p className="p-6 text-sm text-[var(--settings-body)]">{t('common.loading')}</p>
  }

  if (layoutUnavailable) {
    return (
      <div className="min-h-[60vh] bg-[var(--settings-surface)] p-6">
        <LayoutUnavailableCard />
      </div>
    )
  }

  if (error && !elements.length && viewMode === 'design' && !whName) {
    return (
      <div className="min-h-[60vh] bg-[var(--settings-surface)] p-6">
        <LayoutRetryCard message={error} onRetry={() => setLoadKey((k) => k + 1)} />
      </div>
    )
  }

  const showEmpty =
    viewMode === 'design' && canEdit && elements.length === 0 && !showWizard

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col bg-[var(--settings-surface)] text-[var(--settings-label)]">
      <DesignerToolbar
        warehouseName={whName}
        draftBadge={draftBadge}
        viewMode={viewMode}
        onViewMode={setMode}
        canEdit={canEdit}
        zoomPct={Math.round(scale * 100)}
        onZoomIn={() => setScale((s) => Math.min(2.5, s + 0.1))}
        onZoomOut={() => setScale((s) => Math.max(0.25, s - 0.1))}
        onFit={fitToScreen}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((g) => !g)}
        onUndo={() => undo()}
        onRedo={() => redo()}
        onTemplates={() => {
          setWizardStep(1)
          setShowWizard(true)
        }}
        onPreview={() => void runPreview()}
        onDiff={() => void runDiff()}
        onSave={() => void save()}
        onPublish={() => void runPublish()}
        saving={saving}
        publishing={publishing}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        onToggleRight={() => setRightOpen((v) => !v)}
        shortcutsOpen={shortcutsOpen}
        onToggleShortcuts={() => setShortcutsOpen((v) => !v)}
      />

      {error ? (
        <LayoutRetryCard message={error} onRetry={() => setLoadKey((k) => k + 1)} />
      ) : null}
      <ValidationIssuesPanel
        issues={validationIssues}
        onSelect={(key) => {
          if (!key) return
          setSelectedIds([key])
          setMode('design')
        }}
      />
      {edgeEdit ? (
        <div className="flex items-center gap-2 border-b border-[var(--settings-border)] bg-[var(--card-bg)] px-3 py-2">
          <span className="text-[12px] text-[var(--settings-body)]">Wall length (m)</span>
          <input
            className="h-8 w-24 rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
            value={edgeEdit.value}
            autoFocus
            onChange={(e) => setEdgeEdit({ ...edgeEdit, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const len = Number(edgeEdit.value)
                if (len > 0 && edgeEdit.target === 'room') {
                  setRoomPoints((pts) => setEdgeLength(pts, edgeEdit.edgeIndex, len))
                }
                setEdgeEdit(null)
              }
              if (e.key === 'Escape') setEdgeEdit(null)
            }}
          />
          <Button type="button" size="sm" onClick={() => {
            const len = Number(edgeEdit.value)
            if (len > 0 && edgeEdit.target === 'room') {
              setRoomPoints((pts) => setEdgeLength(pts, edgeEdit.edgeIndex, len))
            }
            setEdgeEdit(null)
          }}>
            Apply
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEdgeEdit(null)}>
            Cancel
          </Button>
        </div>
      ) : null}
      {diffSummary ? (
        <p className="border-b border-[var(--settings-border)] bg-[var(--settings-primary-soft)] px-3 py-1.5 text-[12px] text-[var(--settings-title)]">
          {diffSummary}
          <button
            type="button"
            className="ms-2 text-[var(--settings-body)] underline"
            onClick={() => setDiffSummary(null)}
          >
            Dismiss
          </button>
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        {leftOpen && viewMode === 'design' ? (
          <DesignerPalette
            items={paletteItems}
            query={paletteQuery}
            onQuery={setPaletteQuery}
            disabled={!liveEdit}
            onPlace={addFromPalette}
          />
        ) : null}

        {leftOpen && viewMode === 'live' ? (
          <aside className="w-[240px] shrink-0 overflow-y-auto border-e border-[var(--settings-border)] bg-[var(--card-bg)] p-3">
            <p className="mb-2 text-[12px] font-semibold text-[var(--settings-title)]">Live filters</p>
            <label className="block text-[12px] text-[var(--settings-body)]">
              Zone
              <select
                className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-2 text-[12px]"
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
              >
                <option value="ALL">All areas</option>
                <option value="STORAGE">Storage area</option>
              </select>
            </label>
            <label className="mt-3 block text-[12px] text-[var(--settings-body)]">
              Wave path
              <div className="mt-1 flex gap-1">
                <input
                  className="h-8 min-w-0 flex-1 rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
                  placeholder="Wave id"
                  value={waveIdInput}
                  onChange={(e) => setWaveIdInput(e.target.value)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!token || !waveIdInput.trim()) return
                    void fetchWavePickPath(token, warehouseId, waveIdInput.trim()).then((res) => {
                      setPickPath(res.stops.map((s) => ({ x: s.x, y: s.y, code: s.code })))
                    })
                  }}
                >
                  Go
                </Button>
              </div>
            </label>
            <p className="mt-3 text-[11px] text-[var(--settings-body)]">
              Open picks: {pickLocationIds.length} · Putaway hints: {putawayHints.length}
            </p>
          </aside>
        ) : null}

        <div
          ref={canvasHostRef}
          className={cn(
            'relative min-w-0 flex-1 overflow-hidden',
            'bg-[radial-gradient(circle_at_1px_1px,rgba(0,0,0,0.07)_1px,transparent_0)] bg-[length:14px_14px]',
            'dark:bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.07)_1px,transparent_0)]',
          )}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-layout-palette')) e.preventDefault()
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (!liveEdit) return
            const raw = e.dataTransfer.getData('application/x-layout-palette')
            if (!raw) return
            try {
              const item = JSON.parse(raw) as PaletteItem
              const stage = stageRef.current
              if (!stage) {
                addFromPalette(item)
                return
              }
              const rect = canvasHostRef.current!.getBoundingClientRect()
              const sx = (e.clientX - rect.left - stagePos.x) / scale / PX_PER_M
              const sy = (e.clientY - rect.top - stagePos.y) / scale / PX_PER_M
              addFromPalette(item, {
                x: snap(sx - item.defaultW / 2),
                y: snap(sy - item.defaultH / 2),
              })
            } catch {
              /* ignore */
            }
          }}
        >
          {/* Meter rulers */}
          <div
            className="pointer-events-none absolute start-0 top-0 z-[5] h-[28px] bg-[var(--card-bg)]/90 border-b border-[var(--settings-border)]"
            style={{ insetInlineEnd: 0, paddingInlineStart: RULER }}
          >
            <div className="relative h-full" style={{ width: widthM * PX_PER_M * scale, marginInlineStart: stagePos.x - RULER }}>
              {Array.from({ length: Math.floor(widthM) + 1 }, (_, i) => (
                <span
                  key={i}
                  className="absolute top-1 text-[9px] tabular-nums text-[var(--settings-body)]"
                  style={{ left: i * PX_PER_M * scale }}
                >
                  {i}m
                </span>
              ))}
            </div>
          </div>
          <div
            className="pointer-events-none absolute start-0 top-0 z-[5] w-[28px] bg-[var(--card-bg)]/90 border-e border-[var(--settings-border)]"
            style={{ insetBlockEnd: 0, paddingBlockStart: RULER }}
          >
            <div className="relative w-full" style={{ height: heightM * PX_PER_M * scale, marginTop: stagePos.y - RULER }}>
              {Array.from({ length: Math.floor(heightM) + 1 }, (_, i) => (
                <span
                  key={i}
                  className="absolute start-0.5 text-[9px] tabular-nums text-[var(--settings-body)]"
                  style={{ top: i * PX_PER_M * scale }}
                >
                  {i}
                </span>
              ))}
            </div>
          </div>

          {viewMode === 'live' ? <LiveSearchBar value={liveSearch} onChange={setLiveSearch} /> : null}
          {viewMode === 'live' ? <LiveLegend counts={occCounts} /> : null}

          <Stage
            ref={stageRef}
            width={stageSize.w}
            height={stageSize.h}
            scaleX={scale}
            scaleY={scale}
            x={stagePos.x}
            y={stagePos.y}
            draggable={tool === 'pan' || viewMode === 'live'}
            onDragEnd={(e) => {
              if (e.target === stageRef.current) {
                setStagePos({ x: e.target.x(), y: e.target.y() })
              }
            }}
            onMouseDown={(e) => {
              if (e.target === e.target.getStage()) {
                setSelectedIds([])
                setSelectedRoomVertex(null)
                setSelectedZoneVertex(null)
              }
            }}
            onClick={(e) => {
              if (!liveEdit || drawMode === 'off') return
              if (e.target !== e.target.getStage() && e.target.getClassName() !== 'Line') return
              const stage = stageRef.current
              const pos = stage?.getPointerPosition()
              if (!pos) return
              const pt = {
                x: snap((pos.x - stagePos.x) / scale / PX_PER_M),
                y: snap((pos.y - stagePos.y) / scale / PX_PER_M),
              }
              setDrawPoints((prev) => [...prev, pt])
            }}
            onDblClick={() => {
              if (!liveEdit || drawMode === 'off' || drawPoints.length < 3) return
              if (drawMode === 'room') {
                setRoomPoints(drawPoints)
                const b = pointsBounds(drawPoints)
                setWidthM(Math.max(5, Math.ceil(b.x + b.width)))
                setHeightM(Math.max(5, Math.ceil(b.y + b.height)))
              } else if (drawMode === 'zone') {
                const b = pointsBounds(drawPoints)
                const el = syncElementBounds({
                  clientKey: newKey(),
                  kind: 'ZONE',
                  zoneType: 'STORAGE',
                  name: 'Zone',
                  x: b.x,
                  y: b.y,
                  width: b.width,
                  height: b.height,
                  points: drawPoints,
                  zIndex: 0,
                })
                setElements((prev) => [...prev, el])
                setSelectedIds([el.clientKey])
              }
              setDrawPoints([])
              setDrawMode('off')
            }}
            onWheel={(e) => {
              e.evt.preventDefault()
              const dir = e.evt.deltaY > 0 ? -0.08 : 0.08
              setScale((s) => Math.min(2.5, Math.max(0.25, s + dir)))
            }}
          >
            <Layer>
              {floorImg && floorPlan ? (
                <KonvaImage
                  image={floorImg}
                  x={floorPlan.x * PX_PER_M}
                  y={floorPlan.y * PX_PER_M}
                  width={floorPlan.naturalWidthPx * floorPlan.metersPerPx * PX_PER_M}
                  height={floorPlan.naturalHeightPx * floorPlan.metersPerPx * PX_PER_M}
                  opacity={floorPlan.opacity}
                  listening={!floorPlan.locked && liveEdit}
                  onClick={() => {
                    if (!calibratePts) return
                    const stage = stageRef.current
                    const pos = stage?.getPointerPosition()
                    if (!pos || !floorPlan) return
                    const next = [...calibratePts, { xPx: pos.x, yPx: pos.y }]
                    if (next.length >= 2) {
                      const real = window.prompt('Real distance between the two points (meters)?', '5')
                      const meters = Number(real)
                      if (meters > 0) {
                        const mpp =
                          calibrateMetersPerPx(
                            {
                              xPx: next[0]!.xPx / scale,
                              yPx: next[0]!.yPx / scale,
                            },
                            {
                              xPx: next[1]!.xPx / scale,
                              yPx: next[1]!.yPx / scale,
                            },
                            meters,
                          ) / PX_PER_M
                        setFloorPlan({ ...floorPlan, metersPerPx: mpp })
                      }
                      setCalibratePts(null)
                    } else {
                      setCalibratePts(next)
                    }
                  }}
                />
              ) : null}
              <Line
                points={flatPoints(roomPoints, PX_PER_M)}
                closed
                fill="rgba(255,255,255,0.55)"
                stroke="rgba(82,82,91,0.65)"
                strokeWidth={2}
                listening={false}
              />
              <Text
                x={4}
                y={-18}
                text={`${roomArea.toFixed(1)} m² · ${roomPoints.length} sides`}
                fontSize={11}
                fill="#737373"
                listening={false}
              />
              {roomPoints.map((p, i) => {
                const q = roomPoints[(i + 1) % roomPoints.length]!
                const mid = midEdgeLabel(p, q)
                return (
                  <Text
                    key={`elen-${i}`}
                    x={mid.x * PX_PER_M}
                    y={mid.y * PX_PER_M - 10}
                    text={`${mid.len.toFixed(2)} m`}
                    fontSize={10}
                    fill="#525252"
                    listening={false}
                  />
                )
              })}
              {liveEdit
                ? roomPoints.map((p, i) => (
                    <Circle
                      key={`rv-${i}`}
                      x={p.x * PX_PER_M}
                      y={p.y * PX_PER_M}
                      radius={selectedRoomVertex === i ? 7 : 5}
                      fill={selectedRoomVertex === i ? '#f05a28' : '#fff'}
                      stroke="#404040"
                      strokeWidth={1.5}
                      draggable
                      onClick={(e) => {
                        e.cancelBubble = true
                        setSelectedRoomVertex(i)
                        setSelectedIds([])
                      }}
                      onDblClick={(e) => {
                        e.cancelBubble = true
                      }}
                      onDragMove={(e) => {
                        const nx = snap(e.target.x() / PX_PER_M)
                        const ny = snap(e.target.y() / PX_PER_M)
                        const free = e.evt.shiftKey
                        setRoomPoints((pts) =>
                          dragVertex(pts, i, { x: nx, y: ny }, { freeAngle: free }),
                        )
                      }}
                    />
                  ))
                : null}
              {liveEdit
                ? roomPoints.map((p, i) => {
                    const q = roomPoints[(i + 1) % roomPoints.length]!
                    return (
                      <Line
                        key={`redge-${i}`}
                        points={[p.x * PX_PER_M, p.y * PX_PER_M, q.x * PX_PER_M, q.y * PX_PER_M]}
                        stroke="transparent"
                        strokeWidth={12}
                        onDblClick={(e) => {
                          e.cancelBubble = true
                          setRoomPoints((pts) => insertVertexOnEdge(pts, i))
                        }}
                        onClick={(e) => {
                          e.cancelBubble = true
                          setEdgeEdit({
                            target: 'room',
                            edgeIndex: i,
                            value: midEdgeLabel(p, q).len.toFixed(2),
                          })
                        }}
                      />
                    )
                  })
                : null}
              {drawPoints.length ? (
                <Line
                  points={flatPoints(drawPoints, PX_PER_M)}
                  stroke="#f05a28"
                  strokeWidth={2}
                  dash={[6, 4]}
                  listening={false}
                />
              ) : null}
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
                  const pulse = highlighted && pulseTick % 2 === 0
                  const isStorage = LAYOUT_STORAGE_KINDS.includes(
                    el.kind as (typeof LAYOUT_STORAGE_KINDS)[number],
                  )
                  const bayCount = Number(el.config?.bayCount ?? 0)
                  const levelCount = Number(el.config?.levelCount ?? 0)
                  const tipCodes = el.locationMap
                    ? Object.keys(el.locationMap)
                    : []
                  const tipText =
                    tipCodes.length > 0
                      ? tipCodes.length === 1
                        ? tipCodes[0]!
                        : `${tipCodes[0]} … ${tipCodes[tipCodes.length - 1]} (${tipCodes.length})`
                      : el.name || el.kind

                  const zonePts = el.kind === 'ZONE' && el.points && el.points.length >= 3 ? el.points : null
                  const fill = fillBand ? OCCUPANCY_FILL_COLOR[fillBand] : fillFor(el)
                  const stroke = pulse
                    ? '#fbbf24'
                    : selectedIds.includes(el.clientKey)
                      ? '#f05a28'
                      : 'rgba(0,0,0,0.28)'
                  const strokeW = pulse || selectedIds.includes(el.clientKey) ? 2.5 : 1

                  const onSelectEl = (e: Konva.KonvaEventObject<MouseEvent>) => {
                    if (viewMode === 'live') {
                      const first = locIds[0]
                      if (first && token) {
                        void fetchLayoutBinDetail(token, warehouseId, first).then(setBinDetail)
                        if (!rightOpen) setRightOpen(true)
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
                    setSelectedRoomVertex(null)
                  }

                  return (
                    <Group key={el.clientKey}>
                      {zonePts ? (
                        <Line
                          id={el.clientKey}
                          points={flatPoints(zonePts, PX_PER_M)}
                          closed
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={strokeW}
                          onClick={onSelectEl}
                          onMouseEnter={(e) => {
                            const pos = e.target.getStage()?.getPointerPosition()
                            if (pos) setHoverTip({ x: pos.x, y: pos.y, text: tipText })
                          }}
                          onMouseLeave={() => setHoverTip(null)}
                        />
                      ) : (
                      <Rect
                        id={el.clientKey}
                        width={el.width * PX_PER_M}
                        height={el.height * PX_PER_M}
                        offsetX={(el.width * PX_PER_M) / 2}
                        offsetY={(el.height * PX_PER_M) / 2}
                        x={el.x * PX_PER_M + (el.width * PX_PER_M) / 2}
                        y={el.y * PX_PER_M + (el.height * PX_PER_M) / 2}
                        rotation={el.rotationDeg ?? 0}
                        cornerRadius={3}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={strokeW}
                        draggable={liveEdit && tool === 'select'}
                        onMouseEnter={(e) => {
                          const stage = e.target.getStage()
                          const pos = stage?.getPointerPosition()
                          if (pos) setHoverTip({ x: pos.x, y: pos.y, text: tipText })
                        }}
                        onMouseLeave={() => setHoverTip(null)}
                        onClick={onSelectEl}
                        onDragMove={(e) => {
                          if (!liveEdit) return
                          const node = e.target
                          const sx = snap((node.x() - (el.width * PX_PER_M) / 2) / PX_PER_M)
                          const sy = snap((node.y() - (el.height * PX_PER_M) / 2) / PX_PER_M)
                          setDragGuide({ x: sx, y: sy })
                        }}
                        onDragEnd={(e) => {
                          if (!liveEdit) return
                          setDragGuide(null)
                          const node = e.target
                          const nx = snap((node.x() - (el.width * PX_PER_M) / 2) / PX_PER_M)
                          const ny = snap((node.y() - (el.height * PX_PER_M) / 2) / PX_PER_M)
                          setElements((prev) =>
                            prev.map((row) =>
                              row.clientKey === el.clientKey ? { ...row, x: nx, y: ny } : row,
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
                          const free = Boolean((e.evt as MouseEvent).shiftKey)
                          const rot = snapRotation(node.rotation(), 15, free)
                          node.rotation(rot)
                          const newW = snap(Math.max(SNAP, (node.width() * scaleX) / PX_PER_M))
                          const newH = snap(Math.max(SNAP, (node.height() * scaleY) / PX_PER_M))
                          const nx = snap(node.x() / PX_PER_M - newW / 2)
                          const ny = snap(node.y() / PX_PER_M - newH / 2)
                          setElements((prev) =>
                            prev.map((row) =>
                              row.clientKey === el.clientKey
                                ? {
                                    ...row,
                                    x: nx,
                                    y: ny,
                                    width: newW,
                                    height: newH,
                                    rotationDeg: rot,
                                  }
                                : row,
                            ),
                          )
                        }}
                      />
                      )}
                      {liveEdit &&
                      selectedIds.includes(el.clientKey) &&
                      zonePts
                        ? zonePts.map((p, vi) => (
                            <Circle
                              key={`zv-${el.clientKey}-${vi}`}
                              x={p.x * PX_PER_M}
                              y={p.y * PX_PER_M}
                              radius={selectedZoneVertex === vi ? 6 : 4}
                              fill={selectedZoneVertex === vi ? '#f05a28' : '#fff'}
                              stroke="#404040"
                              strokeWidth={1}
                              draggable
                              onClick={(e) => {
                                e.cancelBubble = true
                                setSelectedZoneVertex(vi)
                              }}
                              onDragMove={(e) => {
                                const nx = snap(e.target.x() / PX_PER_M)
                                const ny = snap(e.target.y() / PX_PER_M)
                                const free = e.evt.shiftKey
                                const pts = dragVertex(zonePts, vi, { x: nx, y: ny }, { freeAngle: free })
                                const sp = pts[vi]!
                                e.target.position({ x: sp.x * PX_PER_M, y: sp.y * PX_PER_M })
                                setElements((rows) =>
                                  rows.map((row) =>
                                    row.clientKey === el.clientKey
                                      ? syncElementBounds({ ...row, points: pts })
                                      : row,
                                  ),
                                )
                              }}
                            />
                          ))
                        : null}
                      {isStorage && bayCount > 1
                        ? Array.from({ length: bayCount - 1 }, (_, i) => (
                            <Line
                              key={`bay-${el.clientKey}-${i}`}
                              points={[
                                (el.x + ((i + 1) / bayCount) * el.width) * PX_PER_M,
                                el.y * PX_PER_M,
                                (el.x + ((i + 1) / bayCount) * el.width) * PX_PER_M,
                                (el.y + el.height) * PX_PER_M,
                              ]}
                              stroke="rgba(255,255,255,0.45)"
                              strokeWidth={1}
                              listening={false}
                            />
                          ))
                        : null}
                      {isStorage && levelCount > 0 ? (
                        <Text
                          x={el.x * PX_PER_M + el.width * PX_PER_M - 28}
                          y={el.y * PX_PER_M + 2}
                          text={`${levelCount}L`}
                          fontSize={10}
                          fontStyle="bold"
                          fill="#fff"
                          listening={false}
                        />
                      ) : null}
                      <Text
                        x={el.x * PX_PER_M + 6}
                        y={el.y * PX_PER_M + 6}
                        text={el.name || el.kind}
                        fontSize={el.kind === 'ZONE' ? 12 : 11}
                        fontStyle={el.kind === 'ZONE' ? 'bold' : 'normal'}
                        fill="#171717"
                        listening={false}
                      />
                    </Group>
                  )
                })}
              {dragGuide?.x != null ? (
                <Line
                  points={[
                    dragGuide.x * PX_PER_M,
                    0,
                    dragGuide.x * PX_PER_M,
                    heightM * PX_PER_M,
                  ]}
                  stroke="rgba(240,90,40,0.55)"
                  dash={[4, 4]}
                  listening={false}
                />
              ) : null}
              {dragGuide?.y != null ? (
                <Line
                  points={[
                    0,
                    dragGuide.y * PX_PER_M,
                    widthM * PX_PER_M,
                    dragGuide.y * PX_PER_M,
                  ]}
                  stroke="rgba(240,90,40,0.55)"
                  dash={[4, 4]}
                  listening={false}
                />
              ) : null}
              {viewMode === 'live' && pickPath.length > 1 ? (
                <Line
                  points={pickPath.flatMap((p) => [p.x * PX_PER_M, p.y * PX_PER_M])}
                  stroke="#f05a28"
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

          {hoverTip ? (
            <div
              className="pointer-events-none absolute z-20 rounded-md border border-[var(--settings-border)] bg-[var(--card-bg)] px-2 py-1 text-[11px] text-[var(--settings-label)] shadow-md"
              style={{ left: hoverTip.x + 12, top: hoverTip.y + 12 }}
            >
              {hoverTip.text}
            </div>
          ) : null}

          {showEmpty ? (
            <EmptyCanvasCard
              onTemplate={applyTemplate}
              onScratch={() => {
                setShowWizard(false)
                setElements((prev) => prev)
              }}
            />
          ) : null}

          <div className="absolute bottom-3 end-3 rounded-lg border border-[var(--settings-border)] bg-[var(--card-bg)]/95 p-1 shadow-sm">
            <svg width={120} height={80} viewBox={`0 0 ${widthM} ${heightM}`}>
              <rect
                width={widthM}
                height={heightM}
                fill="var(--settings-hover)"
                stroke="var(--settings-border)"
                strokeWidth={0.1}
              />
              {liveElements.map((el) => (
                <rect
                  key={el.clientKey}
                  x={el.x}
                  y={el.y}
                  width={el.width}
                  height={el.height}
                  fill={selectedIds.includes(el.clientKey) ? '#f05a28' : '#737373'}
                  opacity={0.7}
                  rx={0.15}
                />
              ))}
            </svg>
          </div>
        </div>

        {rightOpen ? (
          <aside className="flex w-[300px] shrink-0 flex-col overflow-y-auto border-s border-[var(--settings-border)] bg-[var(--card-bg)] p-3">
            {viewMode === 'live' && binDetail ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium text-[var(--settings-nav-group)]">Bin</p>
                    <p className="text-[15px] font-semibold text-[var(--settings-title)]">
                      {binDetail.location.code}
                    </p>
                    <p className="text-[12px] text-[var(--settings-body)]">
                      {binDetail.location.zoneName} · {binDetail.fill} · {binDetail.onHand}
                      {binDetail.location.capacity != null
                        ? ` / ${binDetail.location.capacity}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="text-[12px] text-[var(--settings-body)]"
                    onClick={() => setBinDetail(null)}
                  >
                    Close
                  </button>
                </div>
                <ul className="max-h-40 space-y-1 overflow-y-auto text-[12px]">
                  {binDetail.contents.map((c) => (
                    <li
                      key={c.variantId}
                      className="rounded-md border border-[var(--settings-border)] px-2 py-1"
                    >
                      <span className="font-medium">{c.title}</span>
                      <span className="text-[var(--settings-body)]">
                        {' '}
                        · {c.sku} ×{c.onHand}
                      </span>
                    </li>
                  ))}
                  {!binDetail.contents.length ? (
                    <li className="text-[var(--settings-body)]">Empty</li>
                  ) : null}
                </ul>
                <div className="flex flex-col gap-1">
                  <Link
                    className="rounded-md border border-[var(--settings-border)] px-2 py-1.5 text-center text-[12px]"
                    to={`/app/wms/move?to=${binDetail.location.id}`}
                  >
                    Move stock
                  </Link>
                  <Link
                    className="rounded-md border border-[var(--settings-border)] px-2 py-1.5 text-center text-[12px]"
                    to="/app/wms/labels"
                  >
                    Print label
                  </Link>
                </div>
              </div>
            ) : null}
            {viewMode === 'live' && !binDetail ? (
              <p className="text-[12px] text-[var(--settings-body)]">
                Select a rack or bin to open details.
              </p>
            ) : null}

            {viewMode === 'design' ? (
              <>
                {!primary ? (
                  <div className="space-y-4">
                  <WarehouseSettingsPanel
                    widthM={widthM}
                    heightM={heightM}
                    namingRule={namingRule}
                    defaultBinCapacity={defaultBinCapacity}
                    canEdit={canEdit}
                    onWidth={setWidthM}
                    onHeight={setHeightM}
                    onNaming={setNamingRule}
                    onCapacity={setDefaultBinCapacity}
                  />
                  <div>
                    <p className="mb-1.5 text-[12px] font-semibold text-[var(--settings-title)]">
                      Room shape · {roomArea.toFixed(1)} m²
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ['rectangle', 'Rectangle'],
                          ['l_shape', 'L'],
                          ['u_shape', 'U'],
                          ['trapezoid', 'Trapezoid'],
                          ['triangle', 'Triangle'],
                        ] as const
                      ).map(([id, label]) => (
                        <Button
                          key={id}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!canEdit}
                          onClick={() => applyRoomStarter(id)}
                        >
                          {label}
                        </Button>
                      ))}
                      <Button
                        type="button"
                        size="sm"
                        variant={drawMode === 'room' ? undefined : 'outline'}
                        disabled={!canEdit}
                        onClick={() => {
                          setDrawMode((m) => (m === 'room' ? 'off' : 'room'))
                          setDrawPoints([])
                        }}
                      >
                        {drawMode === 'room' ? 'Drawing…' : 'Draw polygon'}
                      </Button>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--settings-body)]">
                      Drag vertices · double-click edge to add · Delete removes vertex · Shift =
                      free angle
                    </p>
                  </div>
                  <div>
                    <p className="mb-1.5 text-[12px] font-semibold text-[var(--settings-title)]">
                      Floor plan background
                    </p>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,application/pdf"
                      disabled={!canEdit}
                      className="block w-full text-[11px]"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (!f) return
                        void fileToFloorPlan(f)
                          .then((fp) => setFloorPlan(fp))
                          .catch((err) =>
                            setError(err instanceof Error ? err.message : 'Upload failed'),
                          )
                      }}
                    />
                    {floorPlan ? (
                      <div className="mt-2 space-y-2">
                        <label className="block text-[12px] text-[var(--settings-body)]">
                          Opacity
                          <input
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={floorPlan.opacity}
                            onChange={(e) =>
                              setFloorPlan({ ...floorPlan, opacity: Number(e.target.value) })
                            }
                            className="mt-1 w-full"
                          />
                        </label>
                        <label className="flex items-center gap-2 text-[12px]">
                          <input
                            type="checkbox"
                            checked={floorPlan.locked}
                            onChange={(e) =>
                              setFloorPlan({ ...floorPlan, locked: e.target.checked })
                            }
                          />
                          Lock background
                        </label>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setCalibratePts([])}
                        >
                          {calibratePts ? 'Click 2 points on plan…' : 'Set scale (2 points)'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setFloorPlan(null)}
                        >
                          Remove
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!canEdit}
                    onClick={() => {
                      setDrawMode((m) => (m === 'zone' ? 'off' : 'zone'))
                      setDrawPoints([])
                    }}
                  >
                    {drawMode === 'zone' ? 'Drawing zone…' : 'Draw zone polygon'}
                  </Button>
                  </div>
                ) : (
                  <div>
                    <InspectorSection title="General">
                      <label className="block text-[12px] text-[var(--settings-body)]">
                        Name
                        <input
                          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
                          value={primary.name ?? ''}
                          disabled={!canEdit}
                          onChange={(e) => updatePrimary({ name: e.target.value })}
                        />
                      </label>
                      {primary.kind === 'ZONE' ? (
                        <label className="block text-[12px] text-[var(--settings-body)]">
                          Color
                          <input
                            type="color"
                            className="mt-1 h-8 w-full cursor-pointer rounded-md border border-[var(--settings-border)] bg-[var(--settings-surface)] px-1"
                            disabled={!canEdit}
                            value={(() => {
                              const raw = String(
                                (primary.config as Record<string, unknown> | undefined)?.color ??
                                  '#10b981',
                              )
                              const m = raw.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
                              if (!m) return '#10b981'
                              return `#${[m[1], m[2], m[3]]
                                .map((n) => Number(n).toString(16).padStart(2, '0'))
                                .join('')}`
                            })()}
                            onChange={(e) => {
                              const hex = e.target.value
                              const r = parseInt(hex.slice(1, 3), 16)
                              const g = parseInt(hex.slice(3, 5), 16)
                              const b = parseInt(hex.slice(5, 7), 16)
                              updatePrimary({
                                zoneType: DESIGNER_ZONE_TYPE,
                                config: {
                                  ...(primary.config as Record<string, unknown>),
                                  color: `rgba(${r}, ${g}, ${b}, 0.2)`,
                                },
                              })
                            }}
                          />
                        </label>
                      ) : null}
                      {isEntranceMarker(primary) || isLayoutEntranceMarker(primary) ? (
                        <p className="text-[11px] text-[var(--settings-body)]">
                          Entrance / dock — origin for putaway suggestions and pick paths.
                        </p>
                      ) : null}
                    </InspectorSection>
                    <InspectorSection title="Dimensions">
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            ['X', 'x'],
                            ['Y', 'y'],
                            ['W', 'width'],
                            ['H', 'height'],
                          ] as const
                        ).map(([label, key]) => (
                          <label key={key} className="text-[12px] text-[var(--settings-body)]">
                            {label} (m)
                            <input
                              type="number"
                              step={0.25}
                              className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
                              value={primary[key]}
                              disabled={!canEdit}
                              onChange={(e) =>
                                updatePrimary({
                                  [key]: snap(Math.max(key === 'x' || key === 'y' ? 0 : SNAP, Number(e.target.value) || 0)),
                                })
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </InspectorSection>
                    {LAYOUT_STORAGE_KINDS.includes(primary.kind as never) ? (
                      <InspectorSection title="Storage">
                        <label className="block text-[12px] text-[var(--settings-body)]">
                          Rotation (°)
                          <input
                            type="number"
                            step={15}
                            className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
                            value={primary.rotationDeg ?? 0}
                            disabled={!canEdit}
                            onChange={(e) =>
                              updatePrimary({
                                rotationDeg: snapRotation(Number(e.target.value) || 0, 15, false),
                              })
                            }
                            onBlur={(e) => {
                              if (e.target.value.includes('.')) return
                            }}
                            title="Hold Shift on the rotate handle for free angles"
                          />
                        </label>
                        <label className="block text-[12px] text-[var(--settings-body)]">
                          Aisle
                          <input
                            className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
                            value={String(primary.config?.aisle ?? '')}
                            disabled={!canEdit}
                            onChange={(e) =>
                              updatePrimary({
                                config: { ...(primary.config ?? {}), aisle: e.target.value },
                              })
                            }
                          />
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          <StepperField
                            label="Bays"
                            value={Number(primary.config?.bayCount ?? 1)}
                            disabled={!canEdit}
                            onChange={(n) =>
                              updatePrimary({
                                config: { ...(primary.config ?? {}), bayCount: n },
                              })
                            }
                          />
                          <StepperField
                            label="Levels"
                            value={Number(primary.config?.levelCount ?? 1)}
                            disabled={!canEdit}
                            onChange={(n) =>
                              updatePrimary({
                                config: { ...(primary.config ?? {}), levelCount: n },
                              })
                            }
                          />
                          <StepperField
                            label="Pos"
                            value={Number(primary.config?.positionsPerLevel ?? 1)}
                            disabled={!canEdit}
                            onChange={(n) =>
                              updatePrimary({
                                config: { ...(primary.config ?? {}), positionsPerLevel: n },
                              })
                            }
                          />
                        </div>
                      </InspectorSection>
                    ) : null}
                    <InspectorSection title="Codes" defaultOpen={Boolean(primaryCodes.length)}>
                      {primaryCodes.length ? (
                        <ul className="max-h-32 space-y-0.5 overflow-y-auto font-mono text-[11px] text-[var(--settings-label)]">
                          {primaryCodes.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-[var(--settings-body)]">
                          Run Preview codes to generate a sample list.
                        </p>
                      )}
                    </InspectorSection>
                    <DeleteElementButton
                      disabled={!canEdit}
                      reason={deleteBlockedReason}
                      onClick={() => {
                        if (!primary) return
                        setElements((prev) =>
                          prev.filter((e) => e.clientKey !== primary.clientKey),
                        )
                        setSelectedIds([])
                      }}
                    />
                  </div>
                )}
                {previewCodes.length && !primary ? (
                  <div className="mt-4 rounded-lg border border-[var(--settings-border)] p-2">
                    <p className="mb-1 text-[11px] font-medium text-[var(--settings-nav-group)]">
                      Code preview
                    </p>
                    <ul className="max-h-36 space-y-0.5 overflow-y-auto font-mono text-[11px]">
                      {previewCodes.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : null}
          </aside>
        ) : null}
      </div>

      {showWizard ? (
        <DesignerWizard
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
