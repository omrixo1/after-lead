import { useState } from 'react'

import { Button } from '@afterlead/ui'

import {
  DEFAULT_SHAPE_DIMS,
  buildReadyShape,
  type ReadyShapeId,
  type ShapeDims,
} from '@/pages/wms/layout/designer/roomShapes'
import {
  formatLength,
  parseLengthInput,
  type LengthUnit,
} from '@/pages/wms/layout/designer/units'

const SHAPES: { id: ReadyShapeId; label: string }[] = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'l_shape', label: 'L-shape' },
  { id: 'u_shape', label: 'U-shape' },
  { id: 't_shape', label: 'T-shape' },
  { id: 'trapezoid', label: 'Trapezoid' },
  { id: 'triangle', label: 'Triangle' },
]

export function RoomShapeDialog({
  unit,
  onApply,
  onClose,
}: {
  unit: LengthUnit
  onApply: (points: { x: number; y: number }[]) => void
  onClose: () => void
}) {
  const [id, setId] = useState<ReadyShapeId>('l_shape')
  const [dims, setDims] = useState<ShapeDims>(DEFAULT_SHAPE_DIMS.l_shape)
  const [draft, setDraft] = useState<Record<string, string>>({})

  const setField = (key: keyof ShapeDims, raw: string) => {
    setDraft((d) => ({ ...d, [key]: raw }))
    const m = parseLengthInput(raw, unit)
    if (m != null && m > 0) setDims((prev) => ({ ...prev, [key]: m }))
  }

  const field = (key: keyof ShapeDims, label: string) => (
    <label key={key} className="block text-[12px] text-[var(--settings-body)]">
      {label}
      <input
        value={draft[key] ?? formatLength(dims[key] ?? 0, unit).replace(` ${unit}`, '')}
        onChange={(e) => setField(key, e.target.value)}
        className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-[13px]"
        placeholder={`e.g. 20 or 2000cm`}
      />
    </label>
  )

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-5 shadow-xl">
        <p className="text-[15px] font-semibold text-[var(--settings-title)]">Ready room shapes</p>
        <p className="mt-1 text-[12px] text-[var(--settings-body)]">
          One-click footprint with editable dimensions ({unit}).
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SHAPES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setId(s.id)
                setDims(DEFAULT_SHAPE_DIMS[s.id])
                setDraft({})
              }}
              className={`rounded-full px-3 py-1 text-[12px] ${
                id === s.id
                  ? 'bg-[var(--settings-primary-soft)] font-semibold text-[var(--settings-title)]'
                  : 'bg-[var(--settings-hover)] text-[var(--settings-body)]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {field('w', 'Width')}
          {field('d', 'Depth')}
          {id === 'l_shape' || id === 'u_shape' || id === 't_shape' ? (
            <>
              {field('cutW', 'Cut-out width')}
              {field('cutD', 'Cut-out depth')}
            </>
          ) : null}
          {id === 'trapezoid' ? field('topW', 'Top width') : null}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => {
              onApply(buildReadyShape(id, dims))
              onClose()
            }}
          >
            Apply shape
          </Button>
        </div>
      </div>
    </div>
  )
}
