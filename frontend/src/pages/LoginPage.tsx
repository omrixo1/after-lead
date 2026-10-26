import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { homePathForUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { TotpRequiredError } from '@/auth/totp-error'
import {
  AuthTurnstileField,
  type AuthTurnstileFieldHandle,
} from '@/components/auth/auth-turnstile-field'
import {
  LoginLegalModal,
  loginLegalDocLabel,
  type LoginLegalDoc,
} from '@/components/auth/login-legal-modal'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { ApiError } from '@/lib/api'
import { getApiBase } from '@/lib/api-base'
import { googleLoginErrorView } from '@/lib/google-login-errors'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type Screen = 'login' | 'register'

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

function isTurnstileFailure(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false
  const msg = err.message.toLowerCase()
  return msg.includes('vérification bot') || msg.includes('vérification de sécurité')
}

function isTurnstileUnavailable(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false
  return (
    err.status === 503 ||
    err.message.includes('Service de vérification indisponible')
  )
}

function authSubmitError(err: unknown, fallback: string): {
  turnstileError: string | null
  error: string | null
} {
  if (isTurnstileUnavailable(err)) {
    return {
      turnstileError: 'Service de vérification indisponible. Réessayez dans un instant.',
      error: null,
    }
  }
  if (isTurnstileFailure(err)) {
    return {
      turnstileError: 'Vérification de sécurité échouée. Veuillez réessayer.',
      error: null,
    }
  }
  return {
    turnstileError: null,
    error: err instanceof ApiError ? err.message : fallback,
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

function SocialAuthButtons({ action }: { action: 'Sign in' | 'Sign up' }) {
  function handleGoogle() {
    const intent = action === 'Sign up' ? 'signup' : 'login'
    window.location.href = `${getApiBase()}/auth/google?intent=${intent}`
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        onClick={handleGoogle}
        className="h-10 w-full gap-3 border-white/15 bg-white/[0.04] text-sm font-medium text-white hover:bg-white/[0.08] hover:text-white"
      >
        <GoogleIcon />
        {action} with Google
      </Button>
      <div className="flex items-center gap-4 text-sm font-medium text-white/45">
        <div className="h-px flex-1 bg-white/10" />
        <span>OR</span>
        <div className="h-px flex-1 bg-white/10" />
      </div>
    </div>
  )
}

export function LoginPage() {
  const { login, loginTotp, register, status, user } = useAuth()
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
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [turnstileError, setTurnstileError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [legalDoc, setLegalDoc] = useState<LoginLegalDoc | null>(null)
  const turnstileRef = useRef<AuthTurnstileFieldHandle>(null)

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
      <div className="flex min-h-svh items-center bg-[#080808] px-6 lg:pl-24">
        <div className="w-full max-w-[420px]" aria-busy="true">
          <Skeleton className="h-8 w-36 bg-white/15" />
          <Skeleton className="mt-5 h-7 w-28 bg-white/10" />
          <div className="mt-8 space-y-4">
            <Skeleton className="h-11 w-full rounded-lg bg-white/10" />
            <div className="space-y-2">
              <Skeleton className="h-3 w-12 bg-white/10" />
              <Skeleton className="h-11 w-full rounded-lg bg-white/10" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-16 bg-white/10" />
              <Skeleton className="h-11 w-full rounded-lg bg-white/10" />
            </div>
            <Skeleton className="h-11 w-full rounded-lg bg-[var(--brand-orange)]/40" />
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
      setTurnstileError('Vérification de sécurité échouée. Veuillez réessayer.')
      return
    }
    setSubmitting(true)
    try {
      const signedIn = await login(email.trim(), password, turnstileToken, rememberMe)
      navigate(from && from !== '/login' ? from : homePathForUser(signedIn), { replace: true })
    } catch (err) {
      if (err instanceof TotpRequiredError) {
        // Seconde étape : code TOTP ou code de secours.
        setTotpChallenge(err.challengeToken)
        setError(null)
        return
      }
      const feedback = authSubmitError(err, 'Connexion impossible. Réessayez.')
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
      setError('Code invalide ou expiré. Réessayez.')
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
      setError('Indiquez le nom de votre organisation.')
      return
    }
    if (password !== passwordConfirm) {
      setError('Les mots de passe ne correspondent pas.')
      return
    }
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.')
      return
    }
    if (!turnstileToken) {
      setTurnstileError('Vérification de sécurité échouée. Veuillez réessayer.')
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
      const feedback = authSubmitError(err, 'Création du compte impossible. Réessayez.')
      setTurnstileError(feedback.turnstileError)
      setError(feedback.error)
    } finally {
      setSubmitting(false)
      resetTurnstile()
    }
  }

  const canSubmit = Boolean(turnstileToken && TURNSTILE_SITE_KEY) && !submitting

  const isLogin = screen === 'login'

  const authSwitchLinkClass = cn(
    'rounded-sm font-medium text-white/90 underline decoration-white/25 decoration-2 underline-offset-[5px]',
    'outline-none transition-[color,text-decoration-color,text-underline-offset,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
    'hover:text-white hover:decoration-white/55 hover:underline-offset-[7px]',
    'active:opacity-90 active:scale-[0.99]',
    'focus-visible:text-white focus-visible:decoration-white/70 focus-visible:ring-2 focus-visible:ring-white/25 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808]',
  )

  const legalLinkClass = cn(
    'font-medium text-white/75 underline decoration-white/45 decoration-2 underline-offset-[4px]',
    'outline-none transition-[color,text-decoration-color,text-underline-offset] duration-200',
    'hover:text-white hover:decoration-white/80 hover:underline-offset-[6px]',
    'focus-visible:text-white focus-visible:decoration-white/80 focus-visible:ring-2 focus-visible:ring-white/25 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808]',
  )

  const authSubmitButtonClass = cn(
    'h-11 w-full border border-transparent bg-[var(--brand-orange)] text-white transition-colors duration-200',
    'hover:border-[var(--brand-orange-light)] hover:bg-[var(--brand-orange-light)] hover:text-white hover:[&_svg]:text-white',
    'focus-visible:ring-[var(--brand-orange)]/40',
  )

  return (
    <div className="min-h-svh bg-[#080808] text-white lg:h-svh lg:overflow-hidden">
      <div className="grid min-h-svh items-center gap-10 px-6 py-8 lg:h-svh lg:min-h-0 lg:grid-cols-[0.82fr_1.18fr] lg:items-stretch lg:pl-24 lg:pr-8">
        <main className="mx-auto flex w-full max-w-[420px] flex-col justify-center lg:self-center">
          <div
            key={screen}
            className={cn(
              'origin-top -mt-5 will-change-transform',
              'motion-reduce:animate-none motion-reduce:opacity-100',
              'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-[0.988] motion-safe:slide-in-from-bottom-2',
              'motion-safe:duration-[560ms] motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]',
            )}
          >
            <header className="mb-8">
              <AfterLeadLogo className="h-8 w-auto [&_g]:fill-white" />
              <h1 className="mt-5 text-[1.375rem] font-medium leading-tight tracking-[-0.02em] text-white/95 sm:text-2xl">
                {isLogin ? 'Sign in' : 'Create an account'}
              </h1>
            </header>

            {(() => {
              const errCode = searchParams.get('error')
              const googleErr = googleLoginErrorView(errCode)
              if (!googleErr) return null
              const soft = errCode === 'google_cancelled'
              return (
                <div
                  className={cn(
                    'mb-4 space-y-2 text-center text-sm',
                    soft ? 'text-muted-foreground' : 'text-red-400',
                  )}
                  role={soft ? 'status' : 'alert'}
                >
                  <p>
                    {googleErr.href && googleErr.hrefLabel
                      ? googleErr.message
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
                                    className="font-medium underline underline-offset-2 hover:text-red-300"
                                  >
                                    {googleErr.hrefLabel}
                                  </a>,
                                ]
                              : [part],
                          )
                      : googleErr.message}
                  </p>
                  {googleErr.showSignupCta ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9 border-white/15 bg-white/[0.04] text-sm font-medium text-white hover:bg-white/[0.08] hover:text-white"
                      onClick={() => {
                        window.location.href = `${getApiBase()}/auth/google?intent=signup`
                      }}
                    >
                      <GoogleIcon />
                      Créer un compte avec Google
                    </Button>
                  ) : null}
                </div>
              )
            })()}

            {totpChallenge ? (
              <form onSubmit={onTotpSubmit} className="mt-0 space-y-4">
                <div className="space-y-2">
                  <label htmlFor="login-totp" className="text-sm font-medium text-white/80">
                    Code de double authentification
                  </label>
                  <Input
                    id="login-totp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    required
                    disabled={submitting}
                    placeholder="123456 ou code de secours"
                    className="h-11 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
                  />
                  <p className="text-sm text-white/50">
                    Ouvrez votre application d’authentification, ou utilisez un code de secours.
                  </p>
                </div>
                {error ? (
                  <p className="rounded-md border border-red-400/20 bg-red-500/10 px-3 py-2 text-sm text-red-200" role="alert">
                    {error}
                  </p>
                ) : null}
                <Button type="submit" className={authSubmitButtonClass} disabled={submitting || !totpCode.trim()}>
                  {submitting ? 'Vérification…' : 'Vérifier et se connecter'}
                </Button>
                <button
                  type="button"
                  className="w-full text-center text-sm text-white/60 hover:text-white/90"
                  onClick={() => {
                    setTotpChallenge(null)
                    setTotpCode('')
                    setError(null)
                  }}
                >
                  Retour à la connexion
                </button>
              </form>
            ) : isLogin ? (
              <form onSubmit={onLogin} className="mt-0 space-y-4">
              <SocialAuthButtons action="Sign in" />

              <div className="space-y-2">
                <label htmlFor="login-email" className="text-sm font-medium text-white/80">
                  Email
                </label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={submitting}
                  placeholder="Email"
                  aria-invalid={!!error}
                  className="h-11 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="login-password" className="text-sm font-medium text-white/80">
                  Password
                </label>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    disabled={submitting}
                    placeholder="Password"
                    aria-invalid={!!error}
                    className="h-11 border-white/10 bg-white/[0.06] pr-10 text-white placeholder:text-white/35 focus-visible:ring-white/25"
                  />
                  <button
                    type="button"
                    className="absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-white/45 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-white/25"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    aria-pressed={showPassword}
                    disabled={submitting}
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden />
                    ) : (
                      <Eye className="size-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <input
                    id="login-remember"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={submitting}
                    className="size-4 rounded border-white/15 bg-white/[0.06] accent-white"
                  />
                  <label htmlFor="login-remember" className="cursor-pointer text-sm text-white/60">
                    Remember me
                  </label>
                </div>
                <a
                  href="mailto:contact@afterlead.io?subject=After%20Lead%20-%20Password%20reset"
                  className={cn(
                    authSwitchLinkClass,
                    'shrink-0 text-sm text-white/60 hover:text-white/90',
                  )}
                >
                  Forgot password?
                </a>
              </div>

              {error ? (
                <p className="rounded-md border border-red-400/20 bg-red-500/10 px-3 py-2 text-sm text-red-200" role="alert">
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

              <Button
                type="submit"
                className={authSubmitButtonClass}
                disabled={!canSubmit}
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Signing in...
                  </>
                ) : (
                  'Sign in'
                )}
              </Button>

              <p className="text-center text-sm text-white/50">
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  className={authSwitchLinkClass}
                  onClick={() => switchScreen('register')}
                >
                  Sign up
                </button>
              </p>
              </form>
            ) : (
              <form onSubmit={onRegister} className="mt-0 space-y-3">
              <SocialAuthButtons action="Sign up" />

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="reg-org" className="text-sm font-medium text-white/80">
                    Organization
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
                    placeholder="Organization"
                    aria-invalid={!!error}
                    className="h-10 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-name" className="text-sm font-medium text-white/80">
                    Name
                  </label>
                  <Input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    disabled={submitting}
                    placeholder="Name"
                    className="h-10 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-email" className="text-sm font-medium text-white/80">
                  Email
                </label>
                <Input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={submitting}
                  placeholder="Email"
                  aria-invalid={!!error}
                  className="h-10 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="reg-password" className="text-sm font-medium text-white/80">
                    Password
                  </label>
                  <div className="relative">
                    <Input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={8}
                      disabled={submitting}
                      placeholder="Password"
                      aria-invalid={!!error}
                      className="h-10 border-white/10 bg-white/[0.06] pr-10 text-white placeholder:text-white/35 focus-visible:ring-white/25"
                    />
                    <button
                      type="button"
                      className="absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-white/45 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-white/25"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      aria-pressed={showPassword}
                      disabled={submitting}
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" aria-hidden />
                      ) : (
                        <Eye className="size-4" aria-hidden />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-password2" className="text-sm font-medium text-white/80">
                    Confirm
                  </label>
                  <Input
                    id="reg-password2"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={passwordConfirm}
                    onChange={(e) => setPasswordConfirm(e.target.value)}
                    required
                    minLength={8}
                    disabled={submitting}
                    placeholder="Confirm"
                    aria-invalid={!!error}
                    className="h-10 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="reg-remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  disabled={submitting}
                  className="size-4 rounded border-white/15 bg-white/[0.06] accent-white"
                />
                <label htmlFor="reg-remember" className="cursor-pointer text-sm text-white/60">
                  Remember me on this device
                </label>
              </div>

              {error ? (
                <p className="rounded-md border border-red-400/20 bg-red-500/10 px-3 py-2 text-sm text-red-200" role="alert">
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

              <Button
                type="submit"
                className={authSubmitButtonClass}
                disabled={!canSubmit}
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Creating account...
                  </>
                ) : (
                  'Sign up'
                )}
              </Button>

              <p className="text-center text-sm text-white/50">
                Already have account?{' '}
                <button
                  type="button"
                  className={authSwitchLinkClass}
                  onClick={() => switchScreen('login')}
                >
                  Sign in
                </button>
              </p>
              </form>
            )}
          </div>

          <p className="mt-8 text-center text-xs leading-relaxed text-white/45">
            By continuing, I agree to After Lead&apos;s{' '}
            {(['terms', 'privacy'] as const).map((doc, index) => (
              <span key={doc}>
                {index > 0 ? ' and ' : null}
                <button
                  type="button"
                  className={legalLinkClass}
                  onClick={() => setLegalDoc(doc)}
                >
                  {loginLegalDocLabel(doc)}
                </button>
              </span>
            ))}
            .
          </p>
        </main>

        <LoginLegalModal
          doc={legalDoc}
          onOpenChange={(open) => {
            if (!open) setLegalDoc(null)
          }}
        />

        <aside className="relative hidden min-h-[calc(100svh-4rem)] overflow-hidden rounded-3xl bg-[#1a1a1a] lg:block">
          <img
            src="/img/login-hero.avif"
            alt=""
            className="absolute inset-0 size-full object-cover"
            decoding="async"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/10" />
        </aside>
      </div>
    </div>
  )
}
