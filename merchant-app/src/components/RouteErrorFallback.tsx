import { isRouteErrorResponse, useRouteError } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { openBugReportDialog } from '@/lib/bug-report/open'
import { clearChunkReloadFlag } from '@/lib/lazy-with-retry'
import { useI18n, type MessageKey } from '@/lib/i18n'

function errorMessage(error: unknown, t: (key: MessageKey, vars?: Record<string, string | number>) => string): string {
  if (isRouteErrorResponse(error)) {
    return error.statusText || t('errors.status', { status: error.status })
  }
  if (error instanceof Error) return error.message
  return String(error)
}

export function RouteErrorFallback() {
  const { t } = useI18n()
  const error = useRouteError()
  const message = errorMessage(error, t)
  const isChunkLoad = /Unexpected end of script|dynamically imported|module script failed/i.test(
    message,
  )

  return (
    <div className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
        {t(isChunkLoad ? 'errors.appUpdate' : 'errors.unexpected')}
      </h1>
      <p className="text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
        {isChunkLoad ? t('errors.chunkLoad') : message}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          onClick={() => {
            clearChunkReloadFlag()
            window.location.reload()
          }}
        >
          {t('errors.reload')}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            clearChunkReloadFlag()
            window.location.href = '/dashboard'
          }}
        >
          {t('errors.backToDashboard')}
        </Button>
        {!isChunkLoad ? (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              openBugReportDialog({
                prefillsDescription: t('errors.pageErrorPrefill', { message: message.slice(0, 400) }),
              })
            }
          >
            {t('bugReport.fromError')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
