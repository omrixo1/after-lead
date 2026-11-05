import { useEffect, useRef, useState } from 'react'

import { Button } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import {
  formatAngle,
  formatLength,
  parseAngleInput,
  parseLengthInput,
  type LengthUnit,
} from '@/pages/wms/layout/designer/units'

export function RoomDrawHud({
  visible,
  screenPos,
  lengthM,
  angleDeg,
  unit,
  ortho,
  canClose,
  runningPerimeterM,
  pointCount,
  onOrtho,
  onLengthCommit,
  onAngleCommit,
  onCloseShape,
  onOpenShapes,
  onCancel,
}: {
  visible: boolean
  screenPos: { x: number; y: number } | null
  lengthM: number
  angleDeg: number
  unit: LengthUnit
  ortho: boolean
  canClose: boolean
  runningPerimeterM: number
  pointCount: number
  onOrtho: (v: boolean) => void
  onLengthCommit: (meters: number) => void
  onAngleCommit: (deg: number) => void
  onCloseShape: () => void
  onOpenShapes: () => void
  onCancel: () => void
}) {
  const { t } = useI18n()
  const [lenStr, setLenStr] = useState('')
  const [angStr, setAngStr] = useState('')
  const [focus, setFocus] = useState<'len' | 'ang'>('len')
  const lenRef = useRef<HTMLInputElement>(null)
  const angRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!visible) return
    setLenStr(lengthM > 0.001 ? metersToDraft(lengthM, unit) : '')
    setAngStr(String(Math.round(normalize(angleDeg))))
  }, [lengthM, angleDeg, unit, visible, screenPos?.x, screenPos?.y])

  useEffect(() => {
    if (!visible) return
    const timer = window.setTimeout(() => {
      ;(focus === 'len' ? lenRef : angRef).current?.focus()
      ;(focus === 'len' ? lenRef : angRef).current?.select()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [visible, focus, pointCount])

  if (!visible || !screenPos) return null

  const commitLen = () => {
    const m = parseLengthInput(lenStr, unit)
    if (m != null && m > 0) onLengthCommit(m)
  }
  const commitAng = () => {
    const a = parseAngleInput(angStr)
    if (a != null) onAngleCommit(a)
  }

  return (
    <div
      className="pointer-events-auto absolute z-30 min-w-[220px] rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)]/95 p-2 shadow-lg backdrop-blur"
      style={{
        left: Math.min(screenPos.x + 16, window.innerWidth - 260),
        top: Math.min(screenPos.y + 16, window.innerHeight - 160),
      }}
      dir="ltr"
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] uppercase tracking-wide text-[var(--settings-body)]">
        <span>{t('wms.layout.wallN', { n: pointCount || 1 })}</span>
        <span>Σ {formatLength(runningPerimeterM, unit)}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <label className="flex flex-1 flex-col gap-0.5 text-[10px] text-[var(--settings-body)]">
          {t('wms.layout.length')}
          <input
            ref={lenRef}
            value={lenStr}
            onFocus={() => setFocus('len')}
            onChange={(e) => setLenStr(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault()
                setFocus('ang')
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                commitLen()
              }
            }}
            className="h-8 rounded-md border border-[var(--settings-border)] px-2 text-[13px] font-semibold text-[var(--settings-title)]"
            placeholder={`12 / 350cm / 3m50`}
          />
        </label>
        <label className="flex w-[72px] flex-col gap-0.5 text-[10px] text-[var(--settings-body)]">
          {t('wms.layout.angle')}
          <input
            ref={angRef}
            value={angStr}
            onFocus={() => setFocus('ang')}
            onChange={(e) => setAngStr(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault()
                setFocus('len')
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                commitAng()
                commitLen()
              }
            }}
            className="h-8 rounded-md border border-[var(--settings-border)] px-2 text-[13px] text-[var(--settings-title)]"
            placeholder="0"
          />
        </label>
      </div>
      <p className="mt-1 text-[10px] text-[var(--settings-body)]">
        {t('wms.layout.hudHint', {
          len: formatLength(lengthM, unit),
          ang: formatAngle(angleDeg),
        })}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          variant={ortho ? 'default' : 'outline'}
          onClick={() => onOrtho(!ortho)}
          title="F8"
        >
          {ortho ? t('wms.layout.orthoOn') : t('wms.layout.orthoOff')}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onOpenShapes}>
          {t('wms.layout.shapes')}
        </Button>
        <Button type="button" size="sm" disabled={!canClose} onClick={onCloseShape}>
          {t('wms.layout.closeShape')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {t('wms.layout.esc')}
        </Button>
      </div>
    </div>
  )
}

function metersToDraft(m: number, unit: LengthUnit): string {
  if (unit === 'mm') return String(Math.round(m * 1000))
  if (unit === 'cm') return String(Number((m * 100).toFixed(1)))
  return String(Number(m.toFixed(2)))
}

function normalize(deg: number) {
  let d = deg % 360
  if (d < 0) d += 360
  return d
}
