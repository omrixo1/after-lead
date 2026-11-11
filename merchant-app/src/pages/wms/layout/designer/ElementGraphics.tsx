import { Group, Line, Rect, Text, Arc, Circle, Path } from 'react-konva'

import { LAYOUT_STORAGE_KINDS, polygonAreaM2, type LayoutElementDto } from '@afterlead/shared'
import { isLayoutEntranceMarker } from '@afterlead/shared'

import { fillFor } from '@/pages/wms/layout/layout-colors'
import { flatPoints } from '@/pages/wms/layout/layout-geo'
import type { LabelPlacement } from '@/pages/wms/layout/designer/labelLayout'
import { useI18n } from '@/lib/i18n'
import { layoutElementLabel, localizeLayoutName } from '@/pages/wms/layout/layout-names'

const PX = 40
const WALL_THICK_M = 0.2

type Props = {
  el: LayoutElementDto
  selected: boolean
  hovered: boolean
  scale: number
  muted?: boolean
  invalid?: boolean
  warningReason?: string | null
  labelPlacement?: LabelPlacement | null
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

function WarningBadge({ x, y, scale }: { x: number; y: number; scale: number }) {
  const s = 1 / Math.max(scale, 0.35)
  return (
    <Group x={x} y={y} listening={false} scaleX={s} scaleY={s}>
      <Path
        data="M0,-8 L7,6 L-7,6 Z"
        fill="#ef4444"
        stroke="#7f1d1d"
        strokeWidth={1}
      />
      <Text x={-2.5} y={-5} text="!" fontSize={10} fontStyle="bold" fill="#fff" />
    </Group>
  )
}

export function ElementGraphics({
  el,
  selected,
  hovered,
  scale,
  muted,
  invalid,
  warningReason,
  labelPlacement,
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
  const { t } = useI18n()
  const displayName = layoutElementLabel(el, t)
  const lodDetail = scale >= 0.55
  const showLabel = scale >= 0.35 && (el.width * PX * scale > 36 || el.kind === 'ZONE')
  const crisp = 1 / Math.max(scale, 0.25)
  const stroke = invalid
    ? '#ef4444'
    : selected
      ? '#f05a28'
      : hovered
        ? 'rgba(240,90,40,0.85)'
        : 'rgba(15,23,42,0.45)'
  const strokeW = invalid || selected || hovered ? 2 * crisp : crisp
  const opacity = muted ? 0.35 : 1
  const isStorage = LAYOUT_STORAGE_KINDS.includes(
    el.kind as (typeof LAYOUT_STORAGE_KINDS)[number],
  )
  const bayCount = Math.max(1, Number((el.config as Record<string, unknown> | undefined)?.bayCount ?? 1))
  const levelCount = Math.max(1, Number((el.config as Record<string, unknown> | undefined)?.levelCount ?? 1))
  const entrance = isLayoutEntranceMarker(el)
  const zonePts = el.kind === 'ZONE' && el.points && el.points.length >= 3 ? el.points : null
  const fill = invalid
    ? 'rgba(239,68,68,0.35)'
    : (occupancyFill ?? fillFor(el))
  const cx = el.x * PX + (el.width * PX) / 2
  const cy = el.y * PX + (el.height * PX) / 2
  const area =
    zonePts && zonePts.length >= 3
      ? polygonAreaM2(zonePts)
      : el.width * el.height
  const rot = el.rotationDeg ?? 0

  const common = {
    listening,
    onClick,
    onDblClick,
    onMouseEnter,
    onMouseLeave,
  }

  if (zonePts) {
    const softFill =
      typeof fill === 'string' && fill.startsWith('rgba')
        ? fill.replace(/[\d.]+\)$/, (m) => {
            const n = Number.parseFloat(m)
            return `${Number.isFinite(n) ? Math.min(n, 0.12) : 0.1})`
          })
        : 'rgba(16,185,129,0.1)'
    const anchor = labelPlacement?.areaAnchor
    const labelX = (anchor?.x ?? cx / PX) * PX
    const labelY = (anchor?.y ?? cy / PX) * PX
    return (
      <Group opacity={opacity} {...common}>
        <Line
          id={el.clientKey}
          points={flatPoints(zonePts, PX)}
          closed
          fill={invalid ? 'rgba(239,68,68,0.18)' : softFill}
          stroke={stroke}
          strokeWidth={strokeW}
          dash={hovered && !selected ? [6, 4] : undefined}
        />
        {lodDetail
          ? hatchLines(
              Math.max(...zonePts.map((p) => p.x)) * PX - Math.min(...zonePts.map((p) => p.x)) * PX,
              Math.max(...zonePts.map((p) => p.y)) * PX - Math.min(...zonePts.map((p) => p.y)) * PX,
              22,
            )
              .slice(0, 18)
              .map((pts, i) => (
                <Line
                  key={`pat-${i}`}
                  x={Math.min(...zonePts.map((p) => p.x)) * PX}
                  y={Math.min(...zonePts.map((p) => p.y)) * PX}
                  points={pts}
                  stroke="rgba(16,185,129,0.08)"
                  strokeWidth={crisp}
                  listening={false}
                />
              ))
          : null}
        {showLabel ? (
          <Text
            x={labelX - 48}
            y={labelY - 12}
            width={96}
            align="center"
            text={`${localizeLayoutName(el.name, t) || t('wms.layout.name.storageShort')}\n${area.toFixed(1)} m²`}
            fontSize={11}
            fontStyle="bold"
            fill="#0f172a"
            listening={false}
          />
        ) : null}
        {invalid ? <WarningBadge x={labelX + 40} y={labelY - 16} scale={scale} /> : null}
      </Group>
    )
  }

  if (el.kind === 'WALL') {
    const thick = Math.max(el.height, WALL_THICK_M) * PX
    return (
      <Group
        id={el.clientKey}
        x={cx}
        y={cy}
        offsetX={(el.width * PX) / 2}
        offsetY={thick / 2}
        rotation={rot}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Rect
          width={el.width * PX}
          height={thick}
          fill={invalid ? '#ef4444' : '#27272a'}
          stroke={stroke}
          strokeWidth={strokeW}
          lineJoin="miter"
        />
        {invalid ? <WarningBadge x={el.width * PX - 4} y={-6} scale={scale} /> : null}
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
        rotation={rot}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Rect
          width={el.width * PX}
          height={el.height * PX}
          fill="#a8a29e"
          stroke={stroke}
          strokeWidth={strokeW}
        />
        <Arc
          x={0}
          y={el.height * PX}
          innerRadius={0}
          outerRadius={r * 0.85}
          angle={90}
          fill="rgba(148,163,184,0.18)"
          stroke="rgba(100,116,139,0.55)"
          strokeWidth={crisp}
          listening={false}
        />
        {invalid ? <WarningBadge x={el.width * PX - 4} y={-6} scale={scale} /> : null}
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
        rotation={rot}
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
        rotation={rot}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Rect width={w} height={h} fill="#52525b" stroke={stroke} strokeWidth={strokeW} />
        {hatchLines(w, h, 6).map((pts, i) => (
          <Line key={i} points={pts} stroke="rgba(255,255,255,0.25)" strokeWidth={crisp} listening={false} />
        ))}
        {invalid ? <WarningBadge x={w - 4} y={-6} scale={scale} /> : null}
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
        rotation={rot}
        draggable={draggable}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        opacity={opacity}
        {...common}
      >
        <Rect width={w} height={h} fill="rgba(244,63,94,0.2)" stroke={stroke} strokeWidth={strokeW} />
        {hatchLines(w, h, 10).map((pts, i) => (
          <Line key={i} points={pts} stroke="rgba(244,63,94,0.45)" strokeWidth={1.5 * crisp} listening={false} />
        ))}
      </Group>
    )
  }

  // Storage units
  const w = el.width * PX
  const h = el.height * PX
  const hideName = labelPlacement?.hideName
  const nameOffY = (labelPlacement?.nameOffsetY ?? 0) * PX
  return (
    <Group
      id={el.clientKey}
      x={cx}
      y={cy}
      offsetX={w / 2}
      offsetY={h / 2}
      rotation={rot}
      draggable={draggable}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onTransformEnd={onTransformEnd}
      opacity={opacity}
      {...common}
    >
      {/* soft shadow */}
      <Rect
        x={2}
        y={3}
        width={w}
        height={h}
        fill="rgba(15,23,42,0.18)"
        cornerRadius={2}
        listening={false}
      />
      <Rect
        width={w}
        height={h}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeW}
        cornerRadius={2}
        dash={el.kind === 'FLOOR_BULK' ? [4, 3] : undefined}
      />
      {/* pick-face darker edge (bottom local = pick side) */}
      {isStorage ? (
        <Rect
          x={0}
          y={h - 3}
          width={w}
          height={3}
          fill="rgba(15,23,42,0.35)"
          listening={false}
        />
      ) : null}
      {isStorage && lodDetail && bayCount > 1
        ? Array.from({ length: bayCount - 1 }, (_, i) => (
            <Line
              key={`bay-${i}`}
              points={[((i + 1) / bayCount) * w, 2, ((i + 1) / bayCount) * w, h - 3]}
              stroke="rgba(255,255,255,0.55)"
              strokeWidth={crisp}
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
              height={h - 8}
              stroke="rgba(255,255,255,0.35)"
              strokeWidth={crisp}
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
                strokeWidth={crisp}
                listening={false}
              />
            )
          })
        : null}
      {isStorage && lodDetail ? (
        <Line
          points={[w / 2 - 6, h + 2, w / 2, h + 10, w / 2 + 6, h + 2]}
          closed
          fill="#f05a28"
          listening={false}
        />
      ) : null}
      {/* Name once (no duplicate aisle letter). Badge sits above the rack so it never covers the name. */}
      {showLabel && !hideName ? (
        <Group x={4} y={4 + nameOffY} rotation={-rot} listening={false}>
          <Rect
            x={-2}
            y={-1}
            width={Math.min(w - 6, Math.max(36, displayName.length * 6.2 + 8))}
            height={14}
            fill="rgba(255,255,255,0.88)"
            cornerRadius={2}
          />
          <Text text={displayName} fontSize={10} fill="#0f172a" />
        </Group>
      ) : null}
      {showLabel && levelCount > 0 ? (
        <Group x={w - 2} y={-12} rotation={-rot} listening={false}>
          <Rect x={-22} y={0} width={24} height={14} fill="rgba(15,23,42,0.72)" cornerRadius={3} />
          <Text
            x={-22}
            y={1}
            width={24}
            align="center"
            text={`${levelCount}L`}
            fontSize={10}
            fontStyle="bold"
            fill="#fff"
          />
        </Group>
      ) : null}
      {invalid ? (
        <Group listening={false}>
          <WarningBadge x={w - 6} y={-8} scale={scale} />
          {warningReason ? null : null}
        </Group>
      ) : null}
    </Group>
  )
}
