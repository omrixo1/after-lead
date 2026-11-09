import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { homePathForUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import {
  AuthTurnstileField,
  type AuthTurnstileFieldHandle,
} from '@/components/auth/auth-turnstile-field'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { ApiError } from '@/lib/api'
import { Button, IconButton } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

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

const fieldLabelClass = 'text-[13px] font-medium tracking-[-0.01em] text-[#404040]'
const fieldInputClass = cn(
  'h-12 rounded-2xl border-[#e2e2e2] bg-[#fafafa] text-[15px] text-[#1a1a1a] placeholder:text-[#a3a3a3] shadow-none',
  'transition-[border-color,background-color,box-shadow] duration-200',
  'hover:border-[#d0d0d0] hover:bg-white',
  'focus-visible:border-[var(--brand-orange)] focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[color-mix(in_srgb,var(--brand-orange)_18%,transparent)]',
)

export function LoginPage() {
  const { login, status, user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [turnstileError, setTurnstileError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const turnstileRef = useRef<AuthTurnstileFieldHandle>(null)

  function resetTurnstile() {
    setTurnstileToken(null)
    turnstileRef.current?.reset()
  }

  if (status === 'loading') {
    return (
      <div
        className="flex min-h-svh items-center justify-center px-6"
        style={{
          background:
            'radial-gradient(ellipse 70% 55% at 50% 42%, #1f1612 0%, #120e0c 48%, #0a0a0a 78%, #000000 100%)',
        }}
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
      setTurnstileError('Vérification de sécurité échouée. Veuillez réessayer.')
      return
    }
    setSubmitting(true)
    try {
      const signedIn = await login(email.trim(), password, turnstileToken, rememberMe)
      navigate(from && from !== '/login' ? from : homePathForUser(signedIn), { replace: true })
    } catch (err) {
      const feedback = authSubmitError(err, 'Connexion impossible. Réessayez.')
      setTurnstileError(feedback.turnstileError)
      setError(feedback.error)
    } finally {
      setSubmitting(false)
      resetTurnstile()
    }
  }

  const canSubmit = Boolean(turnstileToken && TURNSTILE_SITE_KEY) && !submitting

  const authSubmitButtonClass = cn(
    'group relative h-12 w-full overflow-hidden rounded-2xl border border-transparent',
    'bg-[#141414] text-[14px] font-semibold tracking-[-0.01em] text-white',
    'shadow-[0_1px_0_rgba(255,255,255,0.08)_inset,0_8px_24px_rgba(0,0,0,0.22)]',
    'transition-[background-color,transform,box-shadow] duration-200',
    'hover:bg-[#222] hover:text-white hover:shadow-[0_1px_0_rgba(255,255,255,0.1)_inset,0_12px_28px_rgba(0,0,0,0.28)]',
    'active:scale-[0.985]',
    'focus-visible:ring-4 focus-visible:ring-[color-mix(in_srgb,var(--brand-orange)_28%,transparent)]',
    'disabled:opacity-45 disabled:shadow-none',
  )

  return (
    <div
      className="relative flex min-h-svh flex-col text-[#1a1a1a]"
      style={{
        background:
          'radial-gradient(ellipse 70% 55% at 50% 42%, #1f1612 0%, #120e0c 48%, #0a0a0a 78%, #000000 100%)',
      }}
    >
      <header className="absolute inset-x-0 top-0 z-10 flex items-end gap-2.5 px-10 py-10">
        <AfterLeadLogo onDark className="block h-[22px] w-auto max-w-[132px] shrink-0" />
        <span className="text-[22px] font-light leading-none tracking-[-0.02em] text-white/70">
          Admin
        </span>
      </header>

      <main className="relative flex flex-1 items-center justify-center px-4 py-24 sm:px-6">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--brand-orange)_22%,transparent)_0%,transparent_68%)] blur-2xl"
        />
        <div
          className={cn(
            'relative w-full max-w-[420px] overflow-hidden rounded-[28px] border border-white/70 bg-white/95 p-7 backdrop-blur-xl sm:p-8',
            'shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_24px_64px_-16px_rgba(0,0,0,0.55),0_8px_24px_rgba(252,90,49,0.08)]',
            'motion-reduce:animate-none',
            'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-[0.985] motion-safe:slide-in-from-bottom-3',
            'motion-safe:duration-550 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]',
          )}
        >
          <div
            aria-hidden
            className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[color-mix(in_srgb,var(--brand-orange)_55%,transparent)] to-transparent"
          />
          <header className="mb-7">
            <h1 className="text-[26px] font-semibold leading-[1.15] tracking-[-0.035em] text-[#111]">
              Log in
            </h1>
            <p className="mt-2 text-[14px] leading-snug text-[#6b6b6b]">
              Continue to After Lead Admin
            </p>
          </header>

          <form onSubmit={onLogin} className="space-y-[18px]">
            <div className="space-y-2">
              <label htmlFor="login-email" className={fieldLabelClass}>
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
                className={fieldInputClass}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="login-password" className={fieldLabelClass}>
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
                  className={cn(fieldInputClass, 'pr-11')}
                />
                <IconButton
                  icon={showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                  label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  variant="ghost"
                  size="icon"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-xl text-[#8a8a8a] hover:bg-neutral-100 hover:text-[#303030]"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-0.5">
              <input
                id="login-remember"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                disabled={submitting}
                className="size-4 rounded-[5px] border-[#d4d4d4] accent-[var(--brand-orange)]"
              />
              <label htmlFor="login-remember" className="cursor-pointer text-[13px] text-[#6b6b6b]">
                Remember me
              </label>
            </div>

            {error ? (
              <p
                className="rounded-2xl border border-red-200/80 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700"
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

            <Button type="submit" className={authSubmitButtonClass} disabled={!canSubmit}>
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Signing in...
                </>
              ) : (
                'Continue with email'
              )}
            </Button>
          </form>
        </div>
      </main>
    </div>
  )
}
