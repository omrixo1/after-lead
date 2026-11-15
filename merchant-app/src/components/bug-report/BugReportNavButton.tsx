import { Bug } from 'lucide-react'

import { useBugReport } from '@/components/bug-report/bug-report-context'
import { useSidebarCollapsed } from '@/components/layout/shell-frame'
import { RailTooltip, railItemClass } from '@/components/layout/sidebar-rail'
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

  if (collapsed) {
    return (
      <RailTooltip label={t('bugReport.tooltip')} hint="⌘⇧B">
        <button
          type="button"
          onClick={() => openBugReport()}
          aria-label={t('bugReport.tooltip')}
          className={railItemClass(false)}
        >
          <Bug />
        </button>
      </RailTooltip>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => openBugReport()}
          aria-label={t('bugReport.tooltip')}
          className={cn(
            'inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] text-[#e3e3e3] hover:bg-white/10 hover:text-white',
            '[&_svg]:size-4 [&_svg]:shrink-0',
          )}
        >
          <Bug />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">
        {t('bugReport.tooltip')}
        <span className="ml-2 opacity-60">⌘⇧B</span>
      </TooltipContent>
    </Tooltip>
  )
}
