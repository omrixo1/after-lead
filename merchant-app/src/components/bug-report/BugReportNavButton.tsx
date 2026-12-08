import { Bug } from 'lucide-react'

import { useBugReport } from '@/components/bug-report/bug-report-context'
import { SIDEBAR_ACCOUNT_CHROME } from '@/components/layout/account-switcher'
import { useSidebarCollapsed } from '@/components/layout/shell-frame'
import { RailTooltip } from '@/components/layout/sidebar-rail'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { SHORTCUT_BUG } from '@/lib/keyboard-shortcuts'
import { cn } from '@/lib/utils'

/**
 * Sidebar bug icon: same 36px chrome as the account trigger (stacked under the
 * store mark when the sidebar is collapsed). Opens the bug dialog (⌘⇧B).
 */
export function BugReportNavButton() {
  const { t } = useI18n()
  const { openBugReport } = useBugReport()
  const { collapsed } = useSidebarCollapsed()

  const button = (
    <button
      type="button"
      onClick={() => openBugReport()}
      aria-label={`${t('bugReport.tooltip')} ${SHORTCUT_BUG}`}
      data-testid="bug-report-nav-button"
      className={cn(
        'inline-flex size-[36px] shrink-0 items-center justify-center rounded-[12px] text-[#a6a6a6] outline-none',
        SIDEBAR_ACCOUNT_CHROME,
        'hover:text-white [&_svg]:size-[16px] [&_svg]:shrink-0',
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
