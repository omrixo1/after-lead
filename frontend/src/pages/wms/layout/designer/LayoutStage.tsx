import { useEffect, useMemo, useRef, useState } from 'react'
import { Circle, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva'
import type Konva from 'konva'

import { LAYOUT_STORAGE_KINDS, type LayoutElementDto, type LayoutPoint } from '@afterlead/shared'

import { ElementGraphics } from '@/pages/wms/layout/designer/ElementGraphics'
import {
  RoomCadDraftOverlay,
  RoomDimensionOverlay,
} from '@/pages/wms/layout/designer/RoomCadLayer'
import { snapDrawCursor } from '@/pages/wms/layout/designer/roomCad'
import type { LengthUnit } from '@/pages/wms/layout/designer/units'
import { aisleGaps, formatMeters, snapPoint, type SnapGuide } from '@/pages/wms/layout/designer/snap'
import {
  cycleHit,
  hitTestStack,
  marqueeSelect,
  pickTopHit,
  toggleSelection,
} from '@/pages/wms/layout/designer/selection'
import { isPlacementTool, type DesignerTool } from '@/pages/wms/layout/designer/tools'
import { createElementFromTool } from '@/pages/wms/layout/designer/factory'
import {
  dragVertex,
  flatPoints,
  insertVertexOnEdge,
  midEdgeLabel,
  snapRotation,
  syncElementBounds,
} from '@/pages/wms/layout/layout-geo'

export const PX_PER_M = 40
export const RULER = 28

type Props = {
  width: number
  height: number
  widthM: number
  heightM: number
  scale: number
  stagePos: { x: number; y: number }
  onScalePos: (scale: number, pos: { x: number; y: number }) => void
  elements: LayoutElementDto[]
  roomPoints: LayoutPoint[]
  selectedIds: string[]
  onSelectIds: (ids: string[] | ((prev: string[]) => string[])) => void
  tool: DesignerTool
  onTool: (t: DesignerTool) => void
  stickyTool: boolean
  liveEdit: boolean
  showGrid: boolean
  snapOn: boolean
  gridM: number
  minAisleM: number
  roomLocked: boolean
  lockedKeys: Set<string>
  hiddenKeys: Set<string>
  vertexModeKey: string | null
  onVertexMode: (key: string | null) => void
  onCommitElements: (label: string, next: LayoutElementDto[]) => void
  onCommitRoom: (label: string, pts: LayoutPoint[]) => void
  onCursorM: (p: { x: number; y: number } | null) => void
  floorImg?: HTMLImageElement | null
  floorPlan?: { opacity?: number; xM?: number; yM?: number; widthM?: number; heightM?: number; locked?: boolean } | null
  drawPoints: LayoutPoint[]
  onDrawPoints: (pts: LayoutPoint[]) => void
  drawPreview: LayoutPoint | null
  drawClosing: boolean
  onDrawPreview: (state: {
    point: LayoutPoint | null
    closing: boolean
    lengthM: number
    angleDeg: number
    screen: { x: number; y: number } | null
  }) => void
  ortho: boolean
  freeAngle: boolean
  cadUnit: LengthUnit
  selectedWallEdge: number | null
  onSelectWallEdge: (i: number | null) => void
  measurePts: LayoutPoint[]
  onMeasurePts: (pts: LayoutPoint[]) => void
  transformLabel: { text: string; x: number; y: number } | null
  onTransformLabel: (v: { text: string; x: number; y: number } | null) => void
  lastClickRef: React.MutableRefObject<{ x: number; y: number; key: string; t: number } | null>
  dupOffsetRef: React.MutableRefObject<{ dx: number; dy: number }>
  defaultBinCapacity: number
}

export function LayoutStage(props: Props) {
  const {
    width,
    height,
    widthM,
    heightM,
    scale,
    stagePos,
    onScalePos,
    elements,
    roomPoints,
    selectedIds,
    onSelectIds,
    tool,
    onTool,
    stickyTool,
    liveEdit,
    showGrid,
    snapOn,
    gridM,
    minAisleM,
    roomLocked,
    lockedKeys,
    hiddenKeys,
    vertexModeKey,
    onVertexMode,
    onCommitElements,
    onCommitRoom,
    onCursorM,
    floorImg,
    floorPlan,
    drawPoints,
    onDrawPoints,
    drawPreview,
    drawClosing,
    onDrawPreview,
    ortho,
    freeAngle,
    cadUnit,
    selectedWallEdge,
    onSelectWallEdge,
    measurePts,
    onMeasurePts,
    transformLabel,
    onTransformLabel,
    lastClickRef,
    dupOffsetRef,
    defaultBinCapacity,
  } = props

  const stageRef = useRef<Konva.Stage>(null)
  const trRef = useRef<Konva.Transformer>(null)
  const [guides, setGuides] = useState<SnapGuide[]>([])
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [hoverKey, setHoverKey] = useState<string | null>(null)
  const [hoverTip, setHoverTip] = useState<{ x: number; y: number; text: string } | null>(null)
  const [spacePan, setSpacePan] = useState(false)
  const marqueeStart = useRef<{ x: number; y: number; alt: boolean } | null>(null)
  const altDup = useRef<string[] | null>(null)

  const visible = useMemo(() => {
    const s = new Set(elements.map((e) => e.clientKey))
    for (const k of hiddenKeys) s.delete(k)
    return s
  }, [elements, hiddenKeys])

  const gaps = useMemo(() => aisleGaps(elements, minAisleM), [elements, minAisleM])

  useEffect(() => {
    const tr = trRef.current
    const stage = stageRef.current
    if (!tr || !stage || vertexModeKey) {
      tr?.nodes([])
      return
    }
    const nodes = selectedIds
      .filter((id) => {
        const el = elements.find((e) => e.clientKey === id)
        return el && el.kind !== 'ZONE' && !lockedKeys.has(id)
      })
      .map((id) => stage.findOne(`#${CSS.escape(id)}`))
      .filter(Boolean) as Konva.Node[]
    tr.nodes(nodes)
    tr.getLayer()?.batchDraw()
  }, [selectedIds, elements, vertexModeKey, lockedKeys])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement)?.closest?.('input,textarea')) {
        e.preventDefault()
        setSpacePan(true)
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePan(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const placeAt = (mx: number, my: number, shiftKey: boolean) => {
    if (!liveEdit) return
    if (tool === 'room') {
      const last = drawPoints[drawPoints.length - 1] ?? null
      const first = drawPoints[0] ?? null
      const snapped = snapDrawCursor(last, { x: mx, y: my }, {
        ortho,
        freeAngle: freeAngle || shiftKey,
        first,
        closeTolM: 0.35,
        gridM,
        snapGrid: snapOn && !last,
      })
      if (snapped.closing && drawPoints.length >= 3) {
        finishPolygon()
        onDrawPreview({ point: null, closing: false, lengthM: 0, angleDeg: 0, screen: null })
        return
      }
      onDrawPoints([...drawPoints, snapped.point])
      onDrawPreview({ point: null, closing: false, lengthM: 0, angleDeg: 0, screen: null })
      return
    }
    if (tool === 'area_poly') {
      const snapped = snapPoint(mx, my, {
        gridM,
        disabled: !snapOn,
        room: roomPoints,
        elements,
      })
      onDrawPoints([...drawPoints, { x: snapped.x, y: snapped.y }])
      return
    }
    if (tool === 'measure') {
      const snapped = snapPoint(mx, my, { gridM, disabled: !snapOn, elements })
      if (measurePts.length >= 2) onMeasurePts([{ x: snapped.x, y: snapped.y }])
      else onMeasurePts([...measurePts, { x: snapped.x, y: snapped.y }])
      return
    }
    if (!isPlacementTool(tool) && tool !== 'area_rect') return
    const defW = tool === 'area_rect' ? 6 : 2
    const defH = tool === 'area_rect' ? 4 : 1
    const snapped = snapPoint(mx - defW / 2, my - defH / 2, {
      gridM,
      disabled: !snapOn,
      room: roomPoints,
      elements,
    })
    const el = createElementFromTool(tool, { x: snapped.x, y: snapped.y }, { defaultBinCapacity })
    if (!el) return
    onCommitElements(`Add ${el.name || el.kind}`, [...elements, el])
    onSelectIds([el.clientKey])
    if (!shiftKey && !stickyTool) onTool('select')
  }

  const finishPolygon = () => {
    if (drawPoints.length < 3) {
      onDrawPoints([])
      return
    }
    if (tool === 'room') {
      onCommitRoom('Edit room outline', drawPoints)
      onDrawPoints([])
      if (!stickyTool) onTool('select')
      return
    }
    const xs = drawPoints.map((p) => p.x)
    const ys = drawPoints.map((p) => p.y)
    const el: LayoutElementDto = syncElementBounds({
      clientKey: `z-${Date.now().toString(36)}`,
      kind: 'ZONE',
      zoneType: 'STORAGE',
      name: 'Storage area', // localized at create via factory elsewhere; kind ZONE
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
      points: drawPoints,
      config: { color: 'rgba(16, 185, 129, 0.2)' },
      zIndex: 0,
    })
    onCommitElements('Add zone', [...elements, el])
    onSelectIds([el.clientKey])
    onDrawPoints([])
    if (!stickyTool) onTool('select')
  }

  const gridLines = useMemo(() => {
    if (!showGrid) return null
    const step = gridM * PX_PER_M
    const lines: React.ReactNode[] = []
    for (let x = 0; x <= widthM * PX_PER_M + 0.1; x += step) {
      lines.push(
        <Line
          key={`gx-${x}`}
          points={[x, 0, x, heightM * PX_PER_M]}
          stroke="rgba(148,163,184,0.25)"
          strokeWidth={x % (step * 2) < 0.01 ? 1 : 0.5}
          listening={false}
        />,
      )
    }
    for (let y = 0; y <= heightM * PX_PER_M + 0.1; y += step) {
      lines.push(
        <Line
          key={`gy-${y}`}
          points={[0, y, widthM * PX_PER_M, y]}
          stroke="rgba(148,163,184,0.25)"
          strokeWidth={y % (step * 2) < 0.01 ? 1 : 0.5}
          listening={false}
        />,
      )
    }
    return lines
  }, [showGrid, gridM, widthM, heightM])

  const panning = tool === 'pan' || spacePan

  return (
    <div className="relative h-full w-full overflow-hidden">
      <Stage
        ref={stageRef}
        width={width}
        height={height}
        scaleX={scale}
        scaleY={scale}
        x={stagePos.x}
        y={stagePos.y}
        draggable={panning}
        onDragEnd={(e) => {
          if (e.target !== stageRef.current) return
          onScalePos(scale, { x: e.target.x(), y: e.target.y() })
        }}
        onWheel={(e) => {
          e.evt.preventDefault()
          const stage = stageRef.current
          if (!stage) return
          const old = scale
          const pointer = stage.getPointerPosition()
          if (!pointer) return
          const direction = e.evt.deltaY > 0 ? -1 : 1
          const next = Math.min(2.5, Math.max(0.25, old * (1 + direction * 0.08)))
          const mousePointTo = {
            x: (pointer.x - stagePos.x) / old,
            y: (pointer.y - stagePos.y) / old,
          }
          onScalePos(next, {
            x: pointer.x - mousePointTo.x * next,
            y: pointer.y - mousePointTo.y * next,
          })
        }}
        onMouseMove={(e) => {
          const stage = e.target.getStage()
          if (!stage) return
          const ptr = stage.getPointerPosition()
          if (!ptr) return
          const mx = (ptr.x - stagePos.x) / scale / PX_PER_M
          const my = (ptr.y - stagePos.y) / scale / PX_PER_M
          onCursorM({ x: mx, y: my })
          if (tool === 'room' && liveEdit) {
            const rect = stage.container().getBoundingClientRect()
            const screen = { x: rect.left + ptr.x, y: rect.top + ptr.y }
            const last = drawPoints[drawPoints.length - 1] ?? null
            const first = drawPoints[0] ?? null
            if (last) {
              const snapped = snapDrawCursor(last, { x: mx, y: my }, {
                ortho,
                freeAngle: freeAngle || e.evt.shiftKey,
                first,
                closeTolM: 0.35,
                gridM,
                snapGrid: false,
              })
              onDrawPreview({
                point: snapped.point,
                closing: snapped.closing,
                lengthM: snapped.lengthM,
                angleDeg: snapped.angleDeg,
                screen,
              })
            } else {
              onDrawPreview({
                point: null,
                closing: false,
                lengthM: 0,
                angleDeg: 0,
                screen,
              })
            }
          }
          if (marqueeStart.current) {
            const s = marqueeStart.current
            setMarquee({ x: s.x, y: s.y, w: mx - s.x, h: my - s.y })
          }
        }}
        onMouseDown={(e) => {
          if (!liveEdit || panning) return
          const stage = e.target.getStage()
          if (!stage || e.target !== stage) return
          const ptr = stage.getPointerPosition()
          if (!ptr) return
          const mx = (ptr.x - stagePos.x) / scale / PX_PER_M
          const my = (ptr.y - stagePos.y) / scale / PX_PER_M

          if (tool !== 'select') {
            placeAt(mx, my, e.evt.shiftKey)
            return
          }

          if (!roomLocked && roomPoints.length >= 3) {
            onSelectWallEdge(null)
          }

          marqueeStart.current = { x: mx, y: my, alt: e.evt.altKey }
          setMarquee({ x: mx, y: my, w: 0, h: 0 })
        }}
        onMouseUp={(e) => {
          if (!marqueeStart.current || !marquee) {
            marqueeStart.current = null
            setMarquee(null)
            return
          }
          const mode = marqueeStart.current.alt ? 'contain' : 'touch'
          if (Math.abs(marquee.w) > 0.15 || Math.abs(marquee.h) > 0.15) {
            const keys = marqueeSelect(elements, marquee, mode, {
              locked: new Set([...lockedKeys, ...(roomLocked ? ['__room__'] : [])]),
              visible,
            })
            onSelectIds(e.evt.shiftKey ? [...new Set([...selectedIds, ...keys])] : keys)
            onVertexMode(null)
          } else if (tool === 'select') {
            onSelectIds([])
            onVertexMode(null)
          }
          marqueeStart.current = null
          setMarquee(null)
        }}
        onDblClick={() => {
          if (tool === 'room' || tool === 'area_poly') finishPolygon()
        }}
      >
        <Layer>
          {floorImg && floorPlan ? (
            <KonvaImage
              image={floorImg}
              listening={!floorPlan.locked}
              opacity={floorPlan.opacity ?? 0.45}
              x={(floorPlan.xM ?? 0) * PX_PER_M}
              y={(floorPlan.yM ?? 0) * PX_PER_M}
              width={(floorPlan.widthM ?? widthM) * PX_PER_M}
              height={(floorPlan.heightM ?? heightM) * PX_PER_M}
            />
          ) : null}
          <Line
            points={flatPoints(roomPoints, PX_PER_M)}
            closed
            fill="rgba(248,250,252,0.92)"
            stroke="#334155"
            strokeWidth={3}
            listening={!roomLocked && liveEdit}
            onClick={() => {
              if (!roomLocked) {
                onSelectIds([])
                onSelectWallEdge(null)
              }
            }}
          />
          {liveEdit && !roomLocked && roomPoints.length >= 3 && tool === 'select' ? (
            <RoomDimensionOverlay
              room={roomPoints}
              unit={cadUnit}
              selectedEdge={selectedWallEdge}
              editing
              onSelectEdge={(i) => {
                onSelectIds([])
                onSelectWallEdge(i)
              }}
            />
          ) : roomPoints.length >= 3 ? (
            <RoomDimensionOverlay
              room={roomPoints}
              unit={cadUnit}
              selectedEdge={null}
              editing={false}
            />
          ) : null}
          {gridLines}
          {[...elements]
            .filter((el) => visible.has(el.clientKey))
            .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
            .map((el) => (
              <ElementGraphics
                key={el.clientKey}
                el={el}
                selected={selectedIds.includes(el.clientKey)}
                hovered={hoverKey === el.clientKey}
                scale={scale}
                draggable={
                  liveEdit &&
                  tool === 'select' &&
                  !panning &&
                  !lockedKeys.has(el.clientKey) &&
                  el.kind !== 'ZONE'
                }
                onMouseEnter={(ev) => {
                  setHoverKey(el.clientKey)
                  const pos = ev.target.getStage()?.getPointerPosition()
                  if (pos) setHoverTip({ x: pos.x, y: pos.y, text: el.name || el.kind })
                }}
                onMouseLeave={() => {
                  setHoverKey(null)
                  setHoverTip(null)
                }}
                onClick={(ev) => {
                  ev.cancelBubble = true
                  if (!liveEdit || tool !== 'select') return
                  const stage = ev.target.getStage()
                  if (!stage) return
                  const ptr = stage.getPointerPosition()
                  if (!ptr) return
                  const mx = (ptr.x - stagePos.x) / scale / PX_PER_M
                  const my = (ptr.y - stagePos.y) / scale / PX_PER_M
                  const stack = hitTestStack(elements, mx, my, { visible, locked: lockedKeys })
                  if (ev.evt.metaKey || ev.evt.ctrlKey) {
                    // deep: bottom-most
                    const deep = stack[stack.length - 1]
                    if (deep) onSelectIds(ev.evt.shiftKey ? toggleSelection(selectedIds, deep) : [deep])
                    return
                  }
                  const now = Date.now()
                  const last = lastClickRef.current
                  const sameSpot =
                    last &&
                    Math.hypot(last.x - mx, last.y - my) < 0.15 &&
                    now - last.t < 600
                  let key: string | null
                  if (sameSpot && last) {
                    key = cycleHit(stack, last.key)
                  } else {
                    key = pickTopHit(stack, elements)
                  }
                  if (key) {
                    lastClickRef.current = { x: mx, y: my, key, t: now }
                    onSelectIds(ev.evt.shiftKey ? toggleSelection(selectedIds, key) : [key])
                    onVertexMode(null)
                  }
                }}
                onDblClick={(ev) => {
                  ev.cancelBubble = true
                  if (el.kind === 'ZONE' && liveEdit) onVertexMode(el.clientKey)
                }}
                onDragMove={(ev) => {
                  if (ev.evt.altKey && !altDup.current) {
                    altDup.current = selectedIds.length ? selectedIds : [el.clientKey]
                  }
                  const node = ev.target
                  const w = el.width * PX_PER_M
                  const h = el.height * PX_PER_M
                  let nx = (node.x() - w / 2) / PX_PER_M
                  let ny = (node.y() - h / 2) / PX_PER_M
                  const sn = snapPoint(nx, ny, {
                    gridM,
                    disabled: !snapOn || ev.evt.metaKey,
                    room: roomPoints,
                    elements,
                    ignoreKeys: new Set([el.clientKey, ...selectedIds]),
                  })
                  setGuides(sn.guides)
                  node.position({
                    x: sn.x * PX_PER_M + w / 2,
                    y: sn.y * PX_PER_M + h / 2,
                  })
                  onTransformLabel({
                    text: `${sn.x.toFixed(2)} × ${sn.y.toFixed(2)} m`,
                    x: node.x(),
                    y: node.y() - h / 2 - 18,
                  })
                }}
                onDragEnd={(ev) => {
                  setGuides([])
                  onTransformLabel(null)
                  const node = ev.target
                  const w = el.width * PX_PER_M
                  const h = el.height * PX_PER_M
                  const nx = (node.x() - w / 2) / PX_PER_M
                  const ny = (node.y() - h / 2) / PX_PER_M
                  const dx = nx - el.x
                  const dy = ny - el.y
                  dupOffsetRef.current = { dx, dy }
                  const keys = selectedIds.includes(el.clientKey) ? selectedIds : [el.clientKey]
                  if (altDup.current) {
                    const copies = keys.map((k) => {
                      const src = elements.find((e) => e.clientKey === k)!
                      return {
                        ...structuredClone(src),
                        clientKey: `el-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                        x: src.x + dx,
                        y: src.y + dy,
                        locationMap: null,
                      }
                    })
                    altDup.current = null
                    onCommitElements('Duplicate', [...elements, ...copies])
                    // reset dragged node
                    node.position({
                      x: el.x * PX_PER_M + w / 2,
                      y: el.y * PX_PER_M + h / 2,
                    })
                    return
                  }
                  onCommitElements(
                    `Move ${el.name || el.kind}`,
                    elements.map((row) =>
                      keys.includes(row.clientKey) ? { ...row, x: row.x + dx, y: row.y + dy } : row,
                    ),
                  )
                }}
                onTransformEnd={(ev) => {
                  const node = ev.target
                  const scaleX = node.scaleX()
                  const scaleY = node.scaleY()
                  node.scaleX(1)
                  node.scaleY(1)
                  const free = Boolean((ev.evt as MouseEvent)?.shiftKey)
                  const rot = snapRotation(node.rotation(), 15, free)
                  node.rotation(rot)
                  const newW = Math.max(gridM, (node.width() * scaleX) / PX_PER_M)
                  const newH = Math.max(gridM, (node.height() * scaleY) / PX_PER_M)
                  const nx = node.x() / PX_PER_M - newW / 2
                  const ny = node.y() / PX_PER_M - newH / 2
                  onTransformLabel(null)
                  onCommitElements(`Transform ${el.name || el.kind}`, elements.map((row) =>
                    row.clientKey === el.clientKey
                      ? { ...row, x: nx, y: ny, width: newW, height: newH, rotationDeg: rot }
                      : row,
                  ))
                }}
              />
            ))}

          {/* aisle clearance — pill centered in gap; leader above if gap too narrow */}
          {gaps.map((g) => {
            const label = g.warn
              ? `${formatMeters(g.gapM)} / min ${minAisleM} m`
              : formatMeters(g.gapM)
            const pillW = Math.max(72, label.length * 6.4 + 16)
            const pillH = 18
            const gapPx = g.gapM * PX_PER_M
            const narrow = gapPx < pillH + 10
            const mx = g.midX * PX_PER_M
            const my = g.midY * PX_PER_M
            // Offset above the gap when narrow so we never cover rack name/badge (badge sits above racks).
            const labelX = mx - pillW / 2
            const labelY = narrow
              ? g.axis === 'y'
                ? my - gapPx / 2 - pillH - 14
                : my - pillH - 16
              : my - pillH / 2
            const fill = g.warn ? 'rgba(254,226,226,0.96)' : 'rgba(250,232,255,0.96)'
            const stroke = g.warn ? '#ef4444' : '#d946ef'
            const textFill = g.warn ? '#b91c1c' : '#a21caf'
            return (
              <Group key={`${g.aKey}-${g.bKey}`} listening={false}>
                {narrow ? (
                  <Line
                    points={[mx, my, mx, labelY + pillH]}
                    stroke={stroke}
                    strokeWidth={1}
                    dash={[3, 3]}
                  />
                ) : null}
                <Rect
                  x={labelX}
                  y={labelY}
                  width={pillW}
                  height={pillH}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={1}
                  cornerRadius={999}
                  shadowColor="rgba(15,23,42,0.18)"
                  shadowBlur={4}
                  shadowOffsetY={1}
                />
                <Text
                  x={labelX}
                  y={labelY + 3}
                  width={pillW}
                  align="center"
                  text={label}
                  fontSize={10}
                  fontStyle="bold"
                  fill={textFill}
                />
              </Group>
            )
          })}

          {guides.map((g, i) =>
            g.kind === 'v' ? (
              <Line
                key={`gv-${i}`}
                points={[g.pos * PX_PER_M, 0, g.pos * PX_PER_M, heightM * PX_PER_M]}
                stroke="#d946ef"
                strokeWidth={1}
                dash={[4, 4]}
                listening={false}
              />
            ) : (
              <Line
                key={`gh-${i}`}
                points={[0, g.pos * PX_PER_M, widthM * PX_PER_M, g.pos * PX_PER_M]}
                stroke="#d946ef"
                strokeWidth={1}
                dash={[4, 4]}
                listening={false}
              />
            ),
          )}

          {marquee ? (
            <Rect
              x={Math.min(marquee.x, marquee.x + marquee.w) * PX_PER_M}
              y={Math.min(marquee.y, marquee.y + marquee.h) * PX_PER_M}
              width={Math.abs(marquee.w) * PX_PER_M}
              height={Math.abs(marquee.h) * PX_PER_M}
              fill="rgba(240,90,40,0.08)"
              stroke="#f05a28"
              strokeWidth={1}
              dash={[4, 3]}
              listening={false}
            />
          ) : null}

          {tool === 'room' || (tool === 'area_poly' && drawPoints.length) ? (
            tool === 'room' ? (
              <RoomCadDraftOverlay
                points={drawPoints}
                preview={drawPreview}
                closing={drawClosing}
                unit={cadUnit}
                showDims
              />
            ) : (
              <Line
                points={flatPoints(drawPoints, PX_PER_M)}
                stroke="#f05a28"
                strokeWidth={2}
                dash={[6, 4]}
                listening={false}
              />
            )
          ) : null}

          {measurePts.length >= 1 ? (
            <Group listening={false}>
              {measurePts.map((p, i) => (
                <Circle key={i} x={p.x * PX_PER_M} y={p.y * PX_PER_M} radius={4} fill="#f05a28" />
              ))}
              {measurePts.length === 2 ? (
                <>
                  <Line
                    points={[
                      measurePts[0]!.x * PX_PER_M,
                      measurePts[0]!.y * PX_PER_M,
                      measurePts[1]!.x * PX_PER_M,
                      measurePts[1]!.y * PX_PER_M,
                    ]}
                    stroke="#f05a28"
                    strokeWidth={2}
                  />
                  <Text
                    x={((measurePts[0]!.x + measurePts[1]!.x) / 2) * PX_PER_M}
                    y={((measurePts[0]!.y + measurePts[1]!.y) / 2) * PX_PER_M - 14}
                    text={formatMeters(
                      Math.hypot(
                        measurePts[1]!.x - measurePts[0]!.x,
                        measurePts[1]!.y - measurePts[0]!.y,
                      ),
                    )}
                    fontSize={12}
                    fill="#f05a28"
                    fontStyle="bold"
                  />
                </>
              ) : null}
            </Group>
          ) : null}

          {/* room vertices when unlocked */}
          {liveEdit && !roomLocked
            ? roomPoints.map((p, i) => (
                <Circle
                  key={`rv-${i}`}
                  x={p.x * PX_PER_M}
                  y={p.y * PX_PER_M}
                  radius={5}
                  fill="#fff"
                  stroke="#334155"
                  strokeWidth={1.5}
                  draggable
                  onDragMove={(ev) => {
                    const free = ev.evt.shiftKey
                    const nx = ev.target.x() / PX_PER_M
                    const ny = ev.target.y() / PX_PER_M
                    const pts = dragVertex(roomPoints, i, { x: nx, y: ny }, { freeAngle: free })
                    const sp = pts[i]!
                    ev.target.position({ x: sp.x * PX_PER_M, y: sp.y * PX_PER_M })
                    onCommitRoom('Move room vertex', pts)
                    const prev = pts[(i - 1 + pts.length) % pts.length]!
                    const next = pts[(i + 1) % pts.length]!
                    onTransformLabel({
                      text: `${midEdgeLabel(prev, sp).len.toFixed(2)} / ${midEdgeLabel(sp, next).len.toFixed(2)} m`,
                      x: sp.x * PX_PER_M,
                      y: sp.y * PX_PER_M - 16,
                    })
                  }}
                  onDragEnd={() => onTransformLabel(null)}
                />
              ))
            : null}
          {liveEdit && !roomLocked
            ? roomPoints.map((p, i) => {
                const q = roomPoints[(i + 1) % roomPoints.length]!
                return (
                  <Line
                    key={`re-${i}`}
                    points={[p.x * PX_PER_M, p.y * PX_PER_M, q.x * PX_PER_M, q.y * PX_PER_M]}
                    stroke="transparent"
                    strokeWidth={14}
                    onDblClick={(ev) => {
                      ev.cancelBubble = true
                      onCommitRoom('Add room vertex', insertVertexOnEdge(roomPoints, i))
                    }}
                  />
                )
              })
            : null}

          {/* zone vertex mode */}
          {vertexModeKey
            ? (() => {
                const el = elements.find((e) => e.clientKey === vertexModeKey)
                const pts = el?.points
                if (!el || !pts || pts.length < 3) return null
                return (
                  <Group>
                    {pts.map((p, i) => {
                      const q = pts[(i + 1) % pts.length]!
                      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
                      return (
                        <Group key={`vm-${i}`}>
                          <Circle
                            x={p.x * PX_PER_M}
                            y={p.y * PX_PER_M}
                            radius={6}
                            fill="#fff"
                            stroke="#f05a28"
                            strokeWidth={2}
                            draggable
                            onDragMove={(ev) => {
                              const free = ev.evt.shiftKey
                              const nx = ev.target.x() / PX_PER_M
                              const ny = ev.target.y() / PX_PER_M
                              const next = dragVertex(pts, i, { x: nx, y: ny }, { freeAngle: free })
                              const sp = next[i]!
                              ev.target.position({ x: sp.x * PX_PER_M, y: sp.y * PX_PER_M })
                              onCommitElements(
                                'Move vertex',
                                elements.map((row) =>
                                  row.clientKey === el.clientKey
                                    ? syncElementBounds({ ...row, points: next })
                                    : row,
                                ),
                              )
                              const prev = next[(i - 1 + next.length) % next.length]!
                              const nxt = next[(i + 1) % next.length]!
                              onTransformLabel({
                                text: `${midEdgeLabel(prev, sp).len.toFixed(2)} · ${midEdgeLabel(sp, nxt).len.toFixed(2)} m`,
                                x: sp.x * PX_PER_M,
                                y: sp.y * PX_PER_M - 18,
                              })
                            }}
                            onDragEnd={() => onTransformLabel(null)}
                          />
                          <Circle
                            x={mid.x * PX_PER_M}
                            y={mid.y * PX_PER_M}
                            radius={5}
                            fill="#f05a28"
                            opacity={0.85}
                            onClick={(ev) => {
                              ev.cancelBubble = true
                              onCommitElements(
                                'Add vertex',
                                elements.map((row) =>
                                  row.clientKey === el.clientKey
                                    ? syncElementBounds({
                                        ...row,
                                        points: insertVertexOnEdge(pts, i),
                                      })
                                    : row,
                                ),
                              )
                            }}
                          />
                          <Text
                            x={mid.x * PX_PER_M - 4}
                            y={mid.y * PX_PER_M - 5}
                            text="+"
                            fontSize={10}
                            fill="#fff"
                            listening={false}
                          />
                        </Group>
                      )
                    })}
                  </Group>
                )
              })()
            : null}

          {liveEdit && !vertexModeKey ? (
            <Transformer
              ref={trRef}
              rotateEnabled
              enabledAnchors={[
                'top-left',
                'top-center',
                'top-right',
                'middle-left',
                'middle-right',
                'bottom-left',
                'bottom-center',
                'bottom-right',
              ]}
              boundBoxFunc={(oldBox, newBox) => {
                if (newBox.width < 8 || newBox.height < 8) return oldBox
                return newBox
              }}
              onTransform={(ev) => {
                const node = ev.target
                const w = (node.width() * node.scaleX()) / PX_PER_M
                const h = (node.height() * node.scaleY()) / PX_PER_M
                const rot = node.rotation()
                onTransformLabel({
                  text: `${w.toFixed(2)}×${h.toFixed(2)} m · ${rot.toFixed(0)}°`,
                  x: node.x(),
                  y: node.y() - 24,
                })
              }}
            />
          ) : null}

          {transformLabel ? (
            <Text
              x={transformLabel.x}
              y={transformLabel.y}
              text={transformLabel.text}
              fontSize={11}
              fill="#d946ef"
              fontStyle="bold"
              listening={false}
            />
          ) : null}
        </Layer>
      </Stage>

      {hoverTip ? (
        <div
          className="pointer-events-none absolute z-20 rounded-md border border-[var(--settings-border)] bg-[var(--card-bg)] px-2 py-1 text-[11px] shadow-md transition-opacity duration-150"
          style={{ left: hoverTip.x + 12, top: hoverTip.y + 12 }}
        >
          {hoverTip.text}
        </div>
      ) : null}
    </div>
  )
}

// silence unused storage kinds import warning in some builds
void LAYOUT_STORAGE_KINDS
