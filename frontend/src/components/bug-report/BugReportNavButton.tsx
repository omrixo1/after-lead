import { Bug } from 'lucide-react'

import { useBugReport } from '@/components/bug-report/BugReportProvider'
import { useSidebarCollapsed } from '@/components/layout/shell-frame'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** Icône bug à côté du menu profil (sidebar). */
export function BugReportNavButton() {
  const { t } = useI18n()
  const { openBugReport } = useBugReport()
  const { collapsed } = useSidebarCollapsed()

  const btn = (
    <button
      type="button"
      onClick={() => openBugReport()}
      aria-label={t('bugReport.tooltip')}
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] text-[#e3e3e3] hover:bg-white/10 hover:text-white',
        '[&_svg]:size-4 [&_svg]:shrink-0',
        collapsed && 'w-full',
      )}
    >
      <Bug />
    </button>
  )

  return (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent side={collapsed ? 'right' : 'top'}>
        {t('bugReport.tooltip')}
        <span className="ml-2 opacity-60">⌘⇧B</span>
      </TooltipContent>
    </Tooltip>
  )
}
