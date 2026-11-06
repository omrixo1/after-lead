import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { formatAreaLocale, formatNumberLocale } from '@/pages/wms/layout/locale-format'

export function StatusBar({
  cursorM,
  zoomPct,
  selectionCount,
  totalAreaM2,
  snapOn,
  onToggleSnap,
  saveState,
  inspectorOpen,
  hint,
}: {
  cursorM: { x: number; y: number } | null
  zoomPct: number
  selectionCount: number
  totalAreaM2: number
  snapOn: boolean
  onToggleSnap: () => void
  saveState: 'idle' | 'saving' | 'saved' | 'conflict' | 'error'
  inspectorOpen?: boolean
  hint?: string | null
}) {
  const { t, locale } = useI18n()
  return (
    <div className={cn('wms-floating wms-floating--status text-[var(--settings-body)]', inspectorOpen && 'wms-floating--status-beside-inspector')}>
      <span className="tabular-nums" dir="ltr">
        {cursorM
          ? `${formatNumberLocale(cursorM.x, locale)} , ${formatNumberLocale(cursorM.y, locale)} m`
          : '—'}
      </span>
      <span className="tabular-nums" dir="ltr">
        {zoomPct}%
      </span>
      <span>
        {t('wms.layout.selected', { count: selectionCount })}
        {totalAreaM2 > 0 ? ` · ${formatAreaLocale(totalAreaM2, locale)}` : ''}
      </span>
      <button
        type="button"
        onClick={onToggleSnap}
        className={cn(
          'rounded px-1.5 py-0.5',
          snapOn
            ? 'bg-[var(--settings-primary-soft)] text-[var(--settings-title)]'
            : 'hover:bg-[var(--settings-hover)]',
        )}
      >
        {snapOn ? t('wms.layout.snapOn') : t('wms.layout.snapOff')}
      </button>
      {hint ? <span className="min-w-0 flex-1 truncate">{hint}</span> : null}
      <span className="ms-auto tabular-nums">
        {saveState === 'saving' && t('wms.layout.savingShort')}
        {saveState === 'saved' && t('wms.layout.saved')}
        {saveState === 'conflict' && t('wms.layout.conflict')}
        {saveState === 'error' && t('wms.layout.saveFailed')}
        {saveState === 'idle' && ''}
      </span>
    </div>
  )
}
