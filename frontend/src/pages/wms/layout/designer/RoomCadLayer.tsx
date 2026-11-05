import { Circle, Group, Line, Text } from 'react-konva'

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
            const len = edgeLength(a, b)
            const d = dimensionOffset(a, b, centroid, 0.4)
            return (
              <Group key={`dim-${i}`}>
                <Line
                  points={[d.ax * PX, d.ay * PX, d.bx * PX, d.by * PX]}
                  stroke="#64748b"
                  strokeWidth={1}
                />
                <Text
                  x={d.mx * PX - 28}
                  y={d.my * PX - 8}
                  width={56}
                  align="center"
                  text={formatLength(len, unit)}
                  fontSize={11}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fill="#334155"
                />
              </Group>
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
}: {
  room: LayoutPoint[]
  unit: LengthUnit
  selectedEdge: number | null
  onSelectEdge?: (i: number) => void
  editing?: boolean
}) {
  if (room.length < 3) return null
  const centroid = polygonCentroid(room)
  return (
    <Group>
      {room.map((a, i) => {
        const b = room[(i + 1) % room.length]!
        const len = edgeLength(a, b)
        const d = dimensionOffset(a, b, centroid, 0.55)
        const selected = selectedEdge === i
        return (
          <Group key={`rd-${i}`}>
            <Line
              points={[d.ax * PX, d.ay * PX, d.bx * PX, d.by * PX]}
              stroke={selected ? '#f05a28' : '#94a3b8'}
              strokeWidth={selected ? 1.5 : 1}
              listening={false}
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
            <Text
              x={d.mx * PX - 32}
              y={d.my * PX - 9}
              width={64}
              align="center"
              text={formatLength(len, unit)}
              fontSize={11}
              fontStyle={selected ? 'bold' : 'normal'}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fill={selected ? '#c2410c' : '#475569'}
              listening={Boolean(editing)}
              onDblClick={(e) => {
                e.cancelBubble = true
                onSelectEdge?.(i)
              }}
            />
            {editing && selected ? (
              <Text
                x={d.mx * PX - 20}
                y={d.my * PX + 8}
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
