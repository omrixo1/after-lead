import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { homePathForUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import {
  AuthTurnstileField,
  type AuthTurnstileFieldHandle,
} from '@/components/auth/auth-turnstile-field'
import { Button } from '@/components/ui/button'
import { getApiBase } from '@/lib/api-base'
import { acceptTeamInvitation, previewTeamInvitation } from '@/lib/team-api'
import { useI18n } from '@/lib/i18n'

type PreviewStatus = 'pending' | 'expired' | 'used' | 'invalid' | 'loading'

export function AcceptTeamInvitePage() {
  const { t } = useI18n()
  const { login, status: authStatus, user } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = useMemo(() => params.get('token')?.trim() || '', [params])
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [previewStatus, setPreviewStatus] = useState<PreviewStatus>('loading')
  const [inviteEmail, setInviteEmail] = useState<string | null>(null)
  const [tenantName, setTenantName] = useState<string | null>(null)
  const e2eAuth = import.meta.env.VITE_E2E_AUTH === '1'
  const [turnstileToken, setTurnstileToken] = useState<string | null>(
    e2eAuth ? 'e2e-turnstile' : null,
  )
  const turnstileRef = useRef<AuthTurnstileFieldHandle>(null)

  useEffect(() => {
    if (!token) {
      setPreviewStatus('invalid')
      return
    }
    let cancelled = false
    previewTeamInvitation(token)
      .then((res) => {
        if (cancelled) return
        setInviteEmail(res.email)
        setTenantName(res.tenantName)
        setPreviewStatus(res.status)
      })
      .catch(() => {
        if (!cancelled) setPreviewStatus('invalid')
      })
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    if (authStatus === 'authenticated' && user && previewStatus === 'pending') {
      navigate(homePathForUser(user), { replace: true })
    }
  }, [authStatus, user, previewStatus, navigate])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token) {
      setError(t('auth.invite.invalidLink'))
      return
    }
    if (!fullName.trim()) {
      setError(t('auth.error.orgRequired'))
      return
    }
    if (password.length < 8) {
      setError(t('auth.error.passwordTooShort'))
      return
    }
    if (!turnstileToken) {
      setError(t('auth.error.securityCheckFailed'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await acceptTeamInvitation({
        token,
        fullName: fullName.trim(),
        password,
      })
      const signedIn = await login(res.email, password, turnstileToken, true)
      navigate(homePathForUser(signedIn), { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.generic'))
      turnstileRef.current?.reset()
      setTurnstileToken(e2eAuth ? 'e2e-turnstile' : null)
    } finally {
      setBusy(false)
    }
  }

  function continueWithGoogle() {
    // Pending invite is accepted in loginWithGoogle when Google email matches.
    window.location.href = `${getApiBase()}/auth/google?intent=login`
  }

  if (!token || previewStatus === 'invalid' || previewStatus === 'expired' || previewStatus === 'used') {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-xl font-medium">{t('auth.invite.expiredTitle')}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">{t('auth.invite.expiredBody')}</p>
        <p className="text-sm font-medium">{t('auth.invite.requestNewLink')}</p>
        <Link
          to="/login"
          className="inline-flex h-9 items-center justify-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
        >
          {t('auth.signIn')}
        </Link>
      </div>
    )
  }

  if (previewStatus === 'loading') {
    return (
      <div className="flex min-h-svh items-center justify-center p-6" aria-busy="true">
        <p className="text-sm text-muted-foreground">…</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <form onSubmit={onSubmit} className="w-full max-w-md space-y-4 rounded-xl border border-border p-6">
        <div>
          <h1 className="text-xl font-medium">
            {tenantName
              ? t('auth.invite.welcome', { tenant: tenantName })
              : t('team.inviteTab')}
          </h1>
          {inviteEmail ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {t('auth.invite.forEmail', { email: inviteEmail })}
            </p>
          ) : null}
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <label className="block space-y-1 text-sm">
          <span>{t('auth.fullName')}</span>
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            className="h-9 w-full rounded-md border border-border bg-background px-3"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>{t('auth.invite.passwordIfNew')}</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="h-9 w-full rounded-md border border-border bg-background px-3"
            minLength={8}
          />
        </label>
        <AuthTurnstileField
          ref={turnstileRef}
          onTokenChange={(tok) => setTurnstileToken(tok)}
        />
        <Button type="submit" className="w-full" disabled={busy || !turnstileToken}>
          {t('auth.invite.setPassword')}
        </Button>
        <div className="relative py-1 text-center text-xs text-muted-foreground">
          <span>{t('auth.or')}</span>
        </div>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={busy}
          onClick={continueWithGoogle}
        >
          {t('auth.invite.continueGoogle')}
        </Button>
      </form>
    </div>
  )
}
