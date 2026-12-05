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
 <div className="flex min-h-screen items-center justify-center bg-surface-1 px-4">
 <div className="w-full max-w-md rounded-2xl border border-surface-border bg-surface-2 p-8 text-center shadow-card">
 <h1 className="text-heading-lg text-ink text-ink-disabled">
 {t('settings.verify.title')}
 </h1>
 <div className="mt-6 flex flex-col items-center gap-3">
 {state === 'loading' ? (
 <>
 <Spinner className="size-8 text-ink-disabled" />
 <p className="text-body-md text-ink text-ink-disabled">{t('settings.verify.loading')}</p>
 </>
 ) : state === 'success' ? (
 <>
 <CheckCircle2 className="size-8 text-tone-success-fg text-tone-success-fg" />
 <p className="text-body-md text-ink text-ink-disabled">{t('settings.verify.success')}</p>
 </>
 ) : (
 <>
 <XCircle className="size-8 text-tone-critical-fg text-tone-critical-fg" />
 <p className="text-body-md text-ink text-ink-disabled">{t('settings.verify.error')}</p>
 </>
 )}
 </div>
 <Link
 to="/login"
 className="mt-8 inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-body-md text-primary-foreground hover:opacity-90"
 >
 {t('settings.verify.back')}
 </Link>
 </div>
 </div>
 )
}
