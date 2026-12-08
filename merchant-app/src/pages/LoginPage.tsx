import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { homePathForUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { TURNSTILE_FAILURE_MARKERS, TURNSTILE_UNAVAILABLE_MARKER } from '@/auth/auth-api-contract'
import { TotpRequiredError } from '@/auth/totp-error'
import {
  AuthTurnstileField,
  type AuthTurnstileFieldHandle,
} from '@/components/auth/auth-turnstile-field'
import { LoginLegalModal, type LoginLegalDoc } from '@/components/auth/login-legal-modal'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { ApiError } from '@/lib/api'
import { getApiBase } from '@/lib/api-base'
import { apiMessageText, type ApiMessageSource } from '@/lib/api-text'
import { googleLoginErrorView } from '@/lib/google-login-errors'
import { getAppLocale, useI18n, type MessageKey } from '@/lib/i18n'
import { renderTemplate } from '@/lib/rich-text'
import { Button, IconButton } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type Screen = 'login' | 'register'

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

function isTurnstileFailure(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false
  const msg = err.message.toLowerCase()
  return TURNSTILE_FAILURE_MARKERS.some((marker) => msg.includes(marker))
}

function isTurnstileUnavailable(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false
  return (
    err.status === 503 ||
    err.message.includes(TURNSTILE_UNAVAILABLE_MARKER)
  )
}

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string

function authSubmitError(err: unknown, fallback: string, t: TFn): {
  turnstileError: string | null
  error: string | null
} {
  if (isTurnstileUnavailable(err)) {
    return {
      turnstileError: t('auth.error.verificationUnavailable'),
      error: null,
    }
  }
  if (isTurnstileFailure(err)) {
    return {
      turnstileError: t('auth.error.securityCheckFailed'),
      error: null,
    }
  }
  return {
    turnstileError: null,
    error:
      err instanceof ApiError
        ? apiMessageText(err.body as ApiMessageSource | null, getAppLocale(), t, err.message)
        : fallback,
  }
}

function GoogleIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06L5.84 9.9C6.71 7.31 9.14 5.38 12 5.38z"
      />
    </svg>
  )
}

const pageBg =
  'radial-gradient(ellipse 70% 55% at 50% 42%, #1f1612 0%, #120e0c 48%, #0a0a0a 78%, #000000 100%)'

const fieldLabelClass = 'text-label tracking-[-0.01em] text-[#404040]'
/** Carte auth = îlot clair : neutraliser les variants `dark:` de Input (sinon champs noirs). */
const fieldInputClass = cn(
  'h-12 rounded-2xl border-[#e2e2e2] bg-[#fafafa] text-heading-lg text-[#1a1a1a] placeholder:text-[#a3a3a3] shadow-none',
  'transition-[border-color,background-color,box-shadow] duration-200',
  'hover:border-[#d0d0d0] hover:bg-white',
  'focus-visible:border-[var(--brand-orange)] focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[color-mix(in_srgb,var(--brand-orange)_18%,transparent)]',
  'dark:border-[#e2e2e2] dark:bg-[#fafafa] dark:text-[#1a1a1a] dark:placeholder:text-[#a3a3a3]',
  'dark:hover:border-[#d0d0d0] dark:hover:bg-white',
  'dark:focus-visible:border-[var(--brand-orange)] dark:focus-visible:bg-white dark:focus-visible:ring-[color-mix(in_srgb,var(--brand-orange)_18%,transparent)]',
)

const authSubmitButtonClass = cn(
  'group relative h-12 w-full overflow-hidden rounded-2xl border border-transparent',
  'bg-[#141414] text-body-md tracking-[-0.01em] text-white',
  'shadow-[0_1px_0_rgba(255,255,255,0.08)_inset,0_8px_24px_rgba(0,0,0,0.22)]',
  'transition-[background-color,transform,box-shadow] duration-200',
  'hover:bg-[#222] hover:text-white hover:shadow-[0_1px_0_rgba(255,255,255,0.1)_inset,0_12px_28px_rgba(0,0,0,0.28)]',
  'active:scale-[0.985]',
  'focus-visible:ring-4 focus-visible:ring-[color-mix(in_srgb,var(--brand-orange)_28%,transparent)]',
  'disabled:opacity-45 disabled:shadow-none',
  // Bouton CTA volontairement sombre même sous html.dark
  'dark:bg-[#141414] dark:text-white dark:hover:bg-[#222] dark:hover:text-white',
)

