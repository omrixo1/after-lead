import { Circle, Group, Line, Rect, Text } from 'react-konva'

import type { LayoutPoint } from '@afterlead/shared'
import { edgeLength } from '@afterlead/shared'

import {
  dimensionOffset,
  polygonCentroid,
  segmentAngleDeg,
} from '@/pages/wms/layout/designer/roomCad'
import { formatLength, type LengthUnit } from '@/pages/wms/layout/designer/units'
import { flatPoints } from '@/pages/wms/layout/layout-geo'

const PX = 40

/** Dimension line with a gap + pill behind the label so the stroke never crosses the text. */
function DimAnnotation({
  a,
  b,
  centroid,
  label,
  offsetM,
  stroke,
  strokeWidth = 1,
  fill,
  bold,
  onDblClick,
}: {
  a: LayoutPoint
  b: LayoutPoint
  centroid: LayoutPoint
  label: string
  offsetM: number
  stroke: string
  strokeWidth?: number
  fill: string
  bold?: boolean
  onDblClick?: () => void
}) {
  const d = dimensionOffset(a, b, centroid, offsetM)
  const ax = d.ax * PX
  const ay = d.ay * PX
  const bx = d.bx * PX
  const by = d.by * PX
  const mx = d.mx * PX
  const my = d.my * PX
  const dx = bx - ax
  const dy = by - ay
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const labelW = Math.max(40, label.length * 7 + 12)
  const labelH = 16
  const halfGap = labelW / 2 + 4
  const g1x = mx - ux * halfGap
  const g1y = my - uy * halfGap
  const g2x = mx + ux * halfGap
  const g2y = my + uy * halfGap
  // Tick marks at ends
  const nx = -uy
  const ny = ux
  const tick = 5
  return (
    <Group listening={Boolean(onDblClick)}>
      <Line points={[ax, ay, g1x, g1y]} stroke={stroke} strokeWidth={strokeWidth} />
      <Line points={[g2x, g2y, bx, by]} stroke={stroke} strokeWidth={strokeWidth} />
      <Line
        points={[ax - nx * tick, ay - ny * tick, ax + nx * tick, ay + ny * tick]}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      <Line
        points={[bx - nx * tick, by - ny * tick, bx + nx * tick, by + ny * tick]}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      <Rect
        x={mx - labelW / 2}
        y={my - labelH / 2}
        width={labelW}
        height={labelH}
        fill="rgba(248,250,252,0.94)"
        cornerRadius={3}
        listening={Boolean(onDblClick)}
        onDblClick={(ev) => {
          ev.cancelBubble = true
          onDblClick?.()
        }}
      />
      <Text
        x={mx - labelW / 2}
        y={my - 6}
        width={labelW}
        align="center"
        text={label}
        fontSize={11}
        fontStyle={bold ? 'bold' : 'normal'}
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        fill={fill}
      />
    </Group>
  )
}

/** Depth (near-vertical edges) sits closer to the wall than width. */
function dimOffsetForEdge(a: LayoutPoint, b: LayoutPoint): number {
  const isDepth = Math.abs(b.x - a.x) < Math.abs(b.y - a.y)
  return isDepth ? 0.28 : 0.55
}

