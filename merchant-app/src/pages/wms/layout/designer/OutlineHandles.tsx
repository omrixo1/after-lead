import { useRef, useState } from 'react'
import { Circle, Group, Line, Text } from 'react-konva'
import type Konva from 'konva'

import { edgeLength, insertVertexOnEdge, type LayoutPoint } from '@afterlead/shared'

import { useI18n } from '@/lib/i18n'
import { PX_PER_M } from '@/pages/wms/layout/designer/LayoutStage'
import { deleteRoomVertex, pushWall } from '@/pages/wms/layout/designer/roomCad'
import { formatLength, type LengthUnit } from '@/pages/wms/layout/designer/units'
import { dragVertex } from '@/pages/wms/layout/layout-geo'

type Props = {
  points: LayoutPoint[]
  unit: LengthUnit
  selectedEdge: number | null
  selectedCorner: number | null
  onChange: (label: string, points: LayoutPoint[]) => void
  onSelectEdge: (index: number | null) => void
  onSelectCorner: (index: number | null) => void
  onCornerMenu: (at: { x: number; y: number; index: number }) => void
  onHover: (text: string | null) => void
}

function projectOnSegment(a: LayoutPoint, b: LayoutPoint, p: LayoutPoint): LayoutPoint {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy || 1
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
  t = Math.min(1, Math.max(0, t))
  return { x: a.x + dx * t, y: a.y + dy * t }
}

function pointerM(node: Konva.Node): LayoutPoint | null {
  const stage = node.getStage()
  const ptr = stage?.getRelativePointerPosition()
  if (!ptr) return null
  return { x: ptr.x / PX_PER_M, y: ptr.y / PX_PER_M }
}

export function OutlineHandles({
  points,
  unit,
  selectedEdge,
  selectedCorner,
  onChange,
  onSelectEdge,
  onSelectCorner,
  onCornerMenu,
  onHover,
}: Props) {
  const { t } = useI18n()
  const [hoverEdge, setHoverEdge] = useState<number | null>(null)
  const plusDrag = useRef<{ edge: number; moved: boolean; committed: boolean } | null>(null)

  if (points.length < 3) return null

  return (
    <Group>
      {points.map((a, i) => {
        const b = points[(i + 1) % points.length]!
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        const hot = hoverEdge === i || selectedEdge === i
        const len = formatLength(edgeLength(a, b), unit)
        return (
          <Group key={`edge-${i}`}>
            <Line
              points={[a.x * PX_PER_M, a.y * PX_PER_M, b.x * PX_PER_M, b.y * PX_PER_M]}
              stroke={hot ? '#f05a28' : 'transparent'}
              strokeWidth={hot ? 3 : 16}
              hitStrokeWidth={18}
              draggable
              onMouseEnter={() => {
                setHoverEdge(i)
                onHover(t('wms.layout.wallHover', { len }))
              }}
              onMouseLeave={() => {
                setHoverEdge((cur) => (cur === i ? null : cur))
                onHover(null)
              }}
              onClick={(ev) => {
                ev.cancelBubble = true
                onSelectEdge(i)
                onSelectCorner(null)
              }}
              onDblClick={(ev) => {
                ev.cancelBubble = true
                const p = pointerM(ev.target)
                if (!p) return
                const at = projectOnSegment(a, b, p)
                onChange(t('wms.layout.history.addCorner'), insertVertexOnEdge(points, i, at))
                onSelectCorner(i + 1)
              }}
              onDragStart={(ev) => {
                ev.target.position({ x: 0, y: 0 })
              }}
              onDragMove={(ev) => {
                const node = ev.target
                const dx = node.x() / PX_PER_M
                const dy = node.y() / PX_PER_M
                node.position({ x: 0, y: 0 })
                if (Math.hypot(dx, dy) < 0.001) return
                onChange(t('wms.layout.history.moveWall'), pushWall(points, i, { dx, dy }, ev.evt.shiftKey))
                onSelectEdge(i)
              }}
              onDragEnd={(ev) => {
                ev.target.position({ x: 0, y: 0 })
              }}
            />
            {hot ? (
              <Text
                x={mid.x * PX_PER_M - 70}
                y={mid.y * PX_PER_M - 28}
                width={140}
                align="center"
                text={t('wms.layout.wallHover', { len })}
                fontSize={11}
                fill="#9a3412"
                listening={false}
              />
            ) : null}
            <Group
              x={mid.x * PX_PER_M}
              y={mid.y * PX_PER_M}
              draggable
              onMouseDown={(ev) => {
                ev.cancelBubble = true
                plusDrag.current = { edge: i, moved: false, committed: false }
              }}
              onDragMove={(ev) => {
                const node = ev.target
                if (Math.hypot(node.x() - mid.x * PX_PER_M, node.y() - mid.y * PX_PER_M) > 4) {
                  if (plusDrag.current) plusDrag.current.moved = true
                }
              }}
              onDragEnd={(ev) => {
                const node = ev.target
                const drag = plusDrag.current
                const at = { x: node.x() / PX_PER_M, y: node.y() / PX_PER_M }
                node.position({ x: mid.x * PX_PER_M, y: mid.y * PX_PER_M })
                if (drag?.moved) {
                  drag.committed = true
                  onChange(t('wms.layout.history.addCorner'), insertVertexOnEdge(points, i, at))
                  onSelectCorner(i + 1)
                  onSelectEdge(null)
                }
              }}
              onClick={(ev) => {
                ev.cancelBubble = true
                if (plusDrag.current?.moved || plusDrag.current?.committed) {
                  plusDrag.current = null
                  return
                }
                plusDrag.current = null
                onChange(t('wms.layout.history.addCorner'), insertVertexOnEdge(points, i))
                onSelectCorner(i + 1)
                onSelectEdge(null)
              }}
            >
              <Circle radius={8} fill="#f05a28" stroke="#fff" strokeWidth={1.5} />
              <Text x={-4} y={-5} text="+" fontSize={12} fontStyle="bold" fill="#fff" listening={false} />
            </Group>
          </Group>
        )
      })}
      {points.map((p, i) => (
        <Circle
          key={`corner-${i}`}
          x={p.x * PX_PER_M}
          y={p.y * PX_PER_M}
          radius={selectedCorner === i ? 7 : 5}
          fill={selectedCorner === i ? '#f05a28' : '#fff'}
          stroke="#334155"
          strokeWidth={1.5}
          draggable
          onMouseDown={(ev) => {
            ev.cancelBubble = true
            onSelectCorner(i)
            onSelectEdge(null)
          }}
          onContextMenu={(ev) => {
            ev.evt.preventDefault()
            ev.cancelBubble = true
            const stage = ev.target.getStage()
            const pos = stage?.getPointerPosition()
            onSelectCorner(i)
            if (pos) onCornerMenu({ x: pos.x, y: pos.y, index: i })
          }}
          onDragMove={(ev) => {
            const free = ev.evt.shiftKey
            const nx = ev.target.x() / PX_PER_M
            const ny = ev.target.y() / PX_PER_M
            const next = dragVertex(points, i, { x: nx, y: ny }, { freeAngle: free })
            const sp = next[i]!
            ev.target.position({ x: sp.x * PX_PER_M, y: sp.y * PX_PER_M })
            onChange(t('wms.layout.history.moveCorner'), next)
          }}
          onDblClick={(ev) => {
            ev.cancelBubble = true
            if (points.length <= 3) return
            onChange(t('wms.layout.history.deleteCorner'), deleteRoomVertex(points, i))
            onSelectCorner(null)
          }}
        />
      ))}
    </Group>
  )
}