const authOutlineButtonClass = cn(
  'h-12 w-full gap-3 rounded-2xl border-[#e2e2e2] bg-white text-body-md tracking-[-0.01em] text-[#1a1a1a]',
  'hover:bg-[#fafafa] hover:text-[#1a1a1a]',
  'dark:border-[#e2e2e2] dark:bg-white dark:text-[#1a1a1a] dark:hover:bg-[#fafafa] dark:hover:text-[#1a1a1a]',
)

function SocialAuthButtons({ intent }: { intent: 'login' | 'signup' }) {
  const { t } = useI18n()
  function handleGoogle() {
    window.location.href = `${getApiBase()}/auth/google?intent=${intent}`
  }

  return (
    <div className="space-y-4">
      <Button
        type="button"
        variant="outline"
        onClick={handleGoogle}
        className={authOutlineButtonClass}
      >
        <GoogleIcon />
        {t(intent === 'signup' ? 'auth.google.signUp' : 'auth.google.signIn')}
      </Button>
      <div className="flex items-center gap-3 text-button tracking-[0.04em] text-[#a3a3a3]">
        <div className="h-px flex-1 bg-[#ebebeb]" />
        <span>{t('auth.or')}</span>
        <div className="h-px flex-1 bg-[#ebebeb]" />
      </div>
    </div>
  )
}

function AuthCard({ children }: { children: React.ReactNode }) {
  // Animation d’entrée une seule fois : si les classes restent, un re-render
  // (ex. toggle œil) peut relancer zoom/fade et donner l’impression de lag.
  const [entranceDone, setEntranceDone] = useState(false)
  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      setEntranceDone(true)
      return
    }
    const t = window.setTimeout(() => setEntranceDone(true), 560)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <div
      className={cn(
        'relative w-full max-w-[420px] overflow-hidden rounded-[28px] border border-white/70 bg-white/95 p-7 sm:p-8',
        // blur permanent = peints coûteux à chaque update enfant ; léger blur suffit
        'backdrop-blur-sm',
        'shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_24px_64px_-16px_rgba(0,0,0,0.55),0_8px_24px_rgba(252,90,49,0.08)]',
        !entranceDone &&
          'motion-reduce:animate-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-[0.985] motion-safe:slide-in-from-bottom-3 motion-safe:duration-550 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]',
      )}
    >
      <div
        aria-hidden
        className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[color-mix(in_srgb,var(--brand-orange)_55%,transparent)] to-transparent"
      />
      {children}
    </div>
  )
}

type AuthPasswordFieldProps = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  placeholder: string
  disabled?: boolean
  invalid?: boolean
  /** Visibilité partagée (inscription : mot de passe + confirmation). */
  revealed?: boolean
  onRevealedChange?: (revealed: boolean) => void
}

