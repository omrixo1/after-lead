export type BugReportOpenDetail = {
  requestId?: string | null
  prefillsDescription?: string
}

const EVENT = 'afterlead:open-bug-report'

export function openBugReportDialog(detail: BugReportOpenDetail = {}) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(EVENT, { detail }))
}

export function subscribeBugReportOpen(handler: (detail: BugReportOpenDetail) => void) {
  const listener = (e: Event) => {
    const ce = e as CustomEvent<BugReportOpenDetail>
    handler(ce.detail ?? {})
  }
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
