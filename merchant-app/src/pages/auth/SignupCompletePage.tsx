import { useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'

import { homePathForUser } from '@/auth/access'
import type { AuthUser } from '@/auth/types'
import {
  setStoredAuthUser,
  setStoredRefreshToken,
  setStoredToken,
} from '@/auth/token-storage'
import {
  AuthTurnstileField,
  type AuthTurnstileFieldHandle,
} from '@/components/auth/auth-turnstile-field'
import {
  LoginLegalModal,
  type LoginLegalDoc,
} from '@/components/auth/login-legal-modal'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError, apiFetch } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { renderTemplate } from '@/lib/rich-text'
import { cn } from '@/lib/utils'

type CompleteSignupResponse = {
  access_token: string
  refresh_token: string
  expiresIn: number
  user: AuthUser & { sessionId: string }
}

const authSubmitButtonClass =
  'h-10 w-full gap-2 bg-white text-sm font-semibold text-[#0a0a0a] hover:bg-white/90'

export default function SignupCompletePage() {
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() || ''
  const navigate = useNavigate()
  const turnstileRef = useRef<AuthTurnstileFieldHandle>(null)

  const [tenantName, setTenantName] = useState('')
  const [phone, setPhone] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [turnstileError, setTurnstileError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [legalDoc, setLegalDoc] = useState<LoginLegalDoc | null>(null)

  if (!token) {
    return <Navigate to="/login?error=google_signup_expired" replace />
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setTurnstileError(null)
    if (!acceptedTerms) {
      setError(t('auth.signup.termsRequired'))
      return
    }
    if (!turnstileToken) {
      setTurnstileError(t('auth.signup.securityRequired'))
      return
    }
    setSubmitting(true)
    try {
      const result = await apiFetch<CompleteSignupResponse>('/auth/google/complete-signup', {
        method: 'POST',
        body: JSON.stringify({
          token,
          tenantName: tenantName.trim(),
          phone: phone.trim() || undefined,
          acceptedTerms: true,
          cfTurnstileToken: turnstileToken,
        }),
      })
      setStoredToken(result.access_token, true)
      setStoredRefreshToken(result.refresh_token, true)
      setStoredAuthUser(result.user, true)
      window.location.replace(homePathForUser(result.user))
    } catch (err) {
      turnstileRef.current?.reset()
      setTurnstileToken(null)
      if (err instanceof ApiError) {
        if (err.status === 401) {
          navigate('/login?error=google_signup_expired', { replace: true })
          return
        }
        setError(err.message || t('auth.signup.failed'))
      } else {
        setError(t('auth.signup.failed'))
      }
      setSubmitting(false)
    }
  }

  const canSubmit =
    !submitting &&
    tenantName.trim().length > 0 &&
    acceptedTerms &&
    Boolean(turnstileToken)

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-[#080808] px-4 py-10 text-white">
      <div className="w-full max-w-md">
        <AfterLeadLogo className="h-8 w-auto [&_g]:fill-white" />
        <h1 className="mt-5 text-[1.375rem] font-medium tracking-[-0.02em] text-white/95 sm:text-2xl">
          {t('auth.signup.title')}
        </h1>
        <p className="mt-2 text-sm text-white/55">
          {t('auth.signup.lead')}
        </p>

        <form onSubmit={onSubmit} className="mt-8 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="signup-org" className="text-sm font-medium text-white/80">
              {t('auth.signup.orgLabel')}
            </label>
            <Input
              id="signup-org"
              type="text"
              autoComplete="organization"
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              required
              minLength={1}
              disabled={submitting}
              placeholder={t('auth.signup.orgPlaceholder')}
              className="h-10 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-phone" className="text-sm font-medium text-white/80">
              {t('auth.signup.phone')} <span className="text-white/40">{t('auth.signup.optional')}</span>
            </label>
            <Input
              id="signup-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={submitting}
              placeholder="+216 …"
              className="h-10 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
            />
          </div>

          <label className="flex items-start gap-2 text-sm text-white/65">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 size-4 rounded border-white/15 bg-white/[0.06] accent-white"
            />
            <span>
              {renderTemplate(t('auth.signup.accept'), {
                terms: (
                  <button
                    type="button"
                    className="text-white underline decoration-white/30 underline-offset-2 hover:decoration-white"
                    onClick={() => setLegalDoc('terms')}
                  >
                    {t('auth.legal.termsLink')}
                  </button>
                ),
                privacy: (
                  <button
                    type="button"
                    className="text-white underline decoration-white/30 underline-offset-2 hover:decoration-white"
                    onClick={() => setLegalDoc('privacy')}
                  >
                    {t('auth.legal.privacyLink')}
                  </button>
                ),
              })}
            </span>
          </label>

          {error ? (
            <p
              className="rounded-md border border-red-400/20 bg-red-500/10 px-3 py-2 text-sm text-red-200"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <AuthTurnstileField
            ref={turnstileRef}
            onTokenChange={(t) => {
              setTurnstileToken(t)
              if (t) setTurnstileError(null)
            }}
            error={turnstileError}
          />

          <Button type="submit" className={authSubmitButtonClass} disabled={!canSubmit} loading={submitting}>
            {t('auth.signup.submit')}
          </Button>

          <p className="text-center text-sm text-white/45">
            <Link
              to="/login"
              className={cn('text-white/70 underline-offset-2 hover:text-white hover:underline')}
            >
              {t('auth.backToSignIn')}
            </Link>
          </p>
        </form>
      </div>

      <LoginLegalModal
        doc={legalDoc}
        onOpenChange={(open) => {
          if (!open) setLegalDoc(null)
        }}
      />
    </div>
  )
}
