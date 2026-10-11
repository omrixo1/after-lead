import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'

import { useAuth } from '@/auth/AuthProvider'
import {
  AuthTurnstileField,
  type AuthTurnstileFieldHandle,
} from '@/components/auth/auth-turnstile-field'
import { OwnerLoginHero } from '@/components/auth/OwnerLoginHero'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { ApiError } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

export function LoginPage() {
  const { login, token } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [turnstileError, setTurnstileError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const turnstileRef = useRef<AuthTurnstileFieldHandle>(null)

  if (token) return <Navigate to="/" replace />

  function resetTurnstile() {
    turnstileRef.current?.reset()
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!turnstileToken) {
      setTurnstileError('Vérification de sécurité requise.')
      return
    }
    setSubmitting(true)
    setError(null)
    setTurnstileError(null)
    try {
      await login(email.trim(), password, turnstileToken)
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Connexion impossible')
      resetTurnstile()
    } finally {
      setSubmitting(false)
    }
  }

  const canSubmit = Boolean(turnstileToken && TURNSTILE_SITE_KEY) && !submitting

  const authSubmitButtonClass = cn(
    'h-11 w-full border border-transparent bg-[var(--brand-orange)] text-white transition-colors duration-200',
    'hover:border-[var(--brand-orange-light)] hover:bg-[var(--brand-orange-light)] hover:text-white',
    'focus-visible:ring-[var(--brand-orange)]/40',
  )

  return (
    <div className="min-h-svh bg-[#080808] text-white lg:h-svh lg:overflow-hidden">
      <div className="grid min-h-svh items-center gap-10 px-6 py-8 lg:h-svh lg:min-h-0 lg:grid-cols-[0.82fr_1.18fr] lg:items-stretch lg:pl-24 lg:pr-8">
        <main className="mx-auto flex w-full max-w-[420px] flex-col justify-center lg:self-center">
          <header className="mb-8">
            <AfterLeadLogo className="h-8 w-auto [&_g]:fill-white" />
            <p className="mt-6 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-[color-mix(in_srgb,var(--brand-orange)_88%,white)]">
              Administration
            </p>
            <h1 className="mt-3 text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[2.125rem]">
              <span className="bg-gradient-to-br from-white via-white to-white/70 bg-clip-text text-transparent">
                After Lead Admin
              </span>
            </h1>
            <p className="mt-3 max-w-[22rem] text-[15px] leading-relaxed text-white/52">
              Console d’administration plateforme.{' '}
              <span className="text-white/72">Réservée aux super administrateurs.</span>
            </p>
            <div
              className="mt-5 h-px w-12 bg-gradient-to-r from-[var(--brand-orange)]/70 to-transparent"
              aria-hidden
            />
          </header>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="login-email" className="text-sm font-medium text-white/80">
                Email
              </label>
              <Input
                id="login-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={submitting}
                placeholder="Email"
                className="h-11 border-white/10 bg-white/[0.06] text-white placeholder:text-white/35 focus-visible:ring-white/25"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="login-password" className="text-sm font-medium text-white/80">
                Mot de passe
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
                  placeholder="Mot de passe"
                  className="h-11 border-white/10 bg-white/[0.06] pr-10 text-white placeholder:text-white/35 focus-visible:ring-white/25"
                />
                <button
                  type="button"
                  className="absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-white/45 hover:text-white"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            {error ? (
              <p className="rounded-md border border-red-400/20 bg-red-500/10 px-3 py-2 text-sm text-red-200" role="alert">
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

            <Button type="submit" className={authSubmitButtonClass} disabled={!canSubmit}>
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Connexion…
                </>
              ) : (
                'Se connecter'
              )}
            </Button>
          </form>
        </main>

        <OwnerLoginHero />
      </div>
    </div>
  )
}