/** État « afficher » local → le toggle œil ne re-rend pas Turnstile / toute la carte. */
function AuthPasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  disabled,
  invalid,
  revealed: revealedProp,
  onRevealedChange,
}: AuthPasswordFieldProps) {
  const { t } = useI18n()
  const [revealedLocal, setRevealedLocal] = useState(false)
  const revealed = revealedProp ?? revealedLocal
  const setRevealed = onRevealedChange ?? setRevealedLocal

  return (
    <div className="space-y-2">
      <label htmlFor={id} className={fieldLabelClass}>
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={revealed ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          minLength={8}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={invalid}
          className={cn(fieldInputClass, 'pr-11')}
        />
        <IconButton
          type="button"
          icon={
            revealed ? (
              <EyeOff className="size-4" aria-hidden />
            ) : (
              <Eye className="size-4" aria-hidden />
            )
          }
          label={t(revealed ? 'auth.password.hide' : 'auth.password.show')}
          variant="ghost"
          size="icon"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-xl text-[#8a8a8a] hover:bg-neutral-100 hover:text-[#303030]"
          onClick={() => setRevealed(!revealed)}
          aria-pressed={revealed}
          disabled={disabled}
        />
      </div>
    </div>
  )
}

function RegisterPasswordFields({
  password,
  passwordConfirm,
  onPasswordChange,
  onPasswordConfirmChange,
  disabled,
  invalid,
}: {
  password: string
  passwordConfirm: string
  onPasswordChange: (value: string) => void
  onPasswordConfirmChange: (value: string) => void
  disabled?: boolean
  invalid?: boolean
}) {
  const { t } = useI18n()
  const [revealed, setRevealed] = useState(false)

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <AuthPasswordField
        id="reg-password"
        label={t('auth.password')}
        autoComplete="new-password"
        value={password}
        onChange={onPasswordChange}
        disabled={disabled}
        placeholder={t('auth.password')}
        invalid={invalid}
        revealed={revealed}
        onRevealedChange={setRevealed}
      />
      <div className="space-y-2">
        <label htmlFor="reg-password2" className={fieldLabelClass}>
          {t('auth.passwordConfirm')}
        </label>
        <Input
          id="reg-password2"
          type={revealed ? 'text' : 'password'}
          autoComplete="new-password"
          value={passwordConfirm}
          onChange={(e) => onPasswordConfirmChange(e.target.value)}
          required
          minLength={8}
          disabled={disabled}
          placeholder={t('auth.passwordConfirm')}
          aria-invalid={invalid}
          className={fieldInputClass}
        />
      </div>
    </div>
  )
}

export function LoginPage() {
  const { login, loginTotp, register, status, user } = useAuth()
  const { t } = useI18n()
  const [totpChallenge, setTotpChallenge] = useState<string | null>(null)
  const [totpCode, setTotpCode] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const fromState = (location.state as { from?: { pathname: string } } | null)?.from?.pathname
  const returnTo = searchParams.get('returnTo')
  const from =
    returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')
      ? returnTo
      : fromState

  const [screen, setScreen] = useState<Screen>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [tenantName, setTenantName] = useState('')
  const [fullName, setFullName] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const e2eAuth = import.meta.env.VITE_E2E_AUTH === '1'
  const [turnstileToken, setTurnstileToken] = useState<string | null>(e2eAuth ? 'e2e-turnstile' : null)
  const [turnstileError, setTurnstileError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [legalDoc, setLegalDoc] = useState<LoginLegalDoc | null>(null)
  const turnstileRef = useRef<AuthTurnstileFieldHandle>(null)

  // La carte login est un îlot clair sur fond sombre custom. Si html.dark est actif
  // (thème app), les variants dark: de Input/Button noircissent champs et Google.
  useLayoutEffect(() => {
    const root = document.documentElement
    const wasDark = root.classList.contains('dark')
    const prevScheme = root.style.colorScheme
    root.classList.remove('dark')
    root.style.colorScheme = 'light'
    return () => {
      if (wasDark) root.classList.add('dark')
      root.style.colorScheme = prevScheme
    }
  }, [])

  function resetTurnstile() {
    setTurnstileToken(null)
    turnstileRef.current?.reset()
  }

  function switchScreen(next: Screen) {
    setScreen(next)
    setError(null)
    setTurnstileError(null)
    resetTurnstile()
  }

  if (status === 'loading') {
    return (
      <div
        className="flex min-h-svh items-center justify-center px-6"
        style={{ background: pageBg }}
        aria-busy="true"
      >
        <div className="w-full max-w-[420px] rounded-3xl bg-white p-8 shadow-xl">
          <Skeleton className="h-7 w-28 bg-neutral-200" />
          <Skeleton className="mt-2 h-4 w-40 bg-neutral-100" />
          <div className="mt-8 space-y-4">
            <Skeleton className="h-11 w-full rounded-xl bg-neutral-100" />
            <Skeleton className="h-11 w-full rounded-xl bg-neutral-100" />
            <Skeleton className="h-11 w-full rounded-xl bg-[var(--brand-orange)]/35" />
          </div>
        </div>
      </div>
    )
  }

  if (status === 'authenticated') {
    return <Navigate to={from && from !== '/login' ? from : homePathForUser(user)} replace />
  }

  async function onLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setTurnstileError(null)
    if (!turnstileToken) {
      setTurnstileError(t('auth.error.securityCheckFailed'))
      return
    }
    setSubmitting(true)
    try {
      const signedIn = await login(email.trim(), password, turnstileToken, rememberMe)
      navigate(from && from !== '/login' ? from : homePathForUser(signedIn), { replace: true })
    } catch (err) {
      if (err instanceof TotpRequiredError) {
        setTotpChallenge(err.challengeToken)
        setError(null)
        return
      }
      const feedback = authSubmitError(err, t('auth.error.loginFailed'), t)
      setTurnstileError(feedback.turnstileError)
      setError(feedback.error)
    } finally {
      setSubmitting(false)
      resetTurnstile()
    }
  }

  async function onTotpSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!totpChallenge) return
    setError(null)
    setSubmitting(true)
    try {
      const signedIn = await loginTotp(totpChallenge, totpCode.trim(), rememberMe)
      navigate(from && from !== '/login' ? from : homePathForUser(signedIn), { replace: true })
    } catch {
      setError(t('auth.totp.invalid'))
    } finally {
      setSubmitting(false)
    }
  }

  async function onRegister(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setTurnstileError(null)

    const org = tenantName.trim()
    if (!org) {
      setError(t('auth.error.orgRequired'))
      return
    }
    if (password !== passwordConfirm) {
      setError(t('auth.error.passwordMismatch'))
      return
    }
    if (password.length < 8) {
      setError(t('auth.error.passwordTooShort'))
      return
    }
    if (!turnstileToken) {
      setTurnstileError(t('auth.error.securityCheckFailed'))
      return
    }

    setSubmitting(true)
    try {
      const signedIn = await register(
        {
          email: email.trim(),
          password,
          tenantName: org,
          ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
        },
        turnstileToken,
        rememberMe,
      )
      navigate(from && from !== '/login' ? from : homePathForUser(signedIn), { replace: true })
    } catch (err) {
      const feedback = authSubmitError(err, t('auth.error.registerFailed'), t)
      setTurnstileError(feedback.turnstileError)
      setError(feedback.error)
    } finally {
      setSubmitting(false)
      resetTurnstile()
    }
  }

  const canSubmit =
    Boolean(turnstileToken && (TURNSTILE_SITE_KEY || e2eAuth)) && !submitting
  const isLogin = screen === 'login'

  const switchLinkClass = cn(
    'rounded-sm font-medium text-[#1a1a1a] underline decoration-[#d4d4d4] decoration-2 underline-offset-[5px]',
    'outline-none transition-[color,text-decoration-color] duration-200',
    'hover:decoration-[var(--brand-orange)]',
    'focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand-orange)_28%,transparent)]',
  )

  const legalLinkClass = cn(
    'font-medium text-white/75 underline decoration-white/45 decoration-2 underline-offset-[4px]',
    'outline-none transition-[color,text-decoration-color] duration-200',
    'hover:text-white hover:decoration-white/80',
    'focus-visible:ring-2 focus-visible:ring-white/25',
  )

  const googleErrCode = searchParams.get('error')
  const googleErr = googleLoginErrorView(googleErrCode)
  const googleErrMessage = googleErr ? t(googleErr.messageKey) : ''

  return (
    <div className="relative flex min-h-svh flex-col text-[#1a1a1a]" style={{ background: pageBg }}>
      <header className="absolute inset-x-0 top-0 z-10 flex items-center px-10 py-10">
        <AfterLeadLogo onDark className="block h-[22px] w-auto max-w-[132px] shrink-0" />
      </header>

      <main className="relative flex flex-1 items-center justify-center px-4 py-24 sm:px-6">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--brand-orange)_22%,transparent)_0%,transparent_68%)] blur-2xl"
        />

        <AuthCard>
          <header className="mb-7">
            <h1 className="text-display-md leading-[1.15] tracking-[-0.035em] text-[#111]">
              {t(totpChallenge ? 'auth.totp.title' : isLogin ? 'auth.login.title' : 'auth.register.title')}
            </h1>
            <p className="mt-2 text-page-title text-[#6b6b6b]">
              {t(totpChallenge ? 'auth.totp.subtitle' : isLogin ? 'auth.login.subtitle' : 'auth.register.subtitle')}
            </p>
          </header>

          {googleErr ? (
            <div
              className={cn(
                'mb-4 space-y-2 rounded-2xl border px-3.5 py-2.5 text-body-md',
                googleErrCode === 'google_cancelled'
                  ? 'border-[#ebebeb] bg-[#fafafa] text-[#6b6b6b]'
                  : 'border-red-200/80 bg-red-50 text-red-700',
              )}
              role={googleErrCode === 'google_cancelled' ? 'status' : 'alert'}
            >
              <p>
                {googleErr.href && googleErr.hrefLabel
                  ? googleErrMessage
                      .split(googleErr.hrefLabel)
                      .flatMap((part, i, arr) =>
                        i < arr.length - 1
                          ? [
                              part,
                              <a
                                key={googleErr.href}
                                href={googleErr.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium underline underline-offset-2"
                              >
                                {googleErr.hrefLabel}
                              </a>,
                            ]
                          : [part],
                      )
                  : googleErrMessage}
              </p>
              {googleErr.showSignupCta ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-full gap-2 rounded-xl border-[#e2e2e2] text-body-md"
                  onClick={() => {
                    window.location.href = `${getApiBase()}/auth/google?intent=signup`
                  }}
                >
                  <GoogleIcon />
                  {t('auth.google.createAccount')}
                </Button>
              ) : null}
            </div>
          ) : null}

          {totpChallenge ? (
            <form onSubmit={onTotpSubmit} className="space-y-[18px]">
              <div className="space-y-2">
                <label htmlFor="login-totp" className={fieldLabelClass}>
                  {t('auth.totp.codeLabel')}
                </label>
                <Input
                  id="login-totp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  required
                  disabled={submitting}
                  placeholder={t('auth.totp.codePlaceholder')}
                  className={fieldInputClass}
                />
                <p className="text-details text-[#6b6b6b]">
                  {t('auth.totp.hint')}
                </p>
              </div>
              {error ? (
                <p
                  className="rounded-2xl border border-red-200/80 bg-red-50 px-3.5 py-2.5 text-body-md text-red-700"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}
              <Button
                type="submit"
                className={authSubmitButtonClass}
                disabled={submitting || !totpCode.trim()}
              >
                {t(submitting ? 'auth.totp.verifying' : 'auth.totp.submit')}
              </Button>
              <button
                type="button"
                className="w-full text-center text-button text-[#6b6b6b] hover:text-[#1a1a1a]"
                onClick={() => {
                  setTotpChallenge(null)
                  setTotpCode('')
                  setError(null)
                }}
              >
                {t('auth.backToSignIn')}
              </button>
            </form>
          ) : isLogin ? (
            <form onSubmit={onLogin} className="space-y-[18px]">
              <SocialAuthButtons intent="login" />

              <div className="space-y-2">
                <label htmlFor="login-email" className={fieldLabelClass}>
                  {t('auth.identifier')}
                </label>
                <Input
                  id="login-email"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={submitting}
                  placeholder={t('auth.identifier')}
                  aria-invalid={!!error}
                  className={fieldInputClass}
                />
              </div>

              <AuthPasswordField
                id="login-password"
                label={t('auth.password')}
                autoComplete="current-password"
                value={password}
                onChange={setPassword}
                disabled={submitting}
                placeholder={t('auth.password')}
                invalid={!!error}
              />

              <div className="flex items-center justify-between gap-3 pt-0.5">
                <div className="flex items-center gap-2.5">
                  <input
                    id="login-remember"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={submitting}
                    className="size-4 rounded-[5px] border-[#d4d4d4] accent-[var(--brand-orange)]"
                  />
                  <label htmlFor="login-remember" className="cursor-pointer text-label text-[#6b6b6b]">
                    {t('auth.rememberMe')}
                  </label>
                </div>
                <a
                  href="mailto:contact@afterlead.io?subject=After%20Lead%20-%20Password%20reset"
                  className="shrink-0 text-body-md text-[#6b6b6b] underline decoration-[#d4d4d4] underline-offset-[4px] hover:text-[#1a1a1a] hover:decoration-[#1a1a1a]"
                >
                  {t('auth.forgotPassword')}
                </a>
              </div>

              {error ? (
                <p
                  className="rounded-2xl border border-red-200/80 bg-red-50 px-3.5 py-2.5 text-body-md text-red-700"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}

              <AuthTurnstileField
                ref={turnstileRef}
                onTokenChange={(token) => {
                  setTurnstileToken(token)
                  if (token) setTurnstileError(null)
                }}
                error={turnstileError}
              />

              <Button type="submit" className={authSubmitButtonClass} disabled={!canSubmit} loading={submitting}>
                {t('auth.continueEmail')}
              </Button>

              <p className="text-center text-button text-[#6b6b6b]">
                {t('auth.noAccount')}{' '}
                <button type="button" className={switchLinkClass} onClick={() => switchScreen('register')}>
                  {t('auth.signUp')}
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={onRegister} className="space-y-[14px]">
              <SocialAuthButtons intent="signup" />

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="reg-org" className={fieldLabelClass}>
                    {t('auth.organization')}
                  </label>
                  <Input
                    id="reg-org"
                    type="text"
                    autoComplete="organization"
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    required
                    minLength={1}
                    disabled={submitting}
                    placeholder={t('auth.organization')}
                    aria-invalid={!!error}
                    className={fieldInputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="reg-name" className={fieldLabelClass}>
                    {t('auth.fullName')}
                  </label>
                  <Input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    disabled={submitting}
                    placeholder={t('auth.fullName')}
                    className={fieldInputClass}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="reg-email" className={fieldLabelClass}>
                  {t('auth.email')}
                </label>
                <Input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={submitting}
                  placeholder={t('auth.email')}
                  aria-invalid={!!error}
                  className={fieldInputClass}
                />
              </div>

              <RegisterPasswordFields
                password={password}
                passwordConfirm={passwordConfirm}
                onPasswordChange={setPassword}
                onPasswordConfirmChange={setPasswordConfirm}
                disabled={submitting}
                invalid={!!error}
              />

              <div className="flex items-center gap-2.5 pt-0.5">
                <input
                  id="reg-remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  disabled={submitting}
                  className="size-4 rounded-[5px] border-[#d4d4d4] accent-[var(--brand-orange)]"
                />
                <label htmlFor="reg-remember" className="cursor-pointer text-label text-[#6b6b6b]">
                  {t('auth.rememberDevice')}
                </label>
              </div>

              {error ? (
                <p
                  className="rounded-2xl border border-red-200/80 bg-red-50 px-3.5 py-2.5 text-body-md text-red-700"
                  role="alert"
                >
                  {error}
                </p>
              ) : null}

              <AuthTurnstileField
                ref={turnstileRef}
                onTokenChange={(token) => {
                  setTurnstileToken(token)
                  if (token) setTurnstileError(null)
                }}
                error={turnstileError}
              />

              <Button type="submit" className={authSubmitButtonClass} disabled={!canSubmit} loading={submitting}>
                {t('auth.createAccount')}
              </Button>

              <p className="text-center text-button text-[#6b6b6b]">
                {t('auth.haveAccount')}{' '}
                <button type="button" className={switchLinkClass} onClick={() => switchScreen('login')}>
                  {t('auth.signIn')}
                </button>
              </p>
            </form>
          )}

        </AuthCard>
      </main>

      <footer className="relative z-10 px-6 pb-8 pt-2 text-center text-body-xs text-white/45">
        {renderTemplate(t('auth.legal.agree'), {
          terms: (
            <button type="button" className={legalLinkClass} onClick={() => setLegalDoc('terms')}>
              {t('auth.legal.termsLink')}
            </button>
          ),
          privacy: (
            <button type="button" className={legalLinkClass} onClick={() => setLegalDoc('privacy')}>
              {t('auth.legal.privacyLink')}
            </button>
          ),
        })}
      </footer>

      <LoginLegalModal
        doc={legalDoc}
        onOpenChange={(open) => {
          if (!open) setLegalDoc(null)
        }}
      />
    </div>
  )
}
