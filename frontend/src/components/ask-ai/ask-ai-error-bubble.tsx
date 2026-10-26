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
        'rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[12px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100',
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
            className="inline-flex h-7 items-center rounded-md border border-red-300 bg-white px-2.5 text-[11px] font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900"
          >
            {t('assistant.errorRetryAction')}
          </button>
        ) : null}
        {ref ? (
          <span className="text-[10px] text-red-700/70 dark:text-red-200/60">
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
            className="inline-flex h-7 items-center rounded-md border border-red-300 bg-white px-2.5 text-[11px] font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900"
          >
            {t('bugReport.fromError')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
