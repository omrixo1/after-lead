import { useState } from 'react'

import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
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

const SHAPE_KEYS: { id: ReadyShapeId; key: 'wms.layout.shape.rectangle' | 'wms.layout.shape.l' | 'wms.layout.shape.u' | 'wms.layout.shape.t' | 'wms.layout.shape.trapezoid' | 'wms.layout.shape.triangle' }[] = [
  { id: 'rectangle', key: 'wms.layout.shape.rectangle' },
  { id: 'l_shape', key: 'wms.layout.shape.l' },
  { id: 'u_shape', key: 'wms.layout.shape.u' },
  { id: 't_shape', key: 'wms.layout.shape.t' },
  { id: 'trapezoid', key: 'wms.layout.shape.trapezoid' },
  { id: 'triangle', key: 'wms.layout.shape.triangle' },
]

type RoomShapeDialogProps = {
  unit: LengthUnit
  onApply: (points: { x: number; y: number }[]) => void
  onClose: () => void
}

export function RoomShapeDialog({ open, ...props }: RoomShapeDialogProps & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && props.onClose()}>
      <DialogContent
        overlayClassName="z-[60]"
        className="z-[60] max-w-md border-[var(--settings-border)] bg-[var(--card-bg)] p-5"
      >
        <RoomShapeForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

function RoomShapeForm({ unit, onApply, onClose }: RoomShapeDialogProps) {
  const { t } = useI18n()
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
        dir="ltr"
        placeholder={`e.g. 20 or 2000cm`}
      />
    </label>
  )

  return (
    <>
      <DialogTitle className="text-[15px] font-semibold tracking-normal text-[var(--settings-title)]">
        {t('wms.layout.shapeTitle')}
      </DialogTitle>
      <DialogDescription className="mt-1 text-[12px] text-[var(--settings-body)]">{t('wms.layout.shapeDesc')}</DialogDescription>
      <p className="mt-1 text-[12px] text-[var(--settings-body)]">
        {t('wms.layout.shapeBody', { unit })}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {SHAPE_KEYS.map((s) => (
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
            {t(s.key)}
          </button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {field('w', t('wms.layout.width'))}
        {field('d', t('wms.layout.depth'))}
        {id === 'l_shape' || id === 'u_shape' || id === 't_shape' ? (
          <>
            {field('cutW', t('wms.layout.cutW'))}
            {field('cutD', t('wms.layout.cutD'))}
          </>
        ) : null}
        {id === 'trapezoid' ? field('topW', t('wms.layout.topW')) : null}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t('wms.layout.cancel')}
        </Button>
        <Button
          type="button"
          onClick={() => {
            onApply(buildReadyShape(id, dims))
            onClose()
          }}
        >
          {t('wms.layout.applyShape')}
        </Button>
      </div>
    </>
  )
}
