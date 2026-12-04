import { useEffect, useRef, useState } from 'react'

import { edgeLength, type LayoutElementDto, type LayoutPoint } from '@afterlead/shared'
import { Button } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { newClientKey } from '@/pages/wms/layout/designer/factory'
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

export function RoomSummaryCard({
  room,
  unit,
}: {
  room: LayoutPoint[]
  unit: LengthUnit
}) {
  const { t } = useI18n()
  if (room.length < 3) return null
  const s = roomSummary(room)
  return (
    <InspectorSection title={t('wms.layout.roomSummary')}>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-body-sm">
        <dt className="text-[var(--settings-body)]">{t('wms.layout.area')}</dt>
        <dd className="tabular-nums" dir="ltr">
          {s.areaM2.toFixed(1)} m²
        </dd>
        <dt className="text-[var(--settings-body)]">{t('wms.layout.perimeter')}</dt>
        <dd className="tabular-nums" dir="ltr">
          {formatLength(s.perimeterM, unit)}
        </dd>
        <dt className="text-[var(--settings-body)]">{t('wms.layout.walls')}</dt>
        <dd className="tabular-nums">{s.walls}</dd>
        <dt className="text-[var(--settings-body)]">{t('wms.layout.bounding')}</dt>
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
  focusToken,
}: {
  room: LayoutPoint[]
  edgeIndex: number
  unit: LengthUnit
  canEdit: boolean
  onCommitRoom: (label: string, pts: LayoutPoint[]) => void
  onAddDoor: (el: LayoutElementDto) => void
  onClear: () => void
  focusToken?: number
}) {
  const { t } = useI18n()
  const a = room[edgeIndex]
  const b = room[(edgeIndex + 1) % room.length]
  const len = a && b ? edgeLength(a, b) : 0
  const ang = a && b ? segmentAngleDeg(a, b) : 0
  const lenRef = useRef<HTMLInputElement>(null)
  const [lenStr, setLenStr] = useState('')
  const [angStr, setAngStr] = useState('')
  const [which, setWhich] = useState<WallMoveEnd>('end')
  const [doorW, setDoorW] = useState('3')
  const [doorDist, setDoorDist] = useState('2')

  useEffect(() => {
    setLenStr(unit === 'cm' ? String(Number((len * 100).toFixed(1))) : String(Number(len.toFixed(3))))
    setAngStr(String(Math.round(ang)))
  }, [len, ang, edgeIndex, unit])

  useEffect(() => {
    if (!focusToken) return
    lenRef.current?.focus()
    lenRef.current?.select()
  }, [focusToken])

  if (!a || !b) return null

  const applyLength = () => {
    const m = parseLengthInput(lenStr, unit)
    if (m == null || m <= 0 || !canEdit) return
    onCommitRoom(t('wms.layout.history.resizeWallN', { n: edgeIndex + 1 }), resizeWall(room, edgeIndex, m, which))
  }

  const applyAngle = () => {
    const d = Number(angStr)
    if (!Number.isFinite(d) || !canEdit) return
    onCommitRoom(t('wms.layout.history.angleWallN', { n: edgeIndex + 1 }), setWallAngle(room, edgeIndex, d, which))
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
      name: t('wms.layout.name.door'),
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
    <InspectorSection title={t('wms.layout.wallN', { n: edgeIndex + 1 })}>
      <p className="mb-2 text-body-xs text-[var(--settings-body)]">
        {t('wms.layout.wallCurrent', {
          len: formatLength(len, unit),
          ang: Math.round(ang),
        })}
      </p>
      <label className="mb-2 block text-body-xs text-[var(--settings-body)]">
        {t('wms.layout.moveEnd')}
        <select
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
          value={which}
          disabled={!canEdit}
          onChange={(e) => setWhich(e.target.value as WallMoveEnd)}
        >
          <option value="end">{t('wms.layout.endVertex')}</option>
          <option value="start">{t('wms.layout.startVertex')}</option>
          <option value="both">{t('wms.layout.bothCenter')}</option>
        </select>
      </label>
      <label className="block text-label-sm">
        {t('wms.layout.lengthAny')}
        <input
          ref={lenRef}
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
          value={lenStr}
          disabled={!canEdit}
          dir="ltr"
          onChange={(e) => setLenStr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyLength()
          }}
        />
      </label>
      <Button type="button" size="sm" className="mt-1.5 w-full" disabled={!canEdit} onClick={applyLength}>
        {t('wms.layout.applyLength')}
      </Button>
      <label className="mt-3 block text-button">
        {t('wms.layout.angle')} {t('wms.layout.degreesShort')}
        <input
          className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
          value={angStr}
          disabled={!canEdit}
          dir="ltr"
          onChange={(e) => setAngStr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyAngle()
          }}
        />
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mt-1.5 w-full"
        disabled={!canEdit}
        onClick={applyAngle}
      >
        {t('wms.layout.applyAngle')}
      </Button>

      <div className="mt-4 space-y-2 border-t border-[var(--settings-border)] pt-3">
        <p className="text-body-sm">{t('wms.layout.doorOnWall')}</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-body-xs text-[var(--settings-body)]">
            {t('wms.layout.width')}
            <input
              className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
              value={doorW}
              disabled={!canEdit}
              dir="ltr"
              onChange={(e) => setDoorW(e.target.value)}
            />
          </label>
          <label className="text-body-xs text-[var(--settings-body)]">
            {t('wms.layout.fromCorner')}
            <input
              className="mt-1 h-8 w-full rounded-md border border-[var(--settings-border)] px-2 text-body-sm"
              value={doorDist}
              disabled={!canEdit}
              dir="ltr"
              onChange={(e) => setDoorDist(e.target.value)}
            />
          </label>
        </div>
        <Button type="button" size="sm" className="w-full" disabled={!canEdit} onClick={placeDoor}>
          {t('wms.layout.placeDoor')}
        </Button>
      </div>
      <button type="button" className="mt-3 text-body-xs underline" onClick={onClear}>
        {t('wms.layout.clearWall')}
      </button>
    </InspectorSection>
  )
}
