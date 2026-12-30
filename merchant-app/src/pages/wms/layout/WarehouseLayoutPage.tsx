import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'

import {
  DEFAULT_LAYOUT_NAMING_RULE,
  LAYOUT_STORAGE_KINDS,
  pointsBounds,
  polygonAreaM2,
  type LayoutElementDto,
  type LayoutFloorPlanMeta,
  type LayoutPoint,
  type LayoutSnapshotMeta,
} from '@afterlead/shared'
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  useRetainedValue,
  FilterSelect,
  FilterSelectItem,
  useConfirm,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { WarehouseLayoutSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n } from '@/lib/i18n'
import { fetchWarehouses } from '@/lib/inventory-api'
import { useMyAccess } from '@/lib/use-my-access'
import {
  checkLayoutRemoval,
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
import { writeLastWarehouseId } from '@/lib/wms-warehouse'
import {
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
  DeleteElementButton,
  type DesignerViewMode,
} from '@/pages/wms/layout/designer-chrome'

const Layout3DView = lazy(() => import('@/pages/wms/layout/designer/Layout3DView'))
import { ArrayDialog } from '@/pages/wms/layout/designer/ArrayDialog'
import { ContextToolbar } from '@/pages/wms/layout/designer/ContextToolbar'
import { ElementGraphics } from '@/pages/wms/layout/designer/ElementGraphics'
import { HistoryPanel } from '@/pages/wms/layout/designer/HistoryPanel'
import { LayersPanel } from '@/pages/wms/layout/designer/LayersPanel'
import { CHROME, usableCanvasRect } from '@/pages/wms/layout/designer/chromeInsets'
import { LayoutStage, PX_PER_M, RULER } from '@/pages/wms/layout/designer/LayoutStage'
import { LeftToolbar } from '@/pages/wms/layout/designer/LeftToolbar'
import { RoomDrawHud } from '@/pages/wms/layout/designer/RoomDrawHud'
import { RoomShapeDialog } from '@/pages/wms/layout/designer/RoomShapeDialog'
import {
  RoomSummaryCard,
  RoomWallInspector,
} from '@/pages/wms/layout/designer/RoomWallInspector'
import { StatusBar } from '@/pages/wms/layout/designer/StatusBar'
import { DesignerTour, markTourDone, shouldShowTour } from '@/pages/wms/layout/designer/Tour'
import { newClientKey } from '@/pages/wms/layout/designer/factory'
import {
  deleteRoomVertex,
  perimeterM,
  pointFromPolar,
  resizeWall,
} from '@/pages/wms/layout/designer/roomCad'
import { parseLengthInput } from '@/pages/wms/layout/designer/units'
import {
  nextFreeAisleSequence,
  rackDisplayName,
} from '@/pages/wms/layout/designer/rackNaming'
import {
  DEFAULT_CAD,
  type LengthUnit,
} from '@/pages/wms/layout/designer/units'
import {
  emptyDocument,
  useLabeledHistory,
  type LayoutDocument,
} from '@/pages/wms/layout/designer/useLabeledHistory'
import { isPlacementTool, toolByShortcut, type DesignerTool } from '@/pages/wms/layout/designer/tools'
import {
  ensureZonePoints,
  flatPoints,
  roomFromMeta,
  withRoomMeta,
} from '@/pages/wms/layout/layout-geo'
import { Stage as KonvaStage, Layer as KonvaLayer, Line as KonvaLine } from 'react-konva'
import { normalizeLayoutElementsForDesigner } from '@/pages/wms/layout/layout-palette-items'
import { buildLayoutTemplate, type LayoutTemplateId } from '@/pages/wms/layout/layout-templates'
import { layoutElementLabel, localizeLayoutName } from '@/pages/wms/layout/layout-names'
import {
  OCCUPANCY_FILL_COLOR,
  elementFill,
  occupancyByLocation,
} from '@/pages/wms/layout/live-occupancy'
import {
  ValidationIssuesPanel,
  type LayoutUiIssue,
} from '@/pages/wms/layout/ValidationIssuesPanel'
import { cn } from '@/lib/utils'
import '@/pages/wms/layout/designer.css'

const GRID_M = 0.5
const MIN_AISLE = 1.2
const NUDGE = 0.1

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
  const { t } = useI18n()
  const confirm = useConfirm()
  const { can } = useMyAccess(token)
  const canEdit = can('warehouse.locations.layout') || can('inventory.adjust')

  const modeParam = searchParams.get('mode')
  const [viewMode, setViewMode] = useState<DesignerViewMode>(
    modeParam === 'design' || modeParam === '3d' ? modeParam : 'live',
  )

  const [whName, setWhName] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadKey, setLoadKey] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'conflict' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [layoutUnavailable, setLayoutUnavailable] = useState(false)
  const [namingRule, setNamingRule] = useState<string>(DEFAULT_LAYOUT_NAMING_RULE)
  const [widthM, setWidthM] = useState(20)
  const [heightM, setHeightM] = useState(15)
  const [defaultBinCapacity, setDefaultBinCapacity] = useState(10)
  const [layoutUpdatedAt, setLayoutUpdatedAt] = useState<string | null>(null)
  const [versions, setVersions] = useState<{ draft: number | null; published: number | null }>({
    draft: null,
    published: null,
  })
  const draftBadge =
    versions.published != null
      ? versions.draft != null && versions.draft !== versions.published
        ? `${t('wms.layout.draftVn', { n: versions.draft })} · ${t('wms.layout.publishedVn', { n: versions.published })}`
        : t('wms.layout.publishedVn', { n: versions.published })
      : versions.draft != null
        ? t('wms.layout.draftVn', { n: versions.draft })
        : t('wms.layout.draft')

  const history = useLabeledHistory(emptyDocument())
  const { doc, commit, replaceWithoutHistory, undo, redo, historyLabels } = history
  const { elements, roomPoints, layoutMeta, floorPlan, roomLocked, lockedKeys, hiddenKeys } = doc

  const [scale, setScale] = useState(1)
  const [stagePos, setStagePos] = useState({ x: RULER + 16, y: RULER + 16 })
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [tool, setTool] = useState<DesignerTool>('select')
  const [stickyTool, setStickyTool] = useState(false)
  const [snapOn, setSnapOn] = useState(true)
  const [showGrid, setShowGrid] = useState(true)
  const [vertexModeKey, setVertexModeKey] = useState<string | null>(null)
  const [drawPoints, setDrawPoints] = useState<LayoutPoint[]>([])
  const [drawPreview, setDrawPreview] = useState<LayoutPoint | null>(null)
  const [drawClosing, setDrawClosing] = useState(false)
  const [drawLenM, setDrawLenM] = useState(0)
  const [drawAngDeg, setDrawAngDeg] = useState(0)
  const [hudScreen, setHudScreen] = useState<{ x: number; y: number } | null>(null)
  const [ortho, setOrtho] = useState(true)
  const [freeAngle, setFreeAngle] = useState(false)
  const [cadUnit, setCadUnit] = useState<LengthUnit>(DEFAULT_CAD.units)
  const [showShapes, setShowShapes] = useState(false)
  const [selectedWallEdge, setSelectedWallEdge] = useState<number | null>(null)
  const [roomSelected, setRoomSelected] = useState(false)
  const [selectedCorner, setSelectedCorner] = useState<number | null>(null)
  const [cornerMenu, setCornerMenu] = useState<{
    x: number
    y: number
    index: number
    target: 'room' | 'zone'
  } | null>(null)
  const [outlineHint, setOutlineHint] = useState<string | null>(null)
  const [inlineLen, setInlineLen] = useState<{ edge: number; value: string } | null>(null)
  const [wallFocus, setWallFocus] = useState(0)
  const [measurePts, setMeasurePts] = useState<LayoutPoint[]>([])
  const [transformLabel, setTransformLabel] = useState<{
    text: string
    x: number
    y: number
  } | null>(null)
  const [cursorM, setCursorM] = useState<{ x: number; y: number } | null>(null)
  const [rightTab, setRightTab] = useState<'inspector' | 'layers' | 'history'>('inspector')
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [showWizard, setShowWizard] = useState(false)
  const [wizardStep, setWizardStep] = useState(0)
  const [showTour, setShowTour] = useState(false)
  const [showArray, setShowArray] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [previewCodes, setPreviewCodes] = useState<string[]>([])
  const [diffSummary, setDiffSummary] = useState<string | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [validationIssues, setValidationIssues] = useState<LayoutUiIssue[]>([])
  const [removalBlock, setRemovalBlock] = useState<{
    lines: Array<{ locationId: string; code: string; qty: number; product: string; sku: string }>
  } | null>(null)
  const removalShown = useRetainedValue(removalBlock)

  // live
  const [occupancyBins, setOccupancyBins] = useState<OccupancyBin[]>([])
  const [zoneFilter, setZoneFilter] = useState('ALL')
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

  const [floorImg, setFloorImg] = useState<HTMLImageElement | null>(null)
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const [stageSize, setStageSize] = useState({ w: 900, h: 640 })
  const lastClickRef = useRef<{ x: number; y: number; key: string; t: number } | null>(null)
  const dupOffsetRef = useRef({ dx: 1.2, dy: 0 })
  const dirtyRef = useRef(false)
  const pendingFitRef = useRef(true)
  const clipboard = useRef<LayoutElementDto[]>([])

  const liveEdit = viewMode === 'design' && canEdit
  const selected = useMemo(
    () => elements.filter((e) => selectedIds.includes(e.clientKey)),
    [elements, selectedIds],
  )
  const primary = selected[0] ?? null
  const lockedSet = useMemo(() => new Set(lockedKeys), [lockedKeys])
  const hiddenSet = useMemo(() => new Set(hiddenKeys), [hiddenKeys])
  const roomArea = useMemo(() => polygonAreaM2(roomPoints), [roomPoints])
  const selectionArea = useMemo(
    () => selected.reduce((s, e) => s + e.width * e.height, 0),
    [selected],
  )
  const occByLoc = useMemo(() => occupancyByLocation(occupancyBins), [occupancyBins])
  const occCounts = useMemo(() => {
    const c = { empty: 0, partial: 0, full: 0, over: 0 }
    for (const b of occupancyBins) c[b.fill]++
    return c
  }, [occupancyBins])

  const setMode = useCallback(
    (mode: DesignerViewMode) => {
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

  const clearDrawPreview = useCallback(() => {
    setDrawPreview(null)
    setDrawClosing(false)
    setDrawLenM(0)
    setDrawAngDeg(0)
    setHudScreen(null)
  }, [])

  useEffect(() => {
    if (modeParam === 'design' || modeParam === 'live' || modeParam === '3d') setViewMode(modeParam)
    else if (!modeParam) {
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
    const ro = new ResizeObserver(() => setStageSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setStageSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [leftOpen, rightOpen, loading, viewMode])

  const patchDoc = useCallback(
    (label: string, patch: Partial<LayoutDocument> | ((prev: LayoutDocument) => LayoutDocument)) => {
      dirtyRef.current = true
      commit(label, typeof patch === 'function' ? patch : (prev) => ({ ...prev, ...patch }))
    },
    [commit],
  )

  const commitElements = useCallback(
    (label: string, next: LayoutElementDto[]) => {
      patchDoc(label, { elements: next })
    },
    [patchDoc],
  )

  const commitRoom = useCallback(
    (label: string, pts: LayoutPoint[]) => {
      const b = pointsBounds(pts)
      setWidthM(Math.max(5, Math.ceil(b.x + b.width)))
      setHeightM(Math.max(5, Math.ceil(b.y + b.height)))
      patchDoc(label, (prev) => ({
        ...prev,
        roomPoints: pts,
        layoutMeta: withRoomMeta(prev.layoutMeta, pts),
      }))
    },
    [patchDoc],
  )

  const finishRoomPolygon = useCallback(() => {
    if (drawPoints.length < 3) {
      setDrawPoints([])
      clearDrawPreview()
      return
    }
    commitRoom(t('wms.layout.history.editRoom'), drawPoints)
    setDrawPoints([])
    clearDrawPreview()
    if (!stickyTool) setTool('select')
  }, [drawPoints, commitRoom, clearDrawPreview, stickyTool, t])

  const commitTypedWall = useCallback(
    (meters: number, angleDeg?: number) => {
      const ang = angleDeg ?? drawAngDeg
      if (!drawPoints.length) {
        const origin = cursorM ?? { x: 1, y: 1 }
        const next = pointFromPolar(origin, meters, ang)
        setDrawPoints([origin, next])
        clearDrawPreview()
        return
      }
      const last = drawPoints[drawPoints.length - 1]!
      const next = pointFromPolar(last, meters, ang)
      const first = drawPoints[0]!
      const closing =
        drawPoints.length >= 3 &&
        Math.hypot(next.x - first.x, next.y - first.y) < 0.35
      if (closing) {
        commitRoom(t('wms.layout.history.editRoom'), drawPoints)
        setDrawPoints([])
        clearDrawPreview()
        if (!stickyTool) setTool('select')
        return
      }
      setDrawPoints([...drawPoints, next])
      clearDrawPreview()
    },
    [drawPoints, drawAngDeg, cursorM, clearDrawPreview, commitRoom, stickyTool, t],
  )

  // load
  useEffect(() => {
    if (!token || !warehouseId) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      pendingFitRef.current = true
      setError(null)
      setLayoutUnavailable(false)
      setConflict(false)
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
          setLayoutUpdatedAt(bundle.layout.updatedAt ?? null)
          const snap = bundle.draft?.snapshot
          const meta = (snap?.meta ?? {}) as LayoutSnapshotMeta
          const room = roomFromMeta(meta, bundle.layout.widthM, bundle.layout.heightM)
          const els = normalizeLayoutElementsForDesigner(snap?.elements ?? []).map((e) =>
            e.kind === 'ZONE' ? ensureZonePoints(e) : e,
          )
          replaceWithoutHistory({
            elements: els,
            roomPoints: room,
            layoutMeta: meta,
            floorPlan: (meta.floorPlan as LayoutFloorPlanMeta | null | undefined) ?? null,
            roomLocked: true,
            lockedKeys: [],
            hiddenKeys: [],
          })
          dirtyRef.current = false
          setVersions({
            draft: bundle.draft?.version ?? null,
            published: bundle.published?.version ?? null,
          })
          if (els.length === 0 && canEdit) {
            setShowWizard(true)
            if (shouldShowTour()) setShowTour(true)
          } else if (canEdit && shouldShowTour() && viewMode === 'design') {
            setShowTour(true)
          }
        } catch (layoutErr) {
          if (cancelled) return
          const msg = layoutErr instanceof Error ? layoutErr.message : t('wms.layout.apiUnavailable')
          if (isMissingTablesError(msg)) setLayoutUnavailable(true)
          else setError(msg)
          replaceWithoutHistory(emptyDocument())
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : t('wms.layout.loadFailed'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token, warehouseId, replaceWithoutHistory, loadKey, canEdit])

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

  // live map + 3D occupancy
  useEffect(() => {
    if ((viewMode !== 'live' && viewMode !== '3d') || !token || !warehouseId) return
    let cancelled = false
    const refresh = async () => {
      try {
        const live = await fetchLayoutLive(token, warehouseId)
        if (cancelled) return
        setPublishedElements(live.published?.snapshot?.elements ?? [])
        setOccupancyBins(live.occupancy.bins)
        const [picks, put] = await Promise.all([
          fetchLayoutPicks(token, warehouseId),
          fetchLayoutPutawaySuggestions(token, warehouseId),
        ])
        if (cancelled) return
        setPickLocationIds(picks.locationIds)
        setPutawayHints(put.suggestedEmptyBins.map((b) => b.locationId))
      } catch (e) {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : t('wms.layout.liveMapFailed')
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
        }
      } catch {
        /* ignore */
      }
    })()
    return () => {
      cancelled = true
      ac.abort()
    }
  }, [viewMode, token, warehouseId])

  useEffect(() => {
    if ((viewMode !== 'live' && viewMode !== '3d') || !token || !warehouseId || !liveSearch.trim()) {
      setHighlightIds([])
      return
    }
    const timer = window.setTimeout(() => {
      void searchLayoutOccupancy(token, warehouseId, liveSearch.trim()).then((res) => {
        setHighlightIds(res.locationIds)
      })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [liveSearch, viewMode, token, warehouseId])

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
      expectedUpdatedAt: layoutUpdatedAt ?? undefined,
    }
  }, [elements, layoutMeta, roomPoints, floorPlan, namingRule, widthM, heightM, layoutUpdatedAt])

  const save = useCallback(async () => {
    if (!token || !canEdit) return
    setSaving(true)
    setSaveState('saving')
    setError(null)
    try {
      const bundle = await saveWarehouseLayoutDraft(token, warehouseId, buildSnapshot())
      setLayoutUpdatedAt(bundle.layout.updatedAt ?? null)
      dirtyRef.current = false
      setSaveState('saved')
      setConflict(false)
      setDiffSummary(t('wms.layout.draftSaved'))
      setValidationIssues([])
      window.setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 2000)
    } catch (e) {
      const msg = e instanceof Error ? e.message : t('wms.layout.saveFailed')
      const code =
        e && typeof e === 'object' && 'body' in e
          ? (e as { body?: { code?: string; message?: string } }).body?.code
          : undefined
      if (code === 'LAYOUT_DRAFT_CONFLICT' || /another session/i.test(msg)) {
        setConflict(true)
        setSaveState('conflict')
      } else {
        setError(msg)
        setSaveState('error')
      }
    } finally {
      setSaving(false)
    }
  }, [token, canEdit, warehouseId, buildSnapshot])

  // autosave every 10s + blur
  useEffect(() => {
    if (!liveEdit) return
    const id = window.setInterval(() => {
      if (dirtyRef.current && !saving) void save()
    }, 10_000)
    const onBlur = () => {
      if (dirtyRef.current && !saving) void save()
    }
    window.addEventListener('blur', onBlur)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('blur', onBlur)
    }
  }, [liveEdit, save, saving])

  const fitToScreen = useCallback(() => {
    const usable = usableCanvasRect(stageSize.w, stageSize.h, {
      leftTools: leftOpen && viewMode === 'design',
      rightInspector: rightOpen,
      statusBar: viewMode === 'design',
    })
    const contentW = Math.max(1, widthM * PX_PER_M)
    const contentH = Math.max(1, heightM * PX_PER_M)
    const sx = usable.width / contentW
    const sy = usable.height / contentH
    const nextScale = Math.min(2.5, Math.max(0.25, Math.min(sx, sy) * CHROME.fitSlack))
    const scaledW = contentW * nextScale
    const scaledH = contentH * nextScale
    setScale(nextScale)
    setStagePos({
      x: usable.left + (usable.width - scaledW) / 2,
      y: usable.top + (usable.height - scaledH) / 2,
    })
  }, [stageSize, widthM, heightM, leftOpen, rightOpen, viewMode])

  useEffect(() => {
    if (loading || stageSize.w < 80 || stageSize.h < 80) return
    if (!pendingFitRef.current) return
    pendingFitRef.current = false
    fitToScreen()
  }, [loading, stageSize.w, stageSize.h, widthM, heightM, fitToScreen])

  const zoomToElement = useCallback(
    (key: string) => {
      const el = elements.find((e) => e.clientKey === key)
      if (!el) return
      const targetScale = Math.min(1.6, Math.max(0.6, 400 / (Math.max(el.width, el.height) * PX_PER_M)))
      setScale(targetScale)
      setStagePos({
        x: stageSize.w / 2 - (el.x + el.width / 2) * PX_PER_M * targetScale,
        y: stageSize.h / 2 - (el.y + el.height / 2) * PX_PER_M * targetScale,
      })
      setSelectedIds([key])
      setMode('design')
    },
    [elements, stageSize, setMode],
  )

  const applyTemplate = (id: LayoutTemplateId) => {
    const tpl = buildLayoutTemplate(id, t)
    if (!tpl) return
    setWidthM(tpl.widthM)
    setHeightM(tpl.heightM)
    setNamingRule(tpl.namingRule)
    const meta = (tpl.snapshot.meta ?? { template: id }) as LayoutSnapshotMeta
    const room = roomFromMeta(meta, tpl.widthM, tpl.heightM)
    replaceWithoutHistory({
      elements: structuredClone(tpl.snapshot.elements).map((e) =>
        e.kind === 'ZONE' ? ensureZonePoints(e) : e,
      ),
      roomPoints: room,
      layoutMeta: meta,
      floorPlan: (meta.floorPlan as LayoutFloorPlanMeta | null | undefined) ?? null,
      roomLocked: true,
      lockedKeys: [],
      hiddenKeys: [],
    })
    dirtyRef.current = true
    setSelectedIds([])
    setShowWizard(false)
    pendingFitRef.current = true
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
      if (res.validationIssues?.length) setValidationIssues(res.validationIssues)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wms.layout.previewFailed'))
    }
  }

  const runDiff = async () => {
    if (!token || !canEdit) return
    try {
      await save()
      const res = await diffWarehouseLayout(token, warehouseId)
      if (!res.ok || !res.diff) {
        setValidationIssues(res.validation?.issues ?? [])
        setDiffSummary(t('wms.layout.validationFailed'))
        return
      }
      setValidationIssues([])
      setDiffSummary(
        `+${res.diff.added.length} −${res.diff.removed.length} ~${res.diff.renamed.length} unchanged ${res.diff.unchanged}`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wms.layout.diffFailed'))
    }
  }

  const runPublish = async () => {
    if (!token || !canEdit) return
    setPublishing(true)
    try {
      await save()
      const res = await publishWarehouseLayout(token, warehouseId, {})
      setValidationIssues([])
      setDiffSummary(
        res.diff
          ? `${t('wms.layout.publishedVn', { n: res.version ?? '—' })}: +${res.diff.added.length} −${res.diff.removed.length}`
          : t('wms.layout.publishedVn', { n: res.version ?? '—' }),
      )
      setVersions({ draft: null, published: res.version ?? null })
      dirtyRef.current = false
    } catch (e) {
      const msg = e instanceof Error ? e.message : t('wms.layout.publishFailed')
      const body =
        e && typeof e === 'object' && 'body' in e
          ? (e as { body?: { issues?: LayoutUiIssue[] } }).body
          : undefined
      if (body?.issues?.length) {
        setValidationIssues(body.issues)
        setDiffSummary(t('wms.layout.publishBlocked'))
      } else {
        setError(msg)
      }
    } finally {
      setPublishing(false)
    }
  }

  const tryDeleteSelected = async () => {
    if (!primary || !canEdit) return
    const locIds = selected.flatMap((e) => (e.locationMap ? Object.values(e.locationMap) : []))
    if (locIds.length && token) {
      const describe = async (
        conflicts: Array<{ locationId: string; code: string; onHand?: number }>,
      ) =>
        Promise.all(
          conflicts.map(async (c) => {
            try {
              const detail = await fetchLayoutBinDetail(token, warehouseId, c.locationId)
              const top = detail.contents?.[0]
              return {
                locationId: c.locationId,
                code: c.code || detail.location.code,
                qty: top?.onHand ?? detail.onHand ?? c.onHand ?? 0,
                product: top?.title ?? '',
                sku: top?.sku ?? '',
              }
            } catch {
              return {
                locationId: c.locationId,
                code: c.code,
                qty: c.onHand ?? 0,
                product: '',
                sku: '',
              }
            }
          }),
        )
      try {
        const res = await checkLayoutRemoval(token, warehouseId, locIds)
        if (res.conflicts?.length) {
          setRemovalBlock({ lines: await describe(res.conflicts) })
          return
        }
      } catch (e) {
        const body =
          e && typeof e === 'object' && 'body' in e
            ? (e as { body?: { conflicts?: Array<{ locationId: string; code: string; onHand?: number }> } }).body
            : undefined
        if (body?.conflicts?.length) {
          setRemovalBlock({ lines: await describe(body.conflicts) })
          return
        }
        const msg = e instanceof Error ? e.message : ''
        if (/stock|LAYOUT_REMOVAL/i.test(msg)) {
          setRemovalBlock({
            lines: locIds.map((id) => ({
              locationId: id,
              code: msg,
              qty: 0,
              product: '',
              sku: '',
            })),
          })
          return
        }
      }
    }
    const keys = new Set(selectedIds)
    commitElements(
      t('wms.layout.history.delete', { names: selected.map((e) => layoutElementLabel(e, t)).join(', ') }),
      elements.filter((e) => !keys.has(e.clientKey)),
    )
    setSelectedIds([])
    setVertexModeKey(null)
  }

  const duplicateSelected = (offset?: { dx: number; dy: number }) => {
    const o = offset ?? dupOffsetRef.current
    let working = [...elements]
    const copies: LayoutElementDto[] = []
    for (const src of selected) {
      const copy = {
        ...structuredClone(src),
        clientKey: newClientKey(),
        x: src.x + o.dx,
        y: src.y + o.dy,
        locationMap: null,
      }
      if (LAYOUT_STORAGE_KINDS.includes(src.kind as never)) {
        const letters = nextFreeAisleSequence(working, 'A', 1)
        const letter = letters[0] ?? 'A'
        copy.name = rackDisplayName(letter, t)
        copy.config = { ...(copy.config as Record<string, unknown>), aisle: letter }
      }
      copies.push(copy)
      working = [...working, copy]
    }
    commitElements(t('wms.layout.history.duplicate'), [...elements, ...copies])
    setSelectedIds(copies.map((c) => c.clientKey))
  }

  const rotate90 = () => {
    commitElements(
      t('wms.layout.history.rotate'),
      elements.map((e) =>
        selectedIds.includes(e.clientKey)
          ? { ...e, rotationDeg: ((e.rotationDeg ?? 0) + 90) % 360 }
          : e,
      ),
    )
  }

  const alignSelected = () => {
    if (selected.length < 2) return
    const minY = Math.min(...selected.map((e) => e.y))
    commitElements(
      t('wms.layout.history.alignTops'),
      elements.map((e) => (selectedIds.includes(e.clientKey) ? { ...e, y: minY } : e)),
    )
  }

  const runArray = (opts: { count: number; spacingM: number }) => {
    if (!primary || !LAYOUT_STORAGE_KINDS.includes(primary.kind as never)) return
    const aisle0 = String((primary.config as Record<string, unknown>)?.aisle ?? 'A')
    const letters = nextFreeAisleSequence(elements, aisle0, opts.count)
    const copies: LayoutElementDto[] = letters.map((letter, i) => ({
      ...structuredClone(primary),
      clientKey: newClientKey('rack'),
      name: rackDisplayName(letter, t),
      y: primary.y + (i + 1) * (primary.height + opts.spacingM),
      locationMap: null,
      config: {
        ...(primary.config as Record<string, unknown>),
        aisle: letter,
      },
    }))
    commitElements(t('wms.layout.history.array', { count: opts.count }), [...elements, ...copies])
    setShowArray(false)
  }

  const updatePrimary = (patch: Partial<LayoutElementDto>) => {
    if (!primary) return
    commitElements(t('wms.layout.history.edit', { name: layoutElementLabel(primary, t) }), elements.map((e) =>
      e.clientKey === primary.clientKey ? { ...e, ...patch } : e,
    ))
  }

  // keyboard
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (!liveEdit && viewMode === 'design') return
      const meta = ev.metaKey || ev.ctrlKey

      if (ev.key === 'Escape') {
        setDrawPoints([])
        clearDrawPreview()
        setMeasurePts([])
        setVertexModeKey(null)
        setSelectedIds([])
        setSelectedWallEdge(null)
        setShowShapes(false)
        setTool('select')
        setStickyTool(false)
        return
      }
      if (ev.key === 'F8') {
        ev.preventDefault()
        setOrtho((o) => !o)
        return
      }
      if (ev.key === 'Shift') {
        setStickyTool(true)
        setFreeAngle(true)
      }
      if (ev.key === 'Enter' && primary?.kind === 'ZONE') {
        setVertexModeKey(primary.clientKey)
        return
      }
      if (ev.key === 'Enter' && tool === 'room' && drawPoints.length >= 3) {
        ev.preventDefault()
        finishRoomPolygon()
        return
      }
      if (ev.key === 'Enter' && tool === 'area_poly' && drawPoints.length >= 3) {
        return
      }

      if (!meta) {
        const tdef = toolByShortcut(ev.key)
        if (tdef && liveEdit) {
          setTool(tdef.id)
          return
        }
      }

      if (meta && ev.key.toLowerCase() === 'a') {
        ev.preventDefault()
        setSelectedIds(elements.filter((e) => !lockedSet.has(e.clientKey)).map((e) => e.clientKey))
        return
      }
      if (meta && ev.key.toLowerCase() === 'z' && !ev.shiftKey) {
        ev.preventDefault()
        undo()
        return
      }
      if (meta && (ev.key.toLowerCase() === 'z' && ev.shiftKey || ev.key.toLowerCase() === 'y')) {
        ev.preventDefault()
        redo()
        return
      }
      if (meta && ev.key.toLowerCase() === 's') {
        ev.preventDefault()
        void save()
        return
      }
      if (meta && ev.key.toLowerCase() === 'd') {
        ev.preventDefault()
        duplicateSelected()
        return
      }
      if (meta && ev.key.toLowerCase() === 'c') {
        clipboard.current = structuredClone(selected)
        return
      }
      if (meta && ev.key.toLowerCase() === 'v' && clipboard.current.length) {
        const copies = clipboard.current.map((src) => ({
          ...structuredClone(src),
          clientKey: newClientKey(),
          x: src.x + dupOffsetRef.current.dx,
          y: src.y + dupOffsetRef.current.dy,
          locationMap: null,
        }))
        commitElements(t('wms.layout.history.paste'), [...elements, ...copies])
        setSelectedIds(copies.map((c) => c.clientKey))
        return
      }

      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        if (selectedCorner != null) {
          ev.preventDefault()
          if (roomSelected && roomPoints.length > 3) {
            commitRoom(t('wms.layout.history.deleteCorner'), deleteRoomVertex(roomPoints, selectedCorner))
            setSelectedCorner(null)
            setSelectedWallEdge(null)
            return
          }
          const zone = elements.find(
            (e) => selectedIds.includes(e.clientKey) && e.kind === 'ZONE' && e.points && e.points.length > 3,
          )
          if (zone?.points) {
            commitElements(
              t('wms.layout.history.deleteCorner'),
              elements.map((row) =>
                row.clientKey === zone.clientKey
                  ? ensureZonePoints({ ...row, points: deleteRoomVertex(zone.points!, selectedCorner) })
                  : row,
              ),
            )
            setSelectedCorner(null)
            return
          }
        }
        if (vertexModeKey) {
          const el = elements.find((e) => e.clientKey === vertexModeKey)
          if (el?.points && el.points.length > 3) {
            // remove last selected conceptually — drop last vertex
            const pts = el.points.slice(0, -1)
            commitElements(
              t('wms.layout.history.deleteVertex'),
              elements.map((row) =>
                row.clientKey === el.clientKey ? ensureZonePoints({ ...row, points: pts }) : row,
              ),
            )
          }
          return
        }
        void tryDeleteSelected()
        return
      }

      if (ev.key.startsWith('Arrow')) {
        ev.preventDefault()
        const step = ev.shiftKey ? 1 : NUDGE
        const dx = ev.key === 'ArrowLeft' ? -step : ev.key === 'ArrowRight' ? step : 0
        const dy = ev.key === 'ArrowUp' ? -step : ev.key === 'ArrowDown' ? step : 0
        commitElements(
          t('wms.layout.history.nudge'),
          elements.map((e) =>
            selectedIds.includes(e.clientKey) && !lockedSet.has(e.clientKey)
              ? { ...e, x: e.x + dx, y: e.y + dy }
              : e,
          ),
        )
      }
    }
    const onUp = (ev: KeyboardEvent) => {
      if (ev.key === 'Shift') {
        setStickyTool(false)
        setFreeAngle(false)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onUp)
    }
  })

  const contextPos = useMemo(() => {
    if (!selected.length || viewMode !== 'design') return null
    const minX = Math.min(...selected.map((e) => e.x))
    const minY = Math.min(...selected.map((e) => e.y))
    const maxX = Math.max(...selected.map((e) => e.x + e.width))
    return {
      x: stagePos.x + ((minX + maxX) / 2) * PX_PER_M * scale,
      y: stagePos.y + minY * PX_PER_M * scale,
    }
  }, [selected, stagePos, scale, viewMode])

  if (loading) {
    return (
      <div className="p-4 md:p-5">
        <WarehouseLayoutSkeleton />
      </div>
    )
  }
  if (layoutUnavailable) {
    return (
      <div className="p-6">
        <LayoutUnavailableCard />
      </div>
    )
  }

  const showEmpty = viewMode === 'design' && canEdit && elements.length === 0 && !showWizard

  return (
    <div
      className="wms-designer flex h-[calc(100vh-3.5rem)] flex-col text-[var(--settings-label)]"
      data-inspector-open={rightOpen ? 'true' : 'false'}
      data-tools-open={leftOpen && viewMode === 'design' ? 'true' : 'false'}
    >
      {conflict ? (
        <div className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-body-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          {t('wms.layout.conflict')}
          <Button type="button" size="sm" onClick={() => setLoadKey((k) => k + 1)}>
            {t('wms.layout.reload')}
          </Button>
        </div>
      ) : null}
      {error ? <LayoutRetryCard message={error} onRetry={() => setLoadKey((k) => k + 1)} /> : null}
      <ValidationIssuesPanel
        issues={validationIssues}
        onSelect={(key) => {
          if (key) zoomToElement(key)
        }}
      />
      <Modal open={removalBlock != null} onOpenChange={(next) => !next && setRemovalBlock(null)}>
        <ModalContent
          size="md"
          className="border-[var(--settings-border)] bg-[var(--card-bg)] text-[var(--settings-label)]"
        >
          {removalShown ? (
            <>
            <ModalHeader
              title={t('wms.layout.removalTitle')}
              description={t('wms.layout.removalBody')}
              onClose={() => setRemovalBlock(null)}
            />
            <ModalBody className="py-3">
            <ul className="max-h-56 space-y-2 overflow-y-auto">
              {removalShown.lines.map((line) => (
                <li
                  key={line.locationId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--settings-border)] px-2 py-1.5 text-body-sm"
                >
                  <span>
                    <span className="font-mono" dir="ltr">
                      {line.code}
                    </span>
                    <span className="mt-0.5 block text-[var(--settings-body)]">
                      {line.qty} · {line.product || line.sku}
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const q = new URLSearchParams({
                        from: line.code,
                        sku: line.sku,
                        qty: String(line.qty || 1),
                      })
                      window.location.assign(`/app/wms/move?${q.toString()}`)
                    }}
                  >
                    {t('wms.layout.moveStock')}
                  </Button>
                </li>
              ))}
            </ul>
            </ModalBody>
            <ModalFooter>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setHighlightIds(removalShown.lines.map((l) => l.locationId))
                  setMode('live')
                  setRemovalBlock(null)
                }}
              >
                {t('wms.layout.showOnMap')}
              </Button>
              <Button type="button" size="sm" onClick={() => setRemovalBlock(null)}>
                {t('wms.layout.dismiss')}
              </Button>
            </ModalFooter>
            </>
          ) : null}
        </ModalContent>
      </Modal>
      {diffSummary ? (
        <p className="border-b border-[var(--settings-border)] bg-[var(--settings-primary-soft)] px-3 py-1.5 text-button">
          {diffSummary}
          <button type="button" className="ms-2 underline" onClick={() => setDiffSummary(null)}>
            {t('wms.layout.dismiss')}
          </button>
        </p>
      ) : null}

      <div className="relative min-h-0 flex-1">
        <DesignerToolbar
          warehouseName={whName}
          draftBadge={draftBadge}
          saveState={saveState}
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

        {leftOpen && viewMode === 'design' ? (
          <LeftToolbar
            tool={tool}
            disabled={!liveEdit}
            onTool={(toolId) => {
              setTool(toolId)
              setDrawPoints([])
              clearDrawPreview()
              setMeasurePts([])
              setSelectedWallEdge(null)
              if (toolId === 'room') {
                setShowShapes(true)
                const host = canvasHostRef.current?.getBoundingClientRect()
                setHudScreen(
                  host
                    ? { x: host.left + host.width / 2, y: host.top + 80 }
                    : { x: 320, y: 160 },
                )
              }
              if (toolId !== 'select') setVertexModeKey(null)
            }}
          />
        ) : null}

        {leftOpen && viewMode === 'live' ? (
          <aside className="wms-floating absolute start-3 top-[72px] z-28 w-[220px] overflow-y-auto p-3">
            <p className="mb-2 text-body-sm">{t('wms.layout.liveFilters')}</p>
            <FilterSelect
              className="h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
              value={zoneFilter}
              onValueChange={(next) => setZoneFilter(next)}
            >
              <FilterSelectItem value="ALL">{t('wms.layout.allAreas')}</FilterSelectItem>
              <FilterSelectItem value="STORAGE">{t('wms.layout.storageArea')}</FilterSelectItem>
            </FilterSelect>
            <label className="mt-3 block text-label-sm">
              {t('wms.layout.wavePath')}
              <div className="mt-1 flex gap-1">
                <input
                  className="h-8 min-w-0 flex-1 rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
                  value={waveIdInput}
                  onChange={(e) => setWaveIdInput(e.target.value)}
                  placeholder={t('wms.layout.waveId')}
                  dir="ltr"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (!token || !waveIdInput) return
                    void fetchWavePickPath(token, warehouseId, waveIdInput).then((r) =>
                      setPickPath(r.stops.map((s) => ({ x: s.x, y: s.y, code: s.code }))),
                    )
                  }}
                >
                  {t('wms.layout.go')}
                </Button>
              </div>
            </label>
          </aside>
        ) : null}

        <div ref={canvasHostRef} className="absolute inset-0" dir="ltr">
          {viewMode === 'design' ? (
            <>
            <LayoutStage
              width={stageSize.w}
              height={stageSize.h}
              widthM={widthM}
              heightM={heightM}
              scale={scale}
              stagePos={stagePos}
              onScalePos={(s, p) => {
                setScale(s)
                setStagePos(p)
              }}
              elements={elements}
              roomPoints={roomPoints}
              selectedIds={selectedIds}
              onSelectIds={setSelectedIds}
              tool={tool}
              onTool={setTool}
              stickyTool={stickyTool}
              liveEdit={liveEdit}
              showGrid={showGrid}
              snapOn={snapOn}
              gridM={GRID_M}
              minAisleM={MIN_AISLE}
              roomLocked={roomLocked}
              lockedKeys={lockedSet}
              hiddenKeys={hiddenSet}
              vertexModeKey={vertexModeKey}
              onVertexMode={setVertexModeKey}
              onCommitElements={commitElements}
              onCommitRoom={commitRoom}
              onCursorM={setCursorM}
              floorImg={floorImg}
              floorPlan={floorPlan}
              drawPoints={drawPoints}
              onDrawPoints={setDrawPoints}
              drawPreview={drawPreview}
              drawClosing={drawClosing}
              onDrawPreview={(s) => {
                setDrawPreview(s.point)
                setDrawClosing(s.closing)
                setDrawLenM(s.lengthM)
                setDrawAngDeg(s.angleDeg)
                setHudScreen(s.screen)
              }}
              ortho={ortho}
              freeAngle={freeAngle}
              cadUnit={cadUnit}
              selectedWallEdge={selectedWallEdge}
              onSelectWallEdge={setSelectedWallEdge}
              roomSelected={roomSelected}
              onSelectRoom={() => {
                setRoomSelected(true)
                setSelectedIds([])
                setVertexModeKey(null)
              }}
              onClearOutline={() => {
                setRoomSelected(false)
                setSelectedCorner(null)
                setSelectedWallEdge(null)
                setCornerMenu(null)
              }}
              selectedCorner={selectedCorner}
              onSelectCorner={setSelectedCorner}
              onCornerMenu={setCornerMenu}
              onOutlineHover={setOutlineHint}
              onEditWallLength={(edge) => {
                const pts =
                  elements.find((e) => selectedIds.includes(e.clientKey) && e.kind === 'ZONE')?.points ??
                  roomPoints
                const a = pts[edge]
                const b = pts[(edge + 1) % pts.length]
                const meters = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0
                setInlineLen({ edge, value: String(Number(meters.toFixed(3))) })
                setWallFocus((n) => n + 1)
              }}
              measurePts={measurePts}
              onMeasurePts={setMeasurePts}
              transformLabel={transformLabel}
              onTransformLabel={setTransformLabel}
              lastClickRef={lastClickRef}
              dupOffsetRef={dupOffsetRef}
              defaultBinCapacity={defaultBinCapacity}
            />
            {inlineLen ? (
              <form
                className="absolute start-1/2 top-24 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--wms-panel-border)] bg-[var(--wms-panel-bg)] px-2 py-1 shadow-[var(--wms-panel-shadow)]"
                onSubmit={(ev) => {
                  ev.preventDefault()
                  const meters = parseLengthInput(inlineLen.value, cadUnit)
                  if (meters == null || meters <= 0) return
                  const zone = elements.find((e) => selectedIds.includes(e.clientKey) && e.kind === 'ZONE')
                  const pts = zone?.points ?? roomPoints
                  const next = resizeWall(pts, inlineLen.edge, meters, 'end')
                  if (zone) {
                    commitElements(
                      t('wms.layout.history.resizeWall'),
                      elements.map((row) =>
                        row.clientKey === zone.clientKey ? ensureZonePoints({ ...row, points: next }) : row,
                      ),
                    )
                  } else {
                    commitRoom(t('wms.layout.history.resizeWall'), next)
                  }
                  setInlineLen(null)
                }}
              >
                <input
                  autoFocus
                  dir="ltr"
                  value={inlineLen.value}
                  onChange={(e) => setInlineLen({ ...inlineLen, value: e.target.value })}
                  className="h-7 w-36 rounded-md border border-[var(--settings-border)] bg-transparent px-2 text-label-sm"
                  aria-label={t('wms.layout.lengthAny')}
                />
                <Button type="submit" size="sm">
                  {t('wms.layout.applyLength')}
                </Button>
              </form>
            ) : null}
            {cornerMenu ? (
              <div
                className="absolute z-40 min-w-36 rounded-md border border-[var(--wms-panel-border)] bg-[var(--wms-panel-bg)] p-1 shadow-[var(--wms-panel-shadow)]"
                style={{ left: cornerMenu.x, top: cornerMenu.y }}
              >
                <button
                  type="button"
                  className="w-full rounded px-2 py-1 text-start text-button hover:bg-[var(--settings-hover)]"
                  onClick={() => {
                    const index = cornerMenu.index
                    if (cornerMenu.target === 'room' && roomPoints.length > 3) {
                      commitRoom(t('wms.layout.history.deleteCorner'), deleteRoomVertex(roomPoints, index))
                    } else if (cornerMenu.target === 'zone') {
                      const zone = elements.find((e) => selectedIds.includes(e.clientKey) && e.kind === 'ZONE')
                      if (zone?.points && zone.points.length > 3) {
                        commitElements(
                          t('wms.layout.history.deleteCorner'),
                          elements.map((row) =>
                            row.clientKey === zone.clientKey
                              ? ensureZonePoints({ ...row, points: deleteRoomVertex(zone.points!, index) })
                              : row,
                          ),
                        )
                      }
                    }
                    setSelectedCorner(null)
                    setCornerMenu(null)
                  }}
                >
                  {t('wms.layout.deleteCorner')}
                </button>
              </div>
            ) : null}
            </>
          ) : viewMode === '3d' ? (
            <Suspense
              fallback={
                <div className="grid h-full place-items-center text-body-md text-[var(--settings-body)]">
                  {t('wms.layout.loading3d')}
                </div>
              }
            >
              <Layout3DView
                width={stageSize.w}
                height={stageSize.h}
                widthM={widthM}
                heightM={heightM}
                roomPoints={roomPoints}
                elements={(publishedElements.length ? publishedElements : elements).filter(
                  (el) => zoneFilter === 'ALL' || el.zoneType === zoneFilter || el.kind !== 'ZONE',
                )}
                occByLoc={occByLoc}
                highlightIds={highlightIds}
                onSelect={(key) => {
                  setSelectedIds([key])
                  setRightOpen(true)
                }}
              />
            </Suspense>
          ) : (
            <LiveCanvasFallback
              width={stageSize.w}
              height={stageSize.h}
              widthM={widthM}
              heightM={heightM}
              scale={scale}
              stagePos={stagePos}
              elements={publishedElements.filter(
                (el) => zoneFilter === 'ALL' || el.zoneType === zoneFilter || el.kind !== 'ZONE',
              )}
              roomPoints={roomPoints}
              occByLoc={occByLoc}
              highlightIds={highlightIds}
              pickLocationIds={pickLocationIds}
              putawayHints={putawayHints}
              pickPath={pickPath}
              onBinClick={(locId) => {
                if (!token) return
                void fetchLayoutBinDetail(token, warehouseId, locId).then(setBinDetail)
                setRightOpen(true)
              }}
            />
          )}

          {viewMode === 'live' || viewMode === '3d' ? (
            <LiveSearchBar value={liveSearch} onChange={setLiveSearch} />
          ) : null}
          {viewMode === 'live' ? <LiveLegend counts={occCounts} /> : null}

          {showEmpty ? (
            <EmptyCanvasCard onTemplate={applyTemplate} onScratch={() => setShowWizard(false)} />
          ) : null}

          {viewMode === 'design' && elements.length === 0 && !showWizard ? (
            <p className="pointer-events-none absolute bottom-10 start-1/2 z-10 -translate-x-1/2 rounded-full border border-[var(--settings-border)] bg-[var(--card-bg)]/95 px-4 py-2 text-body-sm shadow">
              {t('wms.layout.pressAdd', { keys: 'R · A · E' })}
            </p>
          ) : null}

          {contextPos && liveEdit && selected.length ? (
            <ContextToolbar
              x={contextPos.x}
              y={contextPos.y}
              locked={selected.every((e) => lockedSet.has(e.clientKey))}
              onRotate90={rotate90}
              onDuplicate={() => duplicateSelected()}
              onArray={() => setShowArray(true)}
              onAlign={alignSelected}
              onLock={() => {
                const allLocked = selected.every((e) => lockedSet.has(e.clientKey))
                patchDoc(allLocked ? t('wms.layout.history.unlock') : t('wms.layout.history.lock'), {
                  lockedKeys: allLocked
                    ? lockedKeys.filter((k) => !selectedIds.includes(k))
                    : [...new Set([...lockedKeys, ...selectedIds])],
                })
              }}
              onDelete={() => void tryDeleteSelected()}
            />
          ) : null}

          <RoomDrawHud
            visible={viewMode === 'design' && tool === 'room' && liveEdit}
            screenPos={hudScreen}
            lengthM={drawLenM}
            angleDeg={drawAngDeg}
            unit={cadUnit}
            ortho={ortho}
            canClose={drawPoints.length >= 3}
            runningPerimeterM={perimeterM(drawPoints) + (drawPreview && drawPoints.length ? drawLenM : 0)}
            pointCount={drawPoints.length}
            onOrtho={setOrtho}
            onLengthCommit={(m) => commitTypedWall(m)}
            onAngleCommit={(deg) => {
              setDrawAngDeg(deg)
              if (drawLenM > 0.001) commitTypedWall(drawLenM, deg)
            }}
            onCloseShape={finishRoomPolygon}
            onOpenShapes={() => setShowShapes(true)}
            onCancel={() => {
              setDrawPoints([])
              clearDrawPreview()
              setTool('select')
            }}
          />
        </div>

        {rightOpen ? (
          <aside className="wms-floating wms-floating--right">
            {viewMode === 'design' ? (
              <>
                <div className="flex border-b border-[var(--settings-border)] text-body-sm">
                  {(
                    [
                      ['inspector', 'wms.layout.inspector'],
                      ['layers', 'wms.layout.layers'],
                      ['history', 'wms.layout.history'],
                    ] as const
                  ).map(([tab, key]) => (
                    <button
                      key={tab}
                      type="button"
                      className={cn(
                        'flex-1 px-2 py-2',
                        rightTab === tab
                          ? 'border-b-2 border-[var(--brand-accent,#f05a28)] font-medium'
                          : 'text-[var(--settings-body)]',
                      )}
                      onClick={() => setRightTab(tab)}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                  {rightTab === 'layers' ? (
                    <LayersPanel
                      elements={elements}
                      roomLocked={roomLocked}
                      lockedKeys={lockedKeys}
                      hiddenKeys={hiddenKeys}
                      selectedIds={selectedIds}
                      onSelect={(k) => setSelectedIds([k])}
                      onToggleLock={(k) =>
                        patchDoc(t('wms.layout.history.toggleLock'), {
                          lockedKeys: lockedKeys.includes(k)
                            ? lockedKeys.filter((x) => x !== k)
                            : [...lockedKeys, k],
                        })
                      }
                      onToggleHide={(k) =>
                        patchDoc(t('wms.layout.history.toggleVisibility'), {
                          hiddenKeys: hiddenKeys.includes(k)
                            ? hiddenKeys.filter((x) => x !== k)
                            : [...hiddenKeys, k],
                        })
                      }
                      onToggleRoomLock={() =>
                        patchDoc(roomLocked ? t('wms.layout.history.unlockRoom') : t('wms.layout.history.lockRoom'), {
                          roomLocked: !roomLocked,
                        })
                      }
                      onRename={(k, name) =>
                        commitElements(
                          t('wms.layout.history.rename'),
                          elements.map((e) => (e.clientKey === k ? { ...e, name } : e)),
                        )
                      }
                      onReorder={(from, to) => {
                        const next = [...elements]
                        const [row] = next.splice(from, 1)
                        if (!row) return
                        next.splice(to, 0, row)
                        commitElements(
                          t('wms.layout.history.reorder'),
                          next.map((e, i) => ({ ...e, zIndex: i })),
                        )
                      }}
                    />
                  ) : null}
                  {rightTab === 'history' ? <HistoryPanel labels={historyLabels} /> : null}
                  {rightTab === 'inspector' ? (
                    <div className="space-y-2 p-1">
                      {!primary && !roomSelected ? (
                      <WarehouseSettingsPanel
                        namingRule={namingRule}
                        onNaming={setNamingRule}
                        widthM={widthM}
                        heightM={heightM}
                        onWidth={setWidthM}
                        onHeight={setHeightM}
                        defaultBinCapacity={defaultBinCapacity}
                        onCapacity={setDefaultBinCapacity}
                        canEdit={canEdit}
                      />
                      ) : null}
                      {!primary ? (
                      <label className="mb-2 block text-label-sm text-[var(--settings-body)]">
                        {t('wms.layout.units')}
                        <select
                          disabled={!canEdit}
                          value={cadUnit}
                          onChange={(e) => setCadUnit(e.target.value as LengthUnit)}
                          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
                        >
                          <option value="m">{t('wms.layout.unit.m')}</option>
                          <option value="cm">{t('wms.layout.unit.cm')}</option>
                          <option value="mm">{t('wms.layout.unit.mm')}</option>
                        </select>
                      </label>
                      ) : null}
                      {roomSelected && !primary && roomPoints.length >= 3 ? (
                        <>
                          <RoomSummaryCard room={roomPoints} unit={cadUnit} />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!canEdit}
                            onClick={() => {
                              void confirm({
                                title: t('wms.layout.redrawBuilding'),
                                description: t('wms.layout.redrawConfirm'),
                                confirmLabel: t('dialog.confirm'),
                                cancelLabel: t('common.cancel'),
                              }).then((ok) => {
                                if (!ok) return
                                setDrawPoints([])
                                setTool('room')
                                setSelectedWallEdge(null)
                                setSelectedCorner(null)
                              })
                            }}
                          >
                            {t('wms.layout.redrawBuilding')}
                          </Button>
                        </>
                      ) : null}
                      {selectedWallEdge != null &&
                      (roomSelected || primary?.kind === 'ZONE') &&
                      (primary?.kind === 'ZONE' ? (primary.points?.length ?? 0) : roomPoints.length) >= 3 ? (
                        <RoomWallInspector
                          room={primary?.kind === 'ZONE' && primary.points ? primary.points : roomPoints}
                          edgeIndex={selectedWallEdge}
                          unit={cadUnit}
                          canEdit={liveEdit}
                          onCommitRoom={(label, pts) => {
                            if (primary?.kind === 'ZONE') {
                              commitElements(
                                label,
                                elements.map((row) =>
                                  row.clientKey === primary.clientKey
                                    ? ensureZonePoints({ ...row, points: pts })
                                    : row,
                                ),
                              )
                            } else {
                              commitRoom(label, pts)
                            }
                          }}
                          onAddDoor={(el) => {
                            commitElements(t('wms.layout.history.addDoor'), [...elements, el])
                            setSelectedIds([el.clientKey])
                            setSelectedWallEdge(null)
                          }}
                          onClear={() => setSelectedWallEdge(null)}
                          focusToken={wallFocus}
                        />
                      ) : null}
                      {primary ? (
                        <>
                          <InspectorSection title={t('wms.layout.general')}>
                            <label className="block text-label-sm">
                              {t('wms.layout.name')}
                              <input
                                className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
                                value={localizeLayoutName(primary.name, t)}
                                disabled={!canEdit}
                                onChange={(e) => updatePrimary({ name: e.target.value })}
                              />
                            </label>
                          </InspectorSection>
                          <InspectorSection title={t('wms.layout.transform')}>
                            <div className="grid grid-cols-2 gap-2">
                              {(
                                [
                                  ['X', 'x'],
                                  ['Y', 'y'],
                                  ['W', 'width'],
                                  ['H', 'height'],
                                ] as const
                              ).map(([label, key]) => (
                                <label key={key} className="text-label-sm">
                                  {label} {t('wms.layout.metersShort')}
                                  <input
                                    type="number"
                                    step={0.1}
                                    className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
                                    value={primary[key]}
                                    disabled={!canEdit}
                                    dir="ltr"
                                    onChange={(e) =>
                                      updatePrimary({
                                        [key]: Math.max(
                                          key === 'x' || key === 'y' ? 0 : GRID_M,
                                          Number(e.target.value) || 0,
                                        ),
                                      })
                                    }
                                  />
                                </label>
                              ))}
                              <label className="col-span-2 text-label-sm">
                                {t('wms.layout.angle')} {t('wms.layout.degreesShort')}
                                <input
                                  type="number"
                                  step={15}
                                  className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
                                  value={primary.rotationDeg ?? 0}
                                  disabled={!canEdit}
                                  dir="ltr"
                                  onChange={(e) =>
                                    updatePrimary({ rotationDeg: Number(e.target.value) || 0 })
                                  }
                                />
                              </label>
                            </div>
                          </InspectorSection>
                          {LAYOUT_STORAGE_KINDS.includes(primary.kind as never) ? (
                            <InspectorSection title={t('wms.layout.rack')}>
                              <label className="block text-label-sm">
                                {t('wms.layout.aisle')}
                                <input
                                  className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
                                  value={String((primary.config as Record<string, unknown>)?.aisle ?? '')}
                                  disabled={!canEdit}
                                  dir="ltr"
                                  onChange={(e) =>
                                    updatePrimary({
                                      config: { ...(primary.config as object), aisle: e.target.value },
                                    })
                                  }
                                />
                              </label>
                              <div className="mt-2 grid grid-cols-3 gap-2">
                                <StepperField
                                  label={t('wms.layout.bays')}
                                  value={Number((primary.config as Record<string, unknown>)?.bayCount ?? 1)}
                                  disabled={!canEdit}
                                  onChange={(n) =>
                                    updatePrimary({
                                      config: { ...(primary.config as object), bayCount: n },
                                    })
                                  }
                                />
                                <StepperField
                                  label={t('wms.layout.levelsCount')}
                                  value={Number((primary.config as Record<string, unknown>)?.levelCount ?? 1)}
                                  disabled={!canEdit}
                                  onChange={(n) =>
                                    updatePrimary({
                                      config: { ...(primary.config as object), levelCount: n },
                                    })
                                  }
                                />
                                <StepperField
                                  label={t('wms.layout.pos')}
                                  value={Number(
                                    (primary.config as Record<string, unknown>)?.positionsPerLevel ?? 1,
                                  )}
                                  disabled={!canEdit}
                                  onChange={(n) =>
                                    updatePrimary({
                                      config: { ...(primary.config as object), positionsPerLevel: n },
                                    })
                                  }
                                />
                              </div>
                            </InspectorSection>
                          ) : null}
                          <DeleteElementButton
                            disabled={!canEdit}
                            onClick={() => void tryDeleteSelected()}
                          />
                        </>
                      ) : roomSelected ? (
                        <p className="p-2 text-details text-[var(--settings-body)]">{t('wms.layout.outlineHint')}</p>
                      ) : (
                        <p className="p-2 text-body-sm text-[var(--settings-body)]">
                          {t('wms.layout.selectHint', {
                            hint: isPlacementTool(tool)
                              ? t('wms.layout.selectHintPlace')
                              : t('wms.layout.selectHintKeys'),
                          })}
                        </p>
                      )}
                      {previewCodes.length ? (
                        <div className="rounded-lg border border-[var(--settings-border)] p-2">
                          <p className="mb-1 text-body-xs">{t('wms.layout.codePreview')}</p>
                          <ul className="max-h-28 space-y-0.5 overflow-y-auto font-mono text-body-xs" dir="ltr">
                            {previewCodes.map((c) => (
                              <li key={c}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="overflow-y-auto p-3 text-body-sm">
                {binDetail ? (
                  <div>
                    <p className="font-medium">{binDetail.location.code}</p>
                    <p className="text-[var(--settings-body)]">
                      {t('wms.layout.onHandCap', { n: binDetail.onHand, cap: binDetail.location.capacity ?? '—' })}
                    </p>
                    <ul className="mt-2 space-y-1">
                      {binDetail.contents?.map((c) => (
                        <li key={c.variantId}>
                          {c.sku} · {c.onHand}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-[var(--settings-body)]">{t('wms.layout.clickBin')}</p>
                )}
              </div>
            )}
          </aside>
        ) : null}
        {viewMode === 'design' ? (
          <StatusBar
            cursorM={cursorM}
            zoomPct={Math.round(scale * 100)}
            selectionCount={selectedIds.length}
            totalAreaM2={selectionArea || roomArea}
            snapOn={snapOn}
            onToggleSnap={() => setSnapOn((s) => !s)}
            saveState={saveState}
            inspectorOpen={rightOpen}
            hint={
              outlineHint ??
              (roomSelected || primary?.kind === 'ZONE'
                ? t('wms.layout.outlineHint')
                : t('wms.layout.outlineHintIdle'))
            }
          />
        ) : null}
      </div>

      <DesignerWizard
        open={showWizard}
        step={wizardStep}
        setStep={setWizardStep}
        widthM={widthM}
        heightM={heightM}
        setWidthM={setWidthM}
        setHeightM={setHeightM}
        onPickTemplate={applyTemplate}
        onClose={() => {
          setShowWizard(false)
          if (shouldShowTour()) setShowTour(true)
        }}
      />
      <DesignerTour
        open={showTour}
        onClose={() => {
          markTourDone()
          setShowTour(false)
        }}
      />
      <ArrayDialog
        open={showArray}
        defaultSpacing={MIN_AISLE}
        onClose={() => setShowArray(false)}
        onConfirm={runArray}
      />
      <RoomShapeDialog
        open={showShapes}
        unit={cadUnit}
        onClose={() => setShowShapes(false)}
        onApply={(pts) => {
          commitRoom(t('wms.layout.history.roomShape'), pts)
          setDrawPoints([])
          clearDrawPreview()
          setTool('select')
          setSelectedWallEdge(null)
        }}
      />
      {shortcutsOpen ? (
        <div className="fixed bottom-12 end-4 z-40 w-64 rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-3 text-body-sm shadow-xl">
          <p className="font-medium">{t('wms.layout.shortcuts')}</p>
          <ul className="mt-2 space-y-1 text-[var(--settings-body)]" dir="ltr">
            <li>V · H · Space</li>
            <li>R · A · E · M · O</li>
            <li>Esc · Enter</li>
            <li>{t('wms.layout.shortcut.ortho')}</li>
            <li>{t('wms.layout.shortcut.roomShapes')}</li>
            <li>⌘D · ⌘A · ⌘Z</li>
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** Minimal live map renderer (occupancy fills). */
function LiveCanvasFallback({
  width,
  height,
  widthM,
  heightM,
  scale,
  stagePos,
  elements,
  roomPoints,
  occByLoc,
  highlightIds,
  pickLocationIds,
  putawayHints,
  pickPath,
  onBinClick,
}: {
  width: number
  height: number
  widthM: number
  heightM: number
  scale: number
  stagePos: { x: number; y: number }
  elements: LayoutElementDto[]
  roomPoints: LayoutPoint[]
  occByLoc: Map<string, OccupancyBin>
  highlightIds: string[]
  pickLocationIds: string[]
  putawayHints: string[]
  pickPath: Array<{ x: number; y: number; code: string }>
  onBinClick: (locationId: string) => void
}) {
  void widthM
  void heightM
  return (
    <KonvaStage
      width={width}
      height={height}
      scaleX={scale}
      scaleY={scale}
      x={stagePos.x}
      y={stagePos.y}
      draggable
    >
      <KonvaLayer>
        <KonvaLine
          points={flatPoints(roomPoints, PX_PER_M)}
          closed
          fill="rgba(248,250,252,0.95)"
          stroke="#334155"
          strokeWidth={2}
          listening={false}
        />
        {elements.map((el) => {
          const fillBand = elementFill(el.locationMap, occByLoc)
          const locIds = el.locationMap ? Object.values(el.locationMap) : []
          const hi = locIds.some(
            (id) =>
              highlightIds.includes(id) || pickLocationIds.includes(id) || putawayHints.includes(id),
          )
          return (
            <ElementGraphics
              key={el.clientKey}
              el={el}
              selected={hi}
              hovered={false}
              scale={scale}
              occupancyFill={fillBand ? OCCUPANCY_FILL_COLOR[fillBand] : null}
              onClick={() => {
                const first = locIds[0]
                if (first) onBinClick(first)
              }}
            />
          )
        })}
        {pickPath.length > 1 ? (
          <KonvaLine
            points={pickPath.flatMap((p) => [p.x * PX_PER_M, p.y * PX_PER_M])}
            stroke="#f05a28"
            strokeWidth={3}
            dash={[8, 6]}
            listening={false}
          />
        ) : null}
      </KonvaLayer>
    </KonvaStage>
  )
}
