import { Building2, Eye, EyeOff, ImageIcon, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { ApiError } from '@/lib/api'
import { academyCanvas, academyShell } from '@/lib/academy-ui'
import { Button } from '@/components/ui/button'
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type Screen = 'login' | 'register'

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

function AppleLogoIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M17.05 12.52c-.03-3.14 2.56-4.65 2.68-4.73-1.46-2.13-3.74-2.43-4.55-2.46-1.94-.2-3.78 1.14-4.76 1.14-.98 0-2.5-1.11-4.11-1.08-2.12.03-4.07 1.23-5.16 3.13-2.2 3.82-.56 9.47 1.58 12.56 1.05 1.52 2.3 3.23 3.95 3.17 1.58-.06 2.18-1.02 4.09-1.02 1.91 0 2.45 1.02 4.12.99 1.7-.03 2.78-1.55 3.82-3.08 1.21-1.77 1.7-3.48 1.73-3.57-.04-.02-3.34-1.28-3.39-5.05zM13.91 3.29C14.78 2.23 15.37.76 15.21-.7c-1.25.05-2.76.83-3.66 1.88-.8.93-1.5 2.42-1.31 3.85 1.39.11 2.8-.71 3.67-1.74z" />
    </svg>
  )
}

function SocialAuthButtons({ action }: { action: 'Sign in' | 'Sign up' }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-2.5">
        <Button
          type="button"
          variant="outline"
          className="h-10 gap-3 border-white/15 bg-white/[0.04] text-sm font-medium text-white hover:bg-white/[0.08] hover:text-white"
        >
          <GoogleIcon />
          {action} with Google
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-10 gap-3 border-white/15 bg-white/[0.04] text-sm font-medium text-white hover:bg-white/[0.08] hover:text-white"
        >
          <AppleLogoIcon />
          {action} with Apple
        </Button>
      </div>
      <div className="flex items-center gap-4 text-sm font-medium text-white/45">
        <div className="h-px flex-1 bg-white/10" />
        <span>OR</span>
        <div className="h-px flex-1 bg-white/10" />
      </div>
    </div>
  )
}

export function LoginPage() {
  const { login, register, status } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname

  const [screen, setScreen] = useState<Screen>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [tenantName, setTenantName] = useState('')
  const [fullName, setFullName] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function switchScreen(next: Screen) {
    setScreen(next)
    setError(null)
  }

  if (status === 'loading') {
    return (
      <div
        className={cn(
          academyShell,
          academyCanvas,
          'flex min-h-svh items-center justify-center',
        )}
      >
        <div className="w-full max-w-md rounded-2xl border border-white/35 bg-white/50 p-6 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.05]">
          <Skeleton className="mb-4 h-7 w-40" />
          <SkeletonText lines={4} />
          <div className="mt-6 grid gap-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      </div>
    )
  }

  if (status === 'authenticated') {
    return <Navigate to={from && from !== '/login' ? from : '/dashboard'} replace />
  }

  async function onLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await login(email.trim(), password, rememberMe)
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true })
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Connexion impossible. Réessayez.'
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  async function onRegister(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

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

    setSubmitting(true)
    try {
      await register(
        {
          email: email.trim(),
          password,
          tenantName: org,
          ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
        },
        rememberMe,
      )
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true })
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Création du compte impossible. Réessayez.'
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const isLogin = screen === 'login'

  const authSwitchLinkClass = cn(
    'rounded-sm font-medium text-white/90 underline decoration-white/25 decoration-2 underline-offset-[5px]',
    'outline-none transition-[color,text-decoration-color,text-underline-offset,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
    'hover:text-white hover:decoration-white/55 hover:underline-offset-[7px]',
    'active:opacity-90 active:scale-[0.99]',
    'focus-visible:text-white focus-visible:decoration-white/70 focus-visible:ring-2 focus-visible:ring-white/25 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808]',
  )

  return (
    <div className="min-h-svh bg-[#080808] text-white lg:h-svh lg:overflow-hidden">
      <div className="grid min-h-svh items-center gap-10 px-6 py-8 lg:h-svh lg:min-h-0 lg:grid-cols-[0.82fr_1.18fr] lg:items-stretch lg:pl-24 lg:pr-8">
        <main className="mx-auto flex w-full max-w-[420px] flex-col justify-center lg:self-center">
          <div className="mb-5 flex size-9 items-center justify-center rounded-md border border-white/20 bg-white/[0.03]">
            <Building2 className="size-5 text-white" aria-hidden />
          </div>

          <div
            key={screen}
            className={cn(
              'origin-top will-change-transform',
              'motion-reduce:animate-none motion-reduce:opacity-100',
              'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-[0.988] motion-safe:slide-in-from-bottom-2',
              'motion-safe:duration-[560ms] motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]',
            )}
          >
            <div className="space-y-2">
              <h1 className="text-3xl font-semibold tracking-[-0.03em]">
                {isLogin ? 'Sign in' : 'Create an account'}
              </h1>
              <p className="max-w-sm text-sm leading-6 text-white/55">
                {isLogin
                  ? 'Welcome back. Enter your details below to access your workspace.'
                  : "Let's get started. Fill in the details below to create your account."}
              </p>
            </div>

            {isLogin ? (
              <form onSubmit={onLogin} className="mt-6 space-y-4">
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

              {error ? (
                <p className="rounded-md border border-red-400/20 bg-red-500/10 px-3 py-2 text-sm text-red-200" role="alert">
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                className="h-11 w-full border border-transparent bg-white text-[#080808] transition-colors duration-200 hover:border-white/20 hover:bg-[#080808] hover:text-white hover:[&_svg]:text-white"
                disabled={submitting}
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
              <form onSubmit={onRegister} className="mt-5 space-y-3">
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

              <Button
                type="submit"
                className="h-11 w-full bg-white text-[#080808] hover:bg-white/90"
                disabled={submitting}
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
        </main>

        <aside className="hidden min-h-[calc(100svh-4rem)] rounded-3xl bg-[#d9d9d9] p-8 text-[#8a8a8a] lg:flex lg:items-center lg:justify-center">
          <div className="relative flex size-36 items-center justify-center">
            <div className="absolute inset-0 rounded-full border border-[#dcdcdc]" />
            <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-[#dedede]" />
            <div className="absolute top-1/2 h-px w-full -translate-y-1/2 bg-[#dedede]" />
            <div className="absolute inset-4 rotate-45 border border-[#dedede]" />
            <div className="relative flex size-14 items-center justify-center rounded-full border border-[#d4d4d4] bg-[#f5f5f5]">
              <ImageIcon className="size-5" aria-hidden />
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
