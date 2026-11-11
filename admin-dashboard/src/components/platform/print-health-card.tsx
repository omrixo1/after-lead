import { useQuery } from '@tanstack/react-query'
import { SkeletonText } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { apiFetch } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type PrintHealth = {
  ok: boolean
  renderer: 'html' | 'legacy'
  ms: number
  bytes: number
  error: string | null
  pool: {
    browserRunning: boolean
    active: number
    queued: number
    concurrency: number
    timeoutMs: number
    lastFailure: { at: string; reason: string } | null
  }
  checkedAt: string
}

/** Server PDF engine check: renders one small label on load and on demand (no polling). */
export function PrintHealthCard() {
  const { token } = useAuth()
  const { t, locale } = useI18n()
  const q = useQuery({
    queryKey: ['platform', 'health-print', token],
    enabled: Boolean(token),
    queryFn: () => apiFetch<PrintHealth>('/health/print', { token }),
    refetchOnWindowFocus: false,
    retry: false,
  })
  const data = q.data
  const time = (iso: string) => new Date(iso).toLocaleString(locale === 'ar' ? 'ar-TN-u-nu-latn' : locale)

  return (
    <section className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">{t('monitoring.print.title')}</h2>
          <p className="text-[12px] text-neutral-500">{t('monitoring.print.subtitle')}</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!token || q.isFetching}
          onClick={() => void q.refetch()}
        >
          {t('monitoring.print.rerun')}
        </Button>
      </div>
      {q.isPending || (q.isFetching && !data) ? (
        <SkeletonText lines={3} />
      ) : q.isError ? (
        <p className="text-[13px] text-red-600">
          {t('monitoring.print.error', { message: q.error instanceof Error ? q.error.message : '' })}
        </p>
      ) : data ? (
        <div className="space-y-1 text-[13px]">
          <p
            className={cn(
              'font-semibold',
              data.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300',
            )}
          >
            {data.ok
              ? t('monitoring.print.ok', { ms: data.ms, kb: Math.max(1, Math.round(data.bytes / 1024)) })
              : t('monitoring.print.failed', { ms: data.ms, error: data.error ?? '' })}
          </p>
          <p className="text-[12px] text-neutral-500">
            {t('monitoring.print.renderer', {
              renderer: t(data.renderer === 'legacy' ? 'monitoring.print.rendererLegacy' : 'monitoring.print.rendererHtml'),
            })}
            {' · '}
            {t('monitoring.print.pool', {
              state: t(data.pool.browserRunning ? 'monitoring.print.browserUp' : 'monitoring.print.browserDown'),
              active: data.pool.active,
              concurrency: data.pool.concurrency,
              queued: data.pool.queued,
            })}
          </p>
          {data.pool.lastFailure ? (
            <p className="text-[12px] text-amber-700 dark:text-amber-300">
              {t('monitoring.print.lastFailure', {
                at: time(data.pool.lastFailure.at),
                reason: data.pool.lastFailure.reason,
              })}
            </p>
          ) : null}
          <p className="text-[11px] text-neutral-400">{t('monitoring.print.checkedAt', { at: time(data.checkedAt) })}</p>
        </div>
      ) : null}
    </section>
  )
}
