import {
  Clock,
  Globe,
  Loader2,
  Mail,
  Moon,
  Palette,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import { useAuth } from '@/auth/auth-context'
import { CompanySettingsBlock } from '@/components/settings/CompanySettingsBlock'
import { UiPreferenceField } from '@/components/settings/ui-preference-field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton, SkeletonListRow, SkeletonText } from '@/components/ui/Skeleton'
import { ApiError } from '@/lib/api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { applyLocaleAndTimezoneFromPrefs, notifyLocalePrefsChanged } from '@/lib/locale-preferences'
import {
  getPreferences,
  getSessions,
  patchEmail,
  patchProfile,
  patchPassword,
  patchPreferences,
  revokeOtherSessions,
  revokeSession,
  type SessionRow,
  type UserPreferences,
} from '@/lib/me-api'
import { sessionCacheGet, sessionCacheSet } from '@/lib/session-data-cache'
import { getThemeMode, setThemeMode, subscribeTheme, type ThemeMode } from '@/lib/theme'
import { persistUiPreferences } from '@/lib/ui-preferences'
import { cn } from '@/lib/utils'

import {
  formatSessionIp,
  formatSessionWhenCompact,
  summarizeUserAgent,
  ToggleSwitch,
} from './settings-shared'
import {
  SETTINGS_PREFS_CACHE_NS,
  SETTINGS_SESSIONS_CACHE_NS,
  type GeneralSettingsSection,
  type SettingsSection,
} from './settings-types'

type SettingsGeneralTabProps = {
  activeSection: GeneralSettingsSection
  singleSection?: SettingsSection
}

export function SettingsGeneralTab({ activeSection }: SettingsGeneralTabProps) {
  const { user, token, refreshUser } = useAuth()
  const emailId = useId()
  const themeMode = useSyncExternalStore(subscribeTheme, getThemeMode, (): ThemeMode => 'light')

  const [emailDraft, setEmailDraft] = useState('')
  const [fullNameDraft, setFullNameDraft] = useState('')
  const [emailPwd, setEmailPwd] = useState('')
  const [emailSaving, setEmailSaving] = useState(false)
  const [emailFeedback, setEmailFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    setEmailDraft(user?.email ?? '')
    setFullNameDraft(user?.fullName ?? '')
  }, [user?.email, user?.fullName])

  const [prefs, setPrefs] = useState<UserPreferences | null>(null)
  const [prefsLoading, setPrefsLoading] = useState(true)
  const [prefsError, setPrefsError] = useState<string | null>(null)
  const preferencesWriteGenerationRef = useRef(0)

  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [sessionsError, setSessionsError] = useState<string | null>(null)
  const [sessionBusyId, setSessionBusyId] = useState<string | null>(null)
  const [revokingOthers, setRevokingOthers] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwdSubmitting, setPwdSubmitting] = useState(false)
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const loadPrefs = useCallback(
    async (force = false) => {
      if (!token) return
      if (!force) {
        const hit = sessionCacheGet<UserPreferences>(SETTINGS_PREFS_CACHE_NS, 'me')
        if (hit) {
          setPrefs(hit)
          setPrefsLoading(false)
          setPrefsError(null)
          return
        }
      }
      setPrefsLoading(true)
      setPrefsError(null)
      try {
        const data = await getPreferences(token)
        setPrefs(data)
        sessionCacheSet(SETTINGS_PREFS_CACHE_NS, 'me', data)
      } catch (e) {
        setPrefsError(e instanceof ApiError ? e.message : 'Chargement impossible')
      } finally {
        setPrefsLoading(false)
      }
    },
    [token],
  )

  const loadSessions = useCallback(
    async (force = false) => {
      if (!token) return
      if (!force) {
        const hit = sessionCacheGet<SessionRow[]>(SETTINGS_SESSIONS_CACHE_NS, 'me')
        if (hit) {
          setSessions(hit)
          setSessionsLoading(false)
          setSessionsError(null)
          return
        }
      }
      setSessionsLoading(true)
      setSessionsError(null)
      try {
        const data = await getSessions(token)
        setSessions(data)
        sessionCacheSet(SETTINGS_SESSIONS_CACHE_NS, 'me', data)
      } catch (e) {
        setSessionsError(e instanceof ApiError ? e.message : 'Chargement impossible')
      } finally {
        setSessionsLoading(false)
      }
    },
    [token],
  )

  useEffect(() => {
    if (!token) return
    void loadPrefs(false)
    void loadSessions(false)
  }, [token, loadPrefs, loadSessions])

  useEffect(() => {
    if (activeSection !== 'sessions' || !token) return
    void loadSessions(true)
  }, [activeSection, token, loadSessions])

  useEffect(() => {
    if (!prefs) return
    persistUiPreferences({
      fontScale: prefs.fontScale,
      cardDensity: prefs.cardDensity,
      sidebarSize: prefs.sidebarSize,
      contentWidth: prefs.contentWidth,
    })
    applyLocaleAndTimezoneFromPrefs(prefs)
  }, [prefs])

  async function persistPartial(patch: Partial<UserPreferences>) {
    if (!token) return
    const generation = ++preferencesWriteGenerationRef.current
    try {
      const next = await patchPreferences(token, patch)
      if (generation !== preferencesWriteGenerationRef.current) return
      setPrefs(next)
      sessionCacheSet(SETTINGS_PREFS_CACHE_NS, 'me', next)
      if (patch.locale !== undefined || patch.timezone !== undefined) {
        applyLocaleAndTimezoneFromPrefs(next)
        notifyLocalePrefsChanged(next)
      }
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Enregistrement impossible'
      setPrefsError(msg)
      throw e
    }
  }

  async function updatePrefsField<K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) {
    const snapshot = prefs
    if (!snapshot) return
    const prev = snapshot[key]
    setPrefs({ ...snapshot, [key]: value })
    try {
      await persistPartial({ [key]: value } as Partial<UserPreferences>)
      setPrefsError(null)
    } catch {
      setPrefs({ ...snapshot, [key]: prev })
    }
  }

  async function updateUiPreferencesField<
    K extends 'fontScale' | 'cardDensity' | 'sidebarSize' | 'contentWidth',
  >(key: K, value: UserPreferences[K]) {
    const snapshot = prefs
    if (!snapshot) return
    const prev = snapshot[key]
    const next = { ...snapshot, [key]: value }
    setPrefs(next)
    persistUiPreferences({
      fontScale: next.fontScale,
      cardDensity: next.cardDensity,
      sidebarSize: next.sidebarSize,
      contentWidth: next.contentWidth,
    })
    try {
      await persistPartial({ [key]: value } as Partial<UserPreferences>)
      setPrefsError(null)
    } catch {
      const reverted = { ...snapshot, [key]: prev }
      setPrefs(reverted)
      persistUiPreferences({
        fontScale: reverted.fontScale,
        cardDensity: reverted.cardDensity,
        sidebarSize: reverted.sidebarSize,
        contentWidth: reverted.contentWidth,
      })
    }
  }

  async function handleRevoke(id: string) {
    if (!token) return
    setSessionBusyId(id)
    try {
      await revokeSession(token, id)
      await loadSessions(true)
    } catch (e) {
      setSessionsError(e instanceof ApiError ? e.message : 'Erreur')
    } finally {
      setSessionBusyId(null)
    }
  }

  async function handleRevokeOthers() {
    if (!token) return
    if (
      !window.confirm(
        'Révoquer toutes les autres sessions ? Les appareils concernés devront se reconnecter.',
      )
    ) {
      return
    }
    setRevokingOthers(true)
    try {
      await revokeOtherSessions(token)
      await loadSessions(true)
    } catch (e) {
      setSessionsError(e instanceof ApiError ? e.message : 'Erreur')
    } finally {
      setRevokingOthers(false)
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault()
    setEmailFeedback(null)
    if (!token || !user?.isSuperAdmin) return
    const nextEmail = emailDraft.trim()
    const nextFullName = fullNameDraft.trim()
    const currentEmail = (user.email ?? '').trim()
    const currentFullName = (user.fullName ?? '').trim()
    if (nextEmail === currentEmail && nextFullName === currentFullName) {
      setEmailFeedback({ type: 'err', text: 'Aucune modification detectee.' })
      return
    }
    setEmailSaving(true)
    try {
      try {
        await patchProfile(token, {
          email: nextEmail,
          fullName: nextFullName,
          currentPassword: emailPwd,
        })
      } catch (err) {
        if (
          err instanceof ApiError &&
          err.message.includes('Cannot PATCH /users/me/profile')
        ) {
          const emailChanged = nextEmail !== currentEmail
          const fullNameChanged = nextFullName !== currentFullName
          if (emailChanged) {
            await patchEmail(token, nextEmail, emailPwd)
          }
          if (fullNameChanged) {
            setEmailFeedback({
              type: 'err',
              text: 'Le backend doit etre redemarre pour activer la mise a jour du nom.',
            })
            return
          }
        } else {
          throw err
        }
      }
      setEmailPwd('')
      await refreshUser()
      setEmailFeedback({ type: 'ok', text: 'Profil mis a jour.' })
    } catch (err) {
      setEmailFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Échec de la mise à jour',
      })
    } finally {
      setEmailSaving(false)
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPwdFeedback(null)
    if (!token) return
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: 'err', text: 'Les nouveaux mots de passe ne correspondent pas.' })
      return
    }
    if (newPassword.length < 8) {
      setPwdFeedback({ type: 'err', text: 'Le nouveau mot de passe doit faire au moins 8 caractères.' })
      return
    }
    setPwdSubmitting(true)
    try {
      await patchPassword(token, currentPassword, newPassword)
      setPwdFeedback({ type: 'ok', text: 'Mot de passe mis à jour.' })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setPwdFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Échec de la mise à jour',
      })
    } finally {
      setPwdSubmitting(false)
    }
  }

  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      if (a.current !== b.current) return a.current ? -1 : 1
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })
  }, [sessions])

  return (
    <>
      {activeSection === 'profile' ? (
        <article className={cn(academyCard)}>
                    <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                      <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                        {user?.isSuperAdmin
                          ? 'Super admin : vous pouvez mettre a jour votre nom et votre adresse e-mail (mot de passe actuel requis).'
                          : 'Identifiant synchronisé avec votre compte ERP.'}
                      </p>
                    </header>
                    <div className="space-y-5 px-5 py-5">
                      {user?.isSuperAdmin ? (
                        <form onSubmit={handleEmailSubmit} className="space-y-4">
                          <div className="space-y-2">
                            <label htmlFor={`${emailId}-fullname`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                              Nom complet
                            </label>
                            <Input
                              id={`${emailId}-fullname`}
                              type="text"
                              autoComplete="name"
                              value={fullNameDraft}
                              onChange={(e) => setFullNameDraft(e.target.value)}
                              className="h-10 rounded-lg border-[#E5E7EB] bg-white dark:border-border dark:bg-background"
                              placeholder="Ex: Ahmed Ben Ali"
                            />
                          </div>
                          <div className="space-y-2">
                            <label htmlFor={emailId} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                              Adresse e-mail
                            </label>
                            <div className="relative">
                              <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden />
                              <Input
                                id={emailId}
                                type="email"
                                autoComplete="email"
                                value={emailDraft}
                                onChange={(e) => setEmailDraft(e.target.value)}
                                className="h-10 rounded-lg border-[#E5E7EB] bg-white pl-10 dark:border-border dark:bg-background"
                                required
                              />
                            </div>
                          </div>
                          <div className="space-y-2">
                            <label
                              htmlFor={`${emailId}-pwd`}
                              className="text-sm font-medium text-[#1F2937] dark:text-foreground"
                            >
                              Mot de passe actuel (confirmation)
                            </label>
                            <Input
                              id={`${emailId}-pwd`}
                              type="password"
                              autoComplete="current-password"
                              value={emailPwd}
                              onChange={(e) => setEmailPwd(e.target.value)}
                              className="h-10 rounded-lg"
                              required
                              placeholder="Requis pour valider le changement"
                            />
                          </div>
                          {emailFeedback ? (
                            <p
                              className={cn(
                                'text-sm',
                                emailFeedback.type === 'ok' ? 'text-[#2E7D32]' : 'text-destructive',
                              )}
                              role={emailFeedback.type === 'err' ? 'alert' : 'status'}
                            >
                              {emailFeedback.text}
                            </p>
                          ) : null}
                          <Button
                            type="submit"
                            variant="outline"
                            className="rounded-lg"
                            disabled={emailSaving}
                          >
                            {emailSaving ? (
                              <>
                                <Loader2 className="size-4 animate-spin" aria-hidden />
                                Enregistrement…
                              </>
                            ) : (
                              'Mettre a jour le profil'
                            )}
                          </Button>
                        </form>
                      ) : (
                        <div className="space-y-2">
                          <label htmlFor={`${emailId}-ro`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                            Adresse e-mail
                          </label>
                          <div className="relative">
                            <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden />
                            <Input
                              id={`${emailId}-ro`}
                              readOnly
                              value={user?.email ?? ''}
                              className="h-10 rounded-lg border-[#E5E7EB] bg-[#F9FAFB] pl-10 dark:border-border dark:bg-muted/40"
                            />
                          </div>
                          <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                            La modification d’e-mail est réservée aux super administrateurs. Contactez un super admin pour
                            mettre à jour votre adresse.
                          </p>
                        </div>
                      )}
                    </div>
                  </article>
      ) : null}

      {activeSection === 'security' ? (
        <article className={cn(academyCard)}>
                    <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                      <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                        Changez votre mot de passe ; la session reste valide après mise à jour.
                      </p>
                    </header>
                    <form onSubmit={handlePasswordSubmit} className="space-y-4 px-5 py-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2 sm:col-span-2">
                          <span className="text-sm font-medium text-[#1F2937] dark:text-foreground">Mot de passe actuel</span>
                          <Input
                            type="password"
                            autoComplete="current-password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            className="h-10 rounded-lg"
                            required
                          />
                        </div>
                        <div className="space-y-2">
                          <span className="text-sm font-medium text-[#1F2937] dark:text-foreground">Nouveau mot de passe</span>
                          <Input
                            type="password"
                            autoComplete="new-password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="h-10 rounded-lg"
                            required
                            minLength={8}
                          />
                        </div>
                        <div className="space-y-2">
                          <span className="text-sm font-medium text-[#1F2937] dark:text-foreground">Confirmer</span>
                          <Input
                            type="password"
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="h-10 rounded-lg"
                            required
                            minLength={8}
                          />
                        </div>
                      </div>
                      {pwdFeedback ? (
                        <p
                          className={cn(
                            'text-sm',
                            pwdFeedback.type === 'ok' ? 'text-[#2E7D32]' : 'text-destructive',
                          )}
                          role={pwdFeedback.type === 'err' ? 'alert' : 'status'}
                        >
                          {pwdFeedback.text}
                        </p>
                      ) : null}
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          className={cn(academyPrimarySolidButtonClass)}
                          disabled={pwdSubmitting}
                        >
                          {pwdSubmitting ? (
                            <>
                              <Loader2 className="size-4 animate-spin" aria-hidden />
                              Mise à jour…
                            </>
                          ) : (
                            'Mettre à jour le mot de passe'
                          )}
                        </Button>
                      </div>
                    </form>
                  </article>
      ) : null}

      {activeSection === 'sessions' ? (
        <article className={cn(academyCard, 'p-6')}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-[#1F2937] dark:text-foreground">Sessions actives</div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="shrink-0 rounded-lg"
                        onClick={() => void loadSessions(true)}
                        disabled={sessionsLoading}
                        aria-label="Rafraîchir les sessions"
                      >
                        <RefreshCw className={cn('size-4', sessionsLoading && 'animate-spin')} aria-hidden />
                      </Button>
                    </div>
                    <p className="mt-2 text-xs leading-snug text-[#6B7280] dark:text-muted-foreground">
                      Une session active par adresse IP et appareil. Les reconnexions depuis le même poste remplacent la session précédente.
                    </p>
                    {sessionsError ? (
                      <p className="mt-3 text-sm text-destructive" role="alert">
                        {sessionsError}
                      </p>
                    ) : null}
                    {sessionsLoading ? (
                      <div className="mt-4 space-y-3 py-2">
                        <SkeletonText lines={2} />
                        <SkeletonListRow />
                        <SkeletonListRow />
                      </div>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {sortedSessions.map((session) => {
                          const uaSummary = summarizeUserAgent(session.userAgent)
                          const ipLabel = formatSessionIp(session.ip)
                          const title = session.userAgent ?? undefined
                          return (
                            <li
                              key={session.id}
                              className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm dark:border-border dark:bg-muted/30"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="font-semibold tabular-nums text-[#1F2937] dark:text-foreground">
                                      {ipLabel}
                                    </span>
                                    {session.current ? (
                                      <Badge className="border-0 bg-[color-mix(in_srgb,var(--brand-orange)_14%,white)] text-[10px] font-semibold text-[var(--brand-orange)] dark:bg-primary/15 dark:text-primary">
                                        Ici
                                      </Badge>
                                    ) : null}
                                  </div>
                                  <p
                                    className="mt-0.5 truncate text-xs text-[#6B7280] dark:text-muted-foreground"
                                    title={title}
                                  >
                                    {uaSummary}
                                    <span className="text-[#9CA3AF]">
                                      {' '}
                                      · {formatSessionWhenCompact(session.createdAt)}
                                    </span>
                                  </p>
                                </div>
                                {!session.current ? (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="shrink-0 gap-1 rounded-lg text-destructive hover:bg-destructive/10"
                                    disabled={sessionBusyId !== null}
                                    onClick={() => void handleRevoke(session.id)}
                                  >
                                    {sessionBusyId === session.id ? (
                                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                    ) : (
                                      <Trash2 className="size-3.5" aria-hidden />
                                    )}
                                    Révoquer
                                  </Button>
                                ) : null}
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-4 w-full rounded-lg"
                      disabled={
                        revokingOthers ||
                        sessionsLoading ||
                        sessions.filter((x) => !x.current).length === 0
                      }
                      onClick={handleRevokeOthers}
                    >
                      {revokingOthers ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                          Révocation…
                        </>
                      ) : (
                        'Révoquer les autres sessions'
                      )}
                    </Button>
                  </article>
      ) : null}

      {activeSection === 'notifications' ? (
        <article className={cn(academyCard)}>
                    <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                      <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                        Préférences stockées sur le serveur pour votre utilisateur.
                      </p>
                    </header>
                    <div className="divide-y divide-[#E5E7EB] px-5 dark:divide-border">
                      {prefsError ? (
                        <div className="flex flex-wrap items-center gap-3 py-4">
                          <p className="text-sm text-destructive">{prefsError}</p>
                          <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => void loadPrefs(true)}>
                            Réessayer
                          </Button>
                        </div>
                      ) : null}
                      {prefsLoading || !prefs ? (
                        <div className="space-y-4 py-6">
                          <div className="flex items-center justify-between">
                            <SkeletonText lines={2} className="w-2/3" />
                            <Skeleton className="h-8 w-[52px] rounded-full" />
                          </div>
                          <div className="flex items-center justify-between">
                            <SkeletonText lines={2} className="w-2/3" />
                            <Skeleton className="h-8 w-[52px] rounded-full" />
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-4 py-4">
                            <div className="min-w-0">
                              <p id={`${emailId}-digest`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                                Résumé hebdomadaire
                              </p>
                              <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                                Synthèse activité et indicateurs clés par e-mail.
                              </p>
                            </div>
                            <ToggleSwitch
                              labelledBy={`${emailId}-digest`}
                              checked={prefs.weeklyDigest}
                              disabled={prefsLoading}
                              onCheckedChange={async (v) => {
                                setPrefs((p) => (p ? { ...p, weeklyDigest: v } : p))
                                try {
                                  await persistPartial({ weeklyDigest: v })
                                  setPrefsError(null)
                                } catch {
                                  setPrefs((p) => (p ? { ...p, weeklyDigest: !v } : p))
                                }
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-4 py-4">
                            <div className="min-w-0">
                              <p id={`${emailId}-sec`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                                Alertes sécurité
                              </p>
                              <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                                Connexions inhabituelles et changements de rôle.
                              </p>
                            </div>
                            <ToggleSwitch
                              labelledBy={`${emailId}-sec`}
                              checked={prefs.securityAlerts}
                              disabled={prefsLoading}
                              onCheckedChange={async (v) => {
                                setPrefs((p) => (p ? { ...p, securityAlerts: v } : p))
                                try {
                                  await persistPartial({ securityAlerts: v })
                                  setPrefsError(null)
                                } catch {
                                  setPrefs((p) => (p ? { ...p, securityAlerts: !v } : p))
                                }
                              }}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </article>
      ) : null}

      {activeSection === 'company' ? (
        <article className={cn(academyCard)}>
                      <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                        <p className="min-w-0 text-sm leading-snug text-[#6B7280] dark:text-muted-foreground">
                          Identité légale et coordonnées de votre société (matricule fiscal, adresse, contacts).
                        </p>
                      </header>
                      <div className="px-5 py-5">
                        {user?.isSuperAdmin && token ? (
                          <CompanySettingsBlock token={token} />
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            Cette section est réservée aux super administrateurs.
                          </p>
                        )}
                      </div>
                    </article>
      ) : null}

      {activeSection === 'appearance' ? (
        <article className={cn(academyCard)}>
                    <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                      <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                        Personnalisez la lecture de l'interface: police, densite des cartes, largeur du contenu et taille de la sidebar.
                      </p>
                    </header>
                    <div className="grid gap-5 px-5 py-5 sm:grid-cols-2 xl:grid-cols-3">
                      <UiPreferenceField
                        label="Langue de l’interface"
                        icon={Globe}
                        value={prefs?.locale ?? 'fr'}
                        disabled={prefsLoading || !prefs}
                        options={[
                          { value: 'fr', label: 'Français' },
                          { value: 'en', label: 'English' },
                          { value: 'ar', label: 'العربية' },
                        ]}
                        onValueChange={(locale) => {
                          void updatePrefsField('locale', locale as UserPreferences['locale'])
                        }}
                      />
                      <UiPreferenceField
                        label="Fuseau horaire"
                        icon={Clock}
                        value={prefs?.timezone ?? 'Europe/Paris'}
                        disabled={prefsLoading || !prefs}
                        options={[
                          { value: 'Europe/Paris', label: 'Europe / Paris' },
                          { value: 'UTC', label: 'UTC' },
                          { value: 'America/New_York', label: 'America / New York' },
                          { value: 'Asia/Tokyo', label: 'Asia / Tokyo' },
                        ]}
                        onValueChange={(timezone) => {
                          void updatePrefsField('timezone', timezone as UserPreferences['timezone'])
                        }}
                      />
                      <UiPreferenceField
                        label="Thème d'affichage"
                        icon={Moon}
                        value={themeMode}
                        options={[
                          { value: 'light', label: 'Clair' },
                          { value: 'dark', label: 'Sombre' },
                        ]}
                        onValueChange={(mode) => setThemeMode(mode as ThemeMode)}
                      />
                      <UiPreferenceField
                        label="Taille de police"
                        icon={Palette}
                        value={prefs?.fontScale ?? 'normal'}
                        disabled={prefsLoading || !prefs}
                        options={[
                          { value: 'small', label: 'Petite' },
                          { value: 'normal', label: 'Normale' },
                          { value: 'large', label: 'Grande' },
                        ]}
                        onValueChange={(fontScale) => {
                          void updateUiPreferencesField('fontScale', fontScale as UserPreferences['fontScale'])
                        }}
                      />
        
                      <UiPreferenceField
                        label="Taille des cartes"
                        icon={Palette}
                        value={prefs?.cardDensity ?? 'comfortable'}
                        disabled={prefsLoading || !prefs}
                        options={[
                          { value: 'compact', label: 'Compactes' },
                          { value: 'comfortable', label: 'Confortables' },
                        ]}
                        onValueChange={(cardDensity) => {
                          void updateUiPreferencesField(
                            'cardDensity',
                            cardDensity as UserPreferences['cardDensity'],
                          )
                        }}
                      />
        
                      <UiPreferenceField
                        label="Taille de la sidebar"
                        icon={Palette}
                        value={prefs?.sidebarSize ?? 'normal'}
                        disabled={prefsLoading || !prefs}
                        options={[
                          { value: 'small', label: 'Étroite' },
                          { value: 'normal', label: 'Normale' },
                          { value: 'wide', label: 'Large' },
                        ]}
                        onValueChange={(sidebarSize) => {
                          void updateUiPreferencesField('sidebarSize', sidebarSize)
                        }}
                      />
        
                      <UiPreferenceField
                        label="Largeur du layout"
                        icon={Palette}
                        value={prefs?.contentWidth ?? 'wide'}
                        disabled={prefsLoading || !prefs}
                        options={[
                          { value: 'compact', label: 'Compact' },
                          { value: 'wide', label: 'Standard' },
                          { value: 'full', label: 'Étendu' },
                        ]}
                        onValueChange={(contentWidth) => {
                          void updateUiPreferencesField('contentWidth', contentWidth)
                        }}
                      />
                    </div>
                  </article>
      ) : null}
    </>
  )
}
