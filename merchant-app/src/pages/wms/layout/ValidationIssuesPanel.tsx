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
 <div className="border-b border-[var(--settings-border)] bg-tone-warning px-3 py-2 bg-tone-warning-fg/30">
 <p className="text-body-sm text-tone-warning-fg text-tone-warning">
 {issues.length} validation issue{issues.length === 1 ? '' : 's'}
 </p>
 <ul className="mt-1 max-h-28 space-y-1 overflow-y-auto">
 {issues.map((iss, i) => (
 <li key={`${iss.code}-${iss.elementClientKey ?? i}`}>
 <button
 type="button"
 className="w-full rounded-md px-2 py-1 text-start text-button text-tone-warning-fg hover:bg-tone-warning/80 text-tone-warning hover:bg-tone-warning-fg/40"
 onClick={() => onSelect(iss.elementClientKey)}
 >
 <span className="font-medium">{iss.code}</span>
 <span className="text-tone-warning-fg text-tone-warning"> — {iss.message}</span>
 </button>
 </li>
 ))}
 </ul>
 </div>
 )
}
