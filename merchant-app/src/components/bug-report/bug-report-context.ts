import { createContext, useContext } from 'react'

import { openBugReportDialog, type BugReportOpenDetail } from '@/lib/bug-report/open'

/**
 * Keep this module free of runtime imports besides React + the event bus:
 * a Vite hot update of BugReportDialog / rings must never re-create the context
 * object while a mounted BugReportProvider still provides the old one
 * (that surfaces as "useBugReport outside provider" in RouteErrorFallback).
 */

export type BugReportContextValue = {
  openBugReport: (detail?: BugReportOpenDetail) => void
}

export const BugReportCtx = createContext<BugReportContextValue | null>(null)

export function useBugReport(): BugReportContextValue {
  const ctx = useContext(BugReportCtx)
  if (ctx) return ctx
  // HMR / error-boundary remounts can briefly leave the button without a matching
  // Provider instance — fall back to the window event so the shell never crashes.
  return {
    openBugReport: (detail?: BugReportOpenDetail) => openBugReportDialog(detail),
  }
}
