import { AlignHorizontalSpaceAround, Copy, Grid3x3, Lock, RotateCw, Trash2 } from 'lucide-react'

import { Button } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'

export function ContextToolbar({
  x,
  y,
  onRotate90,
  onDuplicate,
  onArray,
  onAlign,
  onLock,
  onDelete,
  locked,
}: {
  x: number
  y: number
  onRotate90: () => void
  onDuplicate: () => void
  onArray: () => void
  onAlign: () => void
  onLock: () => void
  onDelete: () => void
  locked?: boolean
}) {
  const { t } = useI18n()
  return (
    <div
      className="pointer-events-auto absolute z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-[var(--settings-border)] bg-[var(--card-bg)] p-1 shadow-lg"
      style={{ left: x, top: Math.max(8, y - 44) }}
    >
      <Button type="button" size="sm" variant="ghost" title={t('wms.layout.rotate90')} onClick={onRotate90}>
        <RotateCw className="size-3.5" />
      </Button>
      <Button type="button" size="sm" variant="ghost" title={t('wms.layout.duplicate')} onClick={onDuplicate}>
        <Copy className="size-3.5" />
      </Button>
      <Button type="button" size="sm" variant="ghost" title={t('wms.layout.array')} onClick={onArray}>
        <Grid3x3 className="size-3.5" />
      </Button>
      <Button type="button" size="sm" variant="ghost" title={t('wms.layout.align')} onClick={onAlign}>
        <AlignHorizontalSpaceAround className="size-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        title={locked ? t('wms.layout.unlock') : t('wms.layout.lock')}
        onClick={onLock}
      >
        <Lock className={locked ? 'size-3.5 text-[var(--brand-accent,#f05a28)]' : 'size-3.5'} />
      </Button>
      <Button type="button" size="sm" variant="ghost" title={t('wms.layout.delete')} onClick={onDelete}>
        <Trash2 className="size-3.5 text-red-500" />
      </Button>
    </div>
  )
}
