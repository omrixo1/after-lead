import { Bug } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { BugReportDialog } from '@/components/bug-report/BugReportDialog'
import { ensureBugConsoleRing } from '@/lib/bug-report/rings'
import { subscribeBugReportOpen, type BugReportOpenDetail } from '@/lib/bug-report/open'
import { useI18n } from '@/lib/i18n'

type Ctx = {
  openBugReport: (detail?: BugReportOpenDetail) => void
}

const BugReportCtx = createContext<Ctx | null>(null)

export function useBugReport() {
  const ctx = useContext(BugReportCtx)
  if (!ctx) throw new Error('useBugReport outside provider')
  return ctx
}

export function BugReportProvider({
  children,
  sourceApp = 'app',
  endpoint = '/support/bug-reports',
}: {
  children: ReactNode
  sourceApp?: 'app' | 'admin'
  endpoint?: '/support/bug-reports' | '/platform/bug-reports'
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState<BugReportOpenDetail>({})
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    ensureBugConsoleRing()
  }, [])

  const openBugReport = useCallback((d: BugReportOpenDetail = {}) => {
    setDetail(d)
    setOpen(true)
  }, [])

  useEffect(() => subscribeBugReportOpen(openBugReport), [openBugReport])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey
      if (meta && e.shiftKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault()
        openBugReport()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openBugReport])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4500)
    return () => window.clearTimeout(id)
  }, [toast])

  const value = useMemo(() => ({ openBugReport }), [openBugReport])

  return (
    <BugReportCtx.Provider value={value}>
      {children}
      <BugReportDialog
        open={open}
        onOpenChange={setOpen}
        requestIdHint={detail.requestId}
        prefillsDescription={detail.prefillsDescription}
        sourceApp={sourceApp}
        endpoint={endpoint}
        onSuccess={(ref) => setToast(t('bugReport.success', { ref }))}
      />
      {toast ? (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-[80] max-w-md -translate-x-1/2 rounded-lg border border-teal-200 bg-white px-4 py-2.5 text-[13px] shadow-lg dark:border-teal-900 dark:bg-neutral-900"
        >
          <span className="mr-2 inline-flex size-5 items-center justify-center rounded-full bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200">
            <Bug className="size-3" />
          </span>
          {toast}
        </div>
      ) : null}
    </BugReportCtx.Provider>
  )
}