/** Committed edges (solid) + single preview segment to cursor + architect dims. */
export function RoomCadDraftOverlay({
  points,
  preview,
  closing,
  unit,
  showDims,
}: {
  points: LayoutPoint[]
  preview: LayoutPoint | null
  closing: boolean
  unit: LengthUnit
  showDims?: boolean
}) {
  if (!points.length && !preview) return null
  const centroid = points.length >= 2 ? polygonCentroid(points) : { x: 0, y: 0 }

  return (
    <Group listening={false}>
      {points.length >= 2 ? (
        <Line
          points={flatPoints(points, PX)}
          stroke="#f05a28"
          strokeWidth={2.5}
          lineJoin="round"
          lineCap="round"
          listening={false}
        />
      ) : null}

      {points.map((p, i) => (
        <Circle
          key={`v-${i}`}
          x={p.x * PX}
          y={p.y * PX}
          radius={i === 0 ? 6 : 4}
          fill={i === 0 ? '#f05a28' : '#fff'}
          stroke="#f05a28"
          strokeWidth={1.5}
        />
      ))}

      {points.length >= 1 && preview ? (
        <Line
          points={[
            points[points.length - 1]!.x * PX,
            points[points.length - 1]!.y * PX,
            preview.x * PX,
            preview.y * PX,
          ]}
          stroke={closing ? '#22c55e' : '#f05a28'}
          strokeWidth={2}
          dash={closing ? undefined : [8, 6]}
          listening={false}
        />
      ) : null}

      {showDims
        ? points.map((a, i) => {
            if (i === points.length - 1) return null
            const b = points[i + 1]!
            return (
              <DimAnnotation
                key={`dim-${i}`}
                a={a}
                b={b}
                centroid={centroid}
                label={formatLength(edgeLength(a, b), unit)}
                offsetM={dimOffsetForEdge(a, b) * 0.85}
                stroke="#64748b"
                fill="#334155"
              />
            )
          })
        : null}

      {points.length >= 1 && preview && !closing ? (
        <Text
          x={((points[points.length - 1]!.x + preview.x) / 2) * PX - 28}
          y={((points[points.length - 1]!.y + preview.y) / 2) * PX - 16}
          width={56}
          align="center"
          text={formatLength(edgeLength(points[points.length - 1]!, preview), unit)}
          fontSize={11}
          fontStyle="bold"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fill="#f05a28"
        />
      ) : null}
    </Group>
  )
}

/** Closed room wall dimensions (outside). */
export function RoomDimensionOverlay({
  room,
  unit,
  selectedEdge,
  onSelectEdge,
  editing,
  onEditLength,
}: {
  room: LayoutPoint[]
  unit: LengthUnit
  selectedEdge: number | null
  onSelectEdge?: (i: number) => void
  editing?: boolean
  onEditLength?: (edge: number) => void
}) {
  if (room.length < 3) return null
  const centroid = polygonCentroid(room)
  return (
    <Group>
      {room.map((a, i) => {
        const b = room[(i + 1) % room.length]!
        const len = edgeLength(a, b)
        const selected = selectedEdge === i
        const d = dimensionOffset(a, b, centroid, dimOffsetForEdge(a, b))
        return (
          <Group key={`rd-${i}`}>
            <DimAnnotation
              a={a}
              b={b}
              centroid={centroid}
              label={formatLength(len, unit)}
              offsetM={dimOffsetForEdge(a, b)}
              stroke={selected ? '#f05a28' : '#94a3b8'}
              strokeWidth={selected ? 1.5 : 1}
              fill={selected ? '#c2410c' : '#475569'}
              bold={selected}
              onDblClick={
                onEditLength
                  ? () => {
                      onSelectEdge?.(i)
                      onEditLength(i)
                    }
                  : undefined
              }
            />
            {editing ? (
              <Line
                points={[a.x * PX, a.y * PX, b.x * PX, b.y * PX]}
                stroke="transparent"
                strokeWidth={14}
                onClick={(e) => {
                  e.cancelBubble = true
                  onSelectEdge?.(i)
                }}
              />
            ) : null}
            {editing ? (
              <Text
                x={d.mx * PX - 32}
                y={d.my * PX - 9}
                width={64}
                align="center"
                text={formatLength(len, unit)}
                fontSize={11}
                opacity={0}
                listening
                onDblClick={(e) => {
                  e.cancelBubble = true
                  onSelectEdge?.(i)
                }}
              />
            ) : null}
            {editing && selected ? (
              <Text
                x={d.mx * PX - 20}
                y={d.my * PX + 10}
                width={40}
                align="center"
                text={`${Math.round(segmentAngleDeg(a, b))}°`}
                fontSize={10}
                fill="#f05a28"
                listening={false}
              />
            ) : null}
          </Group>
        )
      })}
    </Group>
  )
}
