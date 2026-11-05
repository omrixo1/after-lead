import { Group, Line, Rect, Text, Arc, Circle } from 'react-konva'

import { LAYOUT_STORAGE_KINDS, polygonAreaM2, type LayoutElementDto } from '@afterlead/shared'
import { isLayoutEntranceMarker } from '@afterlead/shared'

import { fillFor } from '@/pages/wms/layout/layout-colors'
import { flatPoints } from '@/pages/wms/layout/layout-geo'

const PX = 40

type Props = {
  el: LayoutElementDto
  selected: boolean
  hovered: boolean
  scale: number
  muted?: boolean
  occupancyFill?: string | null
  listening?: boolean
  onClick?: (e: import('konva').default.KonvaEventObject<MouseEvent>) => void
  onDblClick?: (e: import('konva').default.KonvaEventObject<MouseEvent>) => void
  onMouseEnter?: (e: import('konva').default.KonvaEventObject<MouseEvent>) => void
  onMouseLeave?: () => void
  onDragMove?: (e: import('konva').default.KonvaEventObject<DragEvent>) => void
  onDragEnd?: (e: import('konva').default.KonvaEventObject<DragEvent>) => void
  onTransformEnd?: (e: import('konva').default.KonvaEventObject<Event>) => void
  draggable?: boolean
}

function hatchLines(w: number, h: number, step = 8): number[][] {
  const lines: number[][] = []
  for (let i = -h; i < w + h; i += step) {
    lines.push([i, 0, i + h, h])
  }
  return lines
}

