import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { acceptTeamInvitation } from '@/lib/team-api'
import { useI18n } from '@/lib/i18n'
import { renderTemplate } from '@/lib/rich-text'

export function AcceptTeamInvitePage() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = useMemo(() => params.get('token')?.trim() || '', [params])
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ tenantName: string; email: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token) {
      setError(t('auth.invite.invalidLink'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await acceptTeamInvitation({
        token,
        fullName: fullName.trim() || undefined,
        password: password || undefined,
      })
      setDone({ tenantName: res.tenantName, email: res.email })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  if (!token) {
    return (
      <div className="flex min-h-svh items-center justify-center p-6">
        <p className="text-sm text-destructive">{t('auth.invite.missingToken')}</p>
      </div>
    )
  }

  if (done) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-xl font-semibold">{t('auth.invite.welcome', { tenant: done.tenantName })}</h1>
        <p className="text-sm text-muted-foreground">
          {t('auth.invite.accountReady', { email: done.email })}
        </p>
        <Button type="button" onClick={() => navigate('/login', { replace: true })}>
          {t('auth.signIn')}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <form onSubmit={onSubmit} className="w-full max-w-md space-y-4 rounded-xl border border-border p-6">
        <div>
          <h1 className="text-xl font-semibold">{t('team.inviteTab')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('team.inviteLead')}</p>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <label className="block space-y-1 text-sm">
          <span>{t('settings.name')}</span>
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="h-9 w-full rounded-md border border-border bg-background px-3"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>{t('auth.invite.passwordIfNew')}</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-9 w-full rounded-md border border-border bg-background px-3"
            minLength={8}
          />
        </label>
        <Button type="submit" className="w-full" disabled={busy}>
          {t('team.create')}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          {renderTemplate(t('auth.invite.haveAccount'), {
            link: (
              <Link className="underline" to="/login">
                {t('auth.invite.signInLink')}
              </Link>
            ),
          })}
        </p>
      </form>
    </div>
  )
}
