import { cn } from '@/lib/utils'

export function StatusBar({
  cursorM,
  zoomPct,
  selectionCount,
  totalAreaM2,
  snapOn,
  onToggleSnap,
  saveState,
}: {
  cursorM: { x: number; y: number } | null
  zoomPct: number
  selectionCount: number
  totalAreaM2: number
  snapOn: boolean
  onToggleSnap: () => void
  saveState: 'idle' | 'saving' | 'saved' | 'conflict' | 'error'
}) {
  return (
    <div className="flex h-7 shrink-0 items-center gap-3 border-t border-[var(--settings-border)] bg-[var(--card-bg)] px-3 text-[11px] text-[var(--settings-body)]">
      <span className="tabular-nums">
        {cursorM ? `${cursorM.x.toFixed(2)} , ${cursorM.y.toFixed(2)} m` : '—'}
      </span>
      <span className="tabular-nums">{zoomPct}%</span>
      <span>
        {selectionCount} selected
        {totalAreaM2 > 0 ? ` · ${totalAreaM2.toFixed(1)} m²` : ''}
      </span>
      <button
        type="button"
        onClick={onToggleSnap}
        className={cn(
          'rounded px-1.5 py-0.5',
          snapOn ? 'bg-[var(--settings-primary-soft)] text-[var(--settings-title)]' : 'hover:bg-[var(--settings-hover)]',
        )}
      >
        Snap {snapOn ? 'on' : 'off'}
      </button>
      <span className="ms-auto tabular-nums">
        {saveState === 'saving' && 'Saving…'}
        {saveState === 'saved' && 'Saved'}
        {saveState === 'conflict' && 'Conflict — reload'}
        {saveState === 'error' && 'Save failed'}
        {saveState === 'idle' && ''}
      </span>
    </div>
  )
}
