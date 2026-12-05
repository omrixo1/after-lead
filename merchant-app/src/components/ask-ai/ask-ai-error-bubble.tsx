import { formatRequestRef } from '@/lib/user-error'
import { openBugReportDialog } from '@/lib/bug-report/open'
import { useI18n } from '@/lib/i18n'
import type { AskAiErrorState } from '@/components/ask-ai/ask-ai-session-context'
import { cn } from '@/lib/utils'

export function AskAiErrorBubble({
 error,
 onRetry,
 className,
}: {
 error: AskAiErrorState
 onRetry?: () => void
 className?: string
}) {
 const { t } = useI18n()
 const ref = formatRequestRef(error.requestId)
 const canRetry =
 Boolean(onRetry && error.retryPayload) &&
 error.code !== 'AI_ACCESS_DENIED' &&
 error.code !== 'AI_DISABLED'

 return (
 <div
 className={cn(
 'rounded-lg border border-tone-critical bg-tone-critical px-3 py-2.5 text-body-sm text-tone-critical-fg border-tone-critical bg-tone-critical-fg/40 text-tone-critical',
 className,
 )}
 role="alert"
 >
 <p>{error.message}</p>
 <div className="mt-2 flex flex-wrap items-center gap-2">
 {canRetry ? (
 <button
 type="button"
 onClick={onRetry}
 className="inline-flex h-7 items-center rounded-md border border-tone-critical bg-surface px-2.5 text-body-xs text-tone-critical-fg hover:bg-tone-critical border-tone-critical bg-tone-critical-fg text-tone-critical hover:bg-tone-critical-fg"
 >
 {t('assistant.errorRetryAction')}
 </button>
 ) : null}
 {ref ? (
 <span className="text-body-xs text-tone-critical-fg/70 text-tone-critical/60">
 {t('assistant.errorRef', { id: ref })}
 </span>
 ) : null}
 {error.requestId ? (
 <button
 type="button"
 onClick={() =>
 openBugReportDialog({
 requestId: error.requestId,
 prefillsDescription: error.message,
 })
 }
 className="inline-flex h-7 items-center rounded-md border border-tone-critical bg-surface px-2.5 text-body-xs text-tone-critical-fg hover:bg-tone-critical border-tone-critical bg-tone-critical-fg text-tone-critical hover:bg-tone-critical-fg"
 >
 {t('bugReport.fromError')}
 </button>
 ) : null}
 </div>
 </div>
 )
}