export function ElementGraphics({
  el,
  selected,
  hovered,
  scale,
  muted,
  occupancyFill,
  listening = true,
  onClick,
  onDblClick,
  onMouseEnter,
  onMouseLeave,
  onDragMove,
  onDragEnd,
  onTransformEnd,
  draggable,
}: Props) {
  const lodDetail = scale >= 0.55
  const showLabel = scale >= 0.35 && (el.width * PX * scale > 36 || el.kind === 'ZONE')
  const stroke = selected
    ? '#f05a28'
    : hovered
      ? 'rgba(240,90,40,0.85)'
      : 'rgba(0,0,0,0.3)'
  const strokeW = selected || hovered ? 2.5 : 1
  const opacity = muted ? 0.35 : 1
  const isStorage = LAYOUT_STORAGE_KINDS.includes(
    el.kind as (typeof LAYOUT_STORAGE_KINDS)[number],
  )
  const bayCount = Math.max(1, Number((el.config as Record<string, unknown> | undefined)?.bayCount ?? 1))
  const levelCount = Math.max(1, Number((el.config as Record<string, unknown> | undefined)?.levelCount ?? 1))
  const aisle = String((el.config as Record<string, unknown> | undefined)?.aisle ?? '')
  const entrance = isLayoutEntranceMarker(el)
  const zonePts = el.kind === 'ZONE' && el.points && el.points.length >= 3 ? el.points : null
  const fill = occupancyFill ?? fillFor(el)
  const cx = el.x * PX + (el.width * PX) / 2
  const cy = el.y * PX + (el.height * PX) / 2
  const area =
    zonePts && zonePts.length >= 3
      ? polygonAreaM2(zonePts)
      : el.width * el.height

  const common = {
    listening,
    onClick,
    onDblClick,
    onMouseEnter,
    onMouseLeave,
  }

  if (zonePts) {
    return (
      <Group opacity={opacity} {...common}>
        <Line
          id={el.clientKey}
          points={flatPoints(zonePts, PX)}
          closed
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeW}
          dash={hovered && !selected ? [6, 4] : undefined}
        />
        {/* subtle pattern */}
        {lodDetail
          ? hatchLines(
              Math.max(...zonePts.map((p) => p.x)) * PX - Math.min(...zonePts.map((p) => p.x)) * PX,
              Math.max(...zonePts.map((p) => p.y)) * PX - Math.min(...zonePts.map((p) => p.y)) * PX,
              18,
            )
              .slice(0, 24)
              .map((pts, i) => (
                <Line
                  key={`pat-${i}`}
                  x={Math.min(...zonePts.map((p) => p.x)) * PX}
                  y={Math.min(...zonePts.map((p) => p.y)) * PX}
                  points={pts}
                  stroke="rgba(16,185,129,0.12)"
                  strokeWidth={1}
                  listening={false}
                />
              ))
          : null}
        {showLabel ? (
          <Text
            x={el.x * PX}
            y={cy - 10}
            width={el.width * PX}
            align="center"
            text={`${el.name || 'Storage'}\n${area.toFixed(1)} m²`}
            fontSize={11}
            fontStyle="bold"
            fill="#0f172a"
            listening={false}
          />
        ) : null}
      </Group>
    )
  }

  if (el.kind === 'WALL') {
    return (
      <Group
        id={el.clientKey}
        x={cx}
        y={cy}
        offsetX={(el.width * PX) / 2}
        offsetY={(el.height * PX) / 2}
        rotation={el.rotationDeg ?? 0}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Rect
          width={el.width * PX}
          height={Math.max(el.height, 0.2) * PX}
          fill="#3f3f46"
          stroke={stroke}
          strokeWidth={strokeW}
          cornerRadius={1}
        />
      </Group>
    )
  }

  if (el.kind === 'DOOR' && !entrance) {
    const r = Math.max(el.width, el.height) * PX
    return (
      <Group
        id={el.clientKey}
        x={cx}
        y={cy}
        offsetX={(el.width * PX) / 2}
        offsetY={(el.height * PX) / 2}
        rotation={el.rotationDeg ?? 0}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Rect width={el.width * PX} height={el.height * PX} fill="#a8a29e" stroke={stroke} strokeWidth={strokeW} />
        <Arc
          x={0}
          y={el.height * PX}
          innerRadius={0}
          outerRadius={r * 0.85}
          angle={90}
          fill="rgba(148,163,184,0.18)"
          stroke="rgba(100,116,139,0.55)"
          strokeWidth={1}
          listening={false}
        />
      </Group>
    )
  }

  if (entrance) {
    return (
      <Group
        id={el.clientKey}
        x={cx}
        y={cy}
        offsetX={(el.width * PX) / 2}
        offsetY={(el.height * PX) / 2}
        rotation={el.rotationDeg ?? 0}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Circle
          x={(el.width * PX) / 2}
          y={(el.height * PX) / 2}
          radius={Math.min(el.width, el.height) * PX * 0.55}
          fill="#f97316"
          stroke={stroke}
          strokeWidth={strokeW}
        />
        <Text
          x={0}
          y={(el.height * PX) / 2 - 5}
          width={el.width * PX}
          align="center"
          text="E"
          fontSize={12}
          fontStyle="bold"
          fill="#fff"
          listening={false}
        />
      </Group>
    )
  }

  if (el.kind === 'COLUMN') {
    const w = el.width * PX
    const h = el.height * PX
    return (
      <Group
        id={el.clientKey}
        x={cx}
        y={cy}
        offsetX={w / 2}
        offsetY={h / 2}
        rotation={el.rotationDeg ?? 0}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Rect width={w} height={h} fill="#52525b" stroke={stroke} strokeWidth={strokeW} />
        {hatchLines(w, h, 6).map((pts, i) => (
          <Line key={i} points={pts} stroke="rgba(255,255,255,0.25)" strokeWidth={1} listening={false} />
        ))}
      </Group>
    )
  }

  if (el.kind === 'NO_GO') {
    const w = el.width * PX
    const h = el.height * PX
    return (
      <Group
        id={el.clientKey}
        x={cx}
        y={cy}
        offsetX={w / 2}
        offsetY={h / 2}
        rotation={el.rotationDeg ?? 0}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Rect width={w} height={h} fill="rgba(244,63,94,0.2)" stroke={stroke} strokeWidth={strokeW} />
        {hatchLines(w, h, 10).map((pts, i) => (
          <Line key={i} points={pts} stroke="rgba(244,63,94,0.45)" strokeWidth={1.5} listening={false} />
        ))}
      </Group>
    )
  }

  // Storage units
  const w = el.width * PX
  const h = el.height * PX
  return (
    <Group
      id={el.clientKey}
      x={cx}
      y={cy}
      offsetX={w / 2}
      offsetY={h / 2}
      rotation={el.rotationDeg ?? 0}
      draggable={draggable}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onTransformEnd={onTransformEnd}
      opacity={opacity}
      {...common}
    >
      <Rect
        width={w}
        height={h}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeW}
        cornerRadius={2}
        dash={el.kind === 'FLOOR_BULK' ? [4, 3] : undefined}
      />
      {isStorage && lodDetail && bayCount > 1
        ? Array.from({ length: bayCount - 1 }, (_, i) => (
            <Line
              key={`bay-${i}`}
              points={[((i + 1) / bayCount) * w, 0, ((i + 1) / bayCount) * w, h]}
              stroke="rgba(255,255,255,0.5)"
              strokeWidth={1}
              listening={false}
            />
          ))
        : null}
      {el.kind === 'PALLET_RACK' && lodDetail
        ? Array.from({ length: Math.min(bayCount, 8) }, (_, i) => (
            <Rect
              key={`slot-${i}`}
              x={(i / bayCount) * w + 3}
              y={3}
              width={w / bayCount - 6}
              height={h - 6}
              stroke="rgba(255,255,255,0.35)"
              strokeWidth={1}
              listening={false}
            />
          ))
        : null}
      {el.kind === 'BIN_WALL' && lodDetail
        ? Array.from({ length: Math.min(bayCount * 2, 16) }, (_, i) => {
            const cols = Math.min(bayCount, 8)
            const col = i % cols
            const row = Math.floor(i / cols)
            return (
              <Rect
                key={`cell-${i}`}
                x={(col / cols) * w + 2}
                y={(row / 3) * h + 2}
                width={w / cols - 4}
                height={h / 3 - 4}
                stroke="rgba(255,255,255,0.4)"
                strokeWidth={0.8}
                listening={false}
              />
            )
          })
        : null}
      {/* pick face arrow */}
      {isStorage && lodDetail ? (
        <Line
          points={[w / 2 - 6, h + 2, w / 2, h + 10, w / 2 + 6, h + 2]}
          closed
          fill="#f05a28"
          listening={false}
        />
      ) : null}
      {showLabel && aisle ? (
        <Text
          x={-14}
          y={h / 2 - 6}
          text={aisle}
          fontSize={11}
          fontStyle="bold"
          fill="#fff"
          listening={false}
        />
      ) : null}
      {showLabel && levelCount > 0 ? (
        <Text
          x={w - 22}
          y={2}
          text={`${levelCount}L`}
          fontSize={10}
          fontStyle="bold"
          fill="#fff"
          listening={false}
        />
      ) : null}
      {showLabel ? (
        <Text
          x={4}
          y={4}
          text={el.name || el.kind}
          fontSize={10}
          fill="#0f172a"
          listening={false}
        />
      ) : null}
    </Group>
  )
}
