import { useI18n } from '@/lib/i18n'

export function HistoryPanel({
  labels,
  onUndoTo,
}: {
  labels: string[]
  onUndoTo?: (index: number) => void
}) {
  const { t } = useI18n()
  if (!labels.length) {
    return (
      <p className="p-3 text-label-sm text-[var(--settings-body)]">{t('wms.layout.historyEmpty')}</p>
    )
  }
  return (
    <ul className="max-h-64 space-y-0.5 overflow-y-auto p-2">
      {labels.map((label, i) => (
        <li key={`${label}-${i}`}>
          <button
            type="button"
            className="w-full rounded-md px-2 py-1.5 text-start text-button text-[var(--settings-label)] hover:bg-[var(--settings-hover)]"
            onClick={() => onUndoTo?.(i)}
          >
            {label}
          </button>
        </li>
      ))}
    </ul>
  )
}
