import { Bug } from 'lucide-react'

import { useBugReport } from '@/components/bug-report/BugReportProvider'
import { shellNavClass, sidebarFadeClass, useSidebarCollapsed } from '@/components/layout/shell-frame'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export function BugReportNavButton() {
  const { t } = useI18n()
  const { openBugReport } = useBugReport()
  const { collapsed } = useSidebarCollapsed()

  const btn = (
    <button
      type="button"
      onClick={() => openBugReport()}
      title={t('bugReport.tooltip')}
      className={cn(shellNavClass({ isActive: false, collapsed }), 'w-full text-left')}
    >
      <Bug />
      {collapsed ? (
        <span className="sr-only">{t('bugReport.nav')}</span>
      ) : (
        <span className={sidebarFadeClass(false)}>{t('bugReport.nav')}</span>
      )}
    </button>
  )

  if (!collapsed) return btn

  return (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent side="right">
        {t('bugReport.tooltip')}
        <span className="ml-2 opacity-60">⌘⇧B</span>
      </TooltipContent>
    </Tooltip>
  )
}
