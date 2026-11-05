import { useEffect, useState } from 'react'

import { edgeLength, type LayoutPoint } from '@afterlead/shared'
import { Button } from '@afterlead/ui'

import {
  doorOnWallPose,
  resizeWall,
  roomSummary,
  segmentAngleDeg,
  setWallAngle,
  type WallMoveEnd,
} from '@/pages/wms/layout/designer/roomCad'
import {
  formatLength,
  parseLengthInput,
  type LengthUnit,
} from '@/pages/wms/layout/designer/units'
import { InspectorSection } from '@/pages/wms/layout/designer-chrome'
import type { LayoutElementDto } from '@afterlead/shared'
import { newClientKey } from '@/pages/wms/layout/designer/factory'

export function RoomSummaryCard({
  room,
  unit,
}: {
  room: LayoutPoint[]
  unit: LengthUnit
}) {
  if (room.length < 3) return null
  const s = roomSummary(room)
  return (
    <InspectorSection title="Room">
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[12px]">
        <dt className="text-[var(--settings-body)]">Area</dt>
        <dd className="tabular-nums" dir="ltr">
          {s.areaM2.toFixed(1)} m²
        </dd>
        <dt className="text-[var(--settings-body)]">Perimeter</dt>
        <dd className="tabular-nums" dir="ltr">
          {formatLength(s.perimeterM, unit)}
        </dd>
        <dt className="text-[var(--settings-body)]">Walls</dt>
        <dd className="tabular-nums">{s.walls}</dd>
        <dt className="text-[var(--settings-body)]">Bounds</dt>
        <dd className="tabular-nums" dir="ltr">
          {formatLength(s.boundW, unit)} × {formatLength(s.boundD, unit)}
        </dd>
      </dl>
    </InspectorSection>
  )
}

export function RoomWallInspector({
  room,
  edgeIndex,
  unit,
  canEdit,
  onCommitRoom,
  onAddDoor,
  onClear,
}: {
  room: LayoutPoint[]
  edgeIndex: number
  unit: LengthUnit
  canEdit: boolean
  onCommitRoom: (label: string, pts: LayoutPoint[]) => void
  onAddDoor: (el: LayoutElementDto) => void
  onClear: () => void
}) {
  const a = room[edgeIndex]
  const b = room[(edgeIndex + 1) % room.length]
  const len = a && b ? edgeLength(a, b) : 0
  const ang = a && b ? segmentAngleDeg(a, b) : 0
  const [lenStr, setLenStr] = useState('')
  const [angStr, setAngStr] = useState('')
  const [which, setWhich] = useState<WallMoveEnd>('end')
  const [doorW, setDoorW] = useState('3')
  const [doorDist, setDoorDist] = useState('2')

  useEffect(() => {
    setLenStr(unit === 'cm' ? String(Number((len * 100).toFixed(1))) : String(Number(len.toFixed(3))))
    setAngStr(String(Math.round(ang)))
  }, [len, ang, edgeIndex, unit])

  if (!a || !b) return null

  const applyLength = () => {
    const m = parseLengthInput(lenStr, unit)
    if (m == null || m <= 0 || !canEdit) return
    onCommitRoom(`Resize wall ${edgeIndex + 1}`, resizeWall(room, edgeIndex, m, which))
  }

  const applyAngle = () => {
    const d = Number(angStr)
    if (!Number.isFinite(d) || !canEdit) return
    onCommitRoom(`Angle wall ${edgeIndex + 1}`, setWallAngle(room, edgeIndex, d, which))
  }

  const placeDoor = () => {
    const w = parseLengthInput(doorW, unit)
    const dist = parseLengthInput(doorDist, unit)
    if (w == null || dist == null || !canEdit) return
    const pose = doorOnWallPose(room, edgeIndex, dist, w)
    if (!pose) return
    onAddDoor({
      clientKey: newClientKey('door'),
      kind: 'DOOR',
      zoneType: null,
      name: 'Door',
      x: pose.x,
      y: pose.y,
      width: pose.width,
      height: pose.height,
      rotationDeg: pose.rotationDeg,
      zIndex: 3,
      config: { onWall: edgeIndex, distFromStartM: dist },
    })
  }

  return (
    <InspectorSection title={`Wall ${edgeIndex + 1}`}>
      <p className="mb-2 text-[11px] text-[var(--settings-body)]">
        Current {formatLength(len, unit)} · {Math.round(ang)}°
      </p>
      <label className="mb-2 block text-[11px] text-[var(--settings-body)]">
        Move end
        <select
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
          value={which}
          disabled={!canEdit}
          onChange={(e) => setWhich(e.target.value as WallMoveEnd)}
        >
          <option value="end">End vertex</option>
          <option value="start">Start vertex</option>
          <option value="both">Both (center)</option>
        </select>
      </label>
      <label className="block text-[12px]">
        Length ({unit})
        <input
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
          value={lenStr}
          disabled={!canEdit}
          onChange={(e) => setLenStr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyLength()
          }}
        />
      </label>
      <Button type="button" size="sm" className="mt-1.5 w-full" disabled={!canEdit} onClick={applyLength}>
        Apply length
      </Button>
      <label className="mt-3 block text-[12px]">
        Angle (°)
        <input
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
          value={angStr}
          disabled={!canEdit}
          onChange={(e) => setAngStr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyAngle()
          }}
        />
      </label>
      <Button type="button" size="sm" variant="outline" className="mt-1.5 w-full" disabled={!canEdit} onClick={applyAngle}>
        Apply angle
      </Button>

      <div className="mt-4 space-y-2 border-t border-[var(--settings-border)] pt-3">
        <p className="text-[12px] font-medium">Door on this wall</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-[var(--settings-body)]">
            Width
            <input
              className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
              value={doorW}
              disabled={!canEdit}
              onChange={(e) => setDoorW(e.target.value)}
              placeholder="3 m"
            />
          </label>
          <label className="text-[11px] text-[var(--settings-body)]">
            From corner
            <input
              className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-[12px]"
              value={doorDist}
              disabled={!canEdit}
              onChange={(e) => setDoorDist(e.target.value)}
              placeholder="2 m"
            />
          </label>
        </div>
        <Button type="button" size="sm" className="w-full" disabled={!canEdit} onClick={placeDoor}>
          Place door
        </Button>
      </div>
      <button type="button" className="mt-3 text-[11px] underline" onClick={onClear}>
        Clear wall selection
      </button>
    </InspectorSection>
  )
}
