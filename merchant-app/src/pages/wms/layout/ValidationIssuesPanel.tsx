export type LayoutUiIssue = {
  code: string
  message: string
  elementClientKey?: string
}

export function ValidationIssuesPanel({
  issues,
  onSelect,
}: {
  issues: LayoutUiIssue[]
  onSelect: (clientKey: string | undefined) => void
}) {
  if (!issues.length) return null
  return (
    <div className="border-b border-[var(--settings-border)] bg-amber-50 px-3 py-2 dark:bg-amber-950/30">
      <p className="text-[12px] font-semibold text-amber-900 dark:text-amber-100">
        {issues.length} validation issue{issues.length === 1 ? '' : 's'}
      </p>
      <ul className="mt-1 max-h-28 space-y-1 overflow-y-auto">
        {issues.map((iss, i) => (
          <li key={`${iss.code}-${iss.elementClientKey ?? i}`}>
            <button
              type="button"
              className="w-full rounded-md px-2 py-1 text-start text-[12px] text-amber-950 hover:bg-amber-100/80 dark:text-amber-50 dark:hover:bg-amber-900/40"
              onClick={() => onSelect(iss.elementClientKey)}
            >
              <span className="font-medium">{iss.code}</span>
              <span className="text-amber-800 dark:text-amber-200"> — {iss.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
