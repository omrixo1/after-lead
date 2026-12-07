import { Bug } from 'lucide-react'

import { useBugReport } from '@/components/bug-report/bug-report-context'
import { useSidebarCollapsed } from '@/components/layout/shell-frame'
import { RailTooltip } from '@/components/layout/sidebar-rail'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { SHORTCUT_BUG } from '@/lib/keyboard-shortcuts'
import { cn } from '@/lib/utils'

/**
 * Sidebar bug icon: 32px tertiary button next to the account block (stacked under the
 * store logo when the sidebar is collapsed). Separate from the account menu trigger.
 * Opens the same bug dialog (screenshot + context) as the menu row and ⌘⇧B.
 */
export function BugReportNavButton() {
  const { t } = useI18n()
  const { openBugReport } = useBugReport()
  const { collapsed } = useSidebarCollapsed()

  const button = (
    <button
      type="button"
      onClick={() => openBugReport()}
      aria-label={t('bugReport.tooltip')}
      data-testid="bug-report-nav-button"
      className={cn(
        'inline-flex size-[32px] shrink-0 items-center justify-center rounded-[10px] text-[#a6a6a6] outline-none transition-colors',
        'hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-white/30 [&_svg]:size-[16px] [&_svg]:shrink-0',
        collapsed && 'mx-auto',
      )}
    >
      <Bug aria-hidden />
    </button>
  )

  if (collapsed) {
    return (
      <RailTooltip label={t('bugReport.tooltip')} hint={SHORTCUT_BUG}>
        {button}
      </RailTooltip>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="top">
        {t('bugReport.tooltip')}
        <span dir="ltr" className="ms-2 opacity-60">
          {SHORTCUT_BUG}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}
