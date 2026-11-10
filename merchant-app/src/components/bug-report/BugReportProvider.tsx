import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { toast } from '@afterlead/ui'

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
        onSuccess={(ref) => toast.success(t('bugReport.success', { ref }))}
      />
    </BugReportCtx.Provider>
  )
}
