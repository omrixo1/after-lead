import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Spinner } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { confirmEmailChange } from '@/lib/me-api'

type State = 'loading' | 'success' | 'error'

export function VerifyEmailPage() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const [state, setState] = useState<State>('loading')
  const ran = useRef(false)

  useEffect(() => {
    if (ran.current) return
    ran.current = true
    const tokenValue = params.get('token')
    void (async () => {
      if (!tokenValue) {
        setState('error')
        return
      }
      try {
        await confirmEmailChange(tokenValue)
        setState('success')
      } catch {
        setState('error')
      }
    })()
  }, [params])

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 dark:bg-neutral-950">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h1 className="text-[18px] font-semibold text-neutral-900 dark:text-neutral-50">
          {t('settings.verify.title')}
        </h1>
        <div className="mt-6 flex flex-col items-center gap-3">
          {state === 'loading' ? (
            <>
              <Spinner className="size-8 text-neutral-400" />
              <p className="text-[14px] text-neutral-600 dark:text-neutral-300">{t('settings.verify.loading')}</p>
            </>
          ) : state === 'success' ? (
            <>
              <CheckCircle2 className="size-8 text-emerald-600 dark:text-emerald-400" />
              <p className="text-[14px] text-neutral-700 dark:text-neutral-200">{t('settings.verify.success')}</p>
            </>
          ) : (
            <>
              <XCircle className="size-8 text-red-600 dark:text-red-400" />
              <p className="text-[14px] text-neutral-700 dark:text-neutral-200">{t('settings.verify.error')}</p>
            </>
          )}
        </div>
        <Link
          to="/login"
          className="mt-8 inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:opacity-90"
        >
          {t('settings.verify.back')}
        </Link>
      </div>
    </div>
  )
}
