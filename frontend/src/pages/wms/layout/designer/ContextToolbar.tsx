import { AlignHorizontalSpaceAround, Copy, Grid3x3, Lock, RotateCw, Trash2 } from 'lucide-react'

import { Button } from '@afterlead/ui'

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
  return (
    <div
      className="pointer-events-auto absolute z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-[var(--settings-border)] bg-[var(--card-bg)] p-1 shadow-lg"
      style={{ left: x, top: Math.max(8, y - 44) }}
    >
      <Button type="button" size="sm" variant="ghost" title="Rotate 90°" onClick={onRotate90}>
        <RotateCw className="size-3.5" />
      </Button>
      <Button type="button" size="sm" variant="ghost" title="Duplicate" onClick={onDuplicate}>
        <Copy className="size-3.5" />
      </Button>
      <Button type="button" size="sm" variant="ghost" title="Array" onClick={onArray}>
        <Grid3x3 className="size-3.5" />
      </Button>
      <Button type="button" size="sm" variant="ghost" title="Align" onClick={onAlign}>
        <AlignHorizontalSpaceAround className="size-3.5" />
      </Button>
      <Button type="button" size="sm" variant="ghost" title={locked ? 'Unlock' : 'Lock'} onClick={onLock}>
        <Lock className={locked ? 'size-3.5 text-[var(--brand-accent,#f05a28)]' : 'size-3.5'} />
      </Button>
      <Button type="button" size="sm" variant="ghost" title="Delete" onClick={onDelete}>
        <Trash2 className="size-3.5 text-red-500" />
      </Button>
    </div>
  )
}
