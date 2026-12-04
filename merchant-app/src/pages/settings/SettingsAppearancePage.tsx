import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { SegmentedControl, AnimatedTabs } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import {
  applyAppearance,
  mergeAppearance,
  persistAppearanceCache,
  sanitizeAppearance,
  type Appearance,
  type AppearanceArabicFont,
  type AppearanceDensity,
  type AppearanceTextSize,
  type AppearanceTheme,
  type PartialAppearance,
} from '@/lib/appearance'
import { useI18n, setAppLocale } from '@/lib/i18n'
import {
  LOCALE_PREFS_CHANGED,
  normalizeAppLocale,
  persistUserLocale,
  type AppLocale,
} from '@/lib/locale-preferences'
import {
  getPreferences,
  getWorkspaceAppearance,
  patchPreferences,
  patchWorkspaceAppearance,
  type UserPreferences,
} from '@/lib/me-api'
import { cn } from '@/lib/utils'
import {
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

const LOCALE_OPTIONS: { value: AppLocale; label: string; flag: string }[] = [
  { value: 'fr', label: 'Français', flag: '🇫🇷' },
  { value: 'en', label: 'English', flag: '🇬🇧' },
  { value: 'ar', label: 'العربية', flag: '🇸🇦' },
]

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function cardSelected(selected: boolean) {
  return cn(
    'relative flex min-h-10 flex-col rounded-xl border-2 p-3 text-start transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
    selected
      ? 'border-primary bg-primary/[0.06] dark:bg-primary/10'
      : 'border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:hover:border-neutral-600',
  )
}

function SelectionCheck({ selected }: { selected: boolean }) {
  if (!selected) return null
  return (
    <span
      className="absolute end-2 top-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
      aria-hidden
    >
      <Check className="size-3" strokeWidth={3} />
    </span>
  )
}

/** Mini aperçu thème (sidebar + header + carte). */
function ThemePreview({ mode }: { mode: 'light' | 'dark' | 'system' }) {
  if (mode === 'system') {
    return (
      <div className="flex h-[72px] overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-600">
        <div className="flex w-1/2 flex-col bg-[#f6f6f6]">
          <div className="flex h-full">
            <div className="w-4 bg-[#e8e8e8]" />
            <div className="flex flex-1 flex-col gap-1 p-1.5">
              <div className="h-1.5 w-full rounded-sm bg-white" />
              <div className="h-6 rounded-sm border border-neutral-200 bg-white" />
            </div>
          </div>
        </div>
        <div className="flex w-1/2 flex-col bg-[#1a1a1a]">
          <div className="flex h-full">
            <div className="w-4 bg-[#111]" />
            <div className="flex flex-1 flex-col gap-1 p-1.5">
              <div className="h-1.5 w-full rounded-sm bg-[#2a2a2a]" />
              <div className="h-6 rounded-sm border border-neutral-700 bg-[#222]" />
            </div>
          </div>
        </div>
      </div>
    )
  }
  const dark = mode === 'dark'
  return (
    <div
      className={cn(
        'flex h-[72px] overflow-hidden rounded-lg border',
        dark ? 'border-neutral-600 bg-[#1a1a1a]' : 'border-neutral-200 bg-[#f6f6f6]',
      )}
    >
      <div className={cn('w-5 shrink-0', dark ? 'bg-[#111]' : 'bg-[#e8e8e8]')}>
        <div className={cn('mx-auto mt-2 h-1.5 w-2.5 rounded-sm', dark ? 'bg-primary/80' : 'bg-primary')} />
        <div className={cn('mx-auto mt-1.5 h-1 w-2.5 rounded-sm', dark ? 'bg-neutral-600' : 'bg-neutral-300')} />
        <div className={cn('mx-auto mt-1 h-1 w-2.5 rounded-sm', dark ? 'bg-neutral-600' : 'bg-neutral-300')} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          className={cn(
            'flex h-4 items-center border-b px-1.5',
            dark ? 'border-neutral-700 bg-[#222]' : 'border-neutral-200 bg-white',
          )}
        >
          <div className={cn('h-1 w-8 rounded-sm', dark ? 'bg-neutral-500' : 'bg-neutral-300')} />
        </div>
        <div className="p-1.5">
          <div
            className={cn(
              'h-9 rounded-md border p-1.5',
              dark ? 'border-neutral-700 bg-[#222]' : 'border-neutral-200 bg-white',
            )}
          >
            <div className={cn('h-1 w-10 rounded-sm', dark ? 'bg-neutral-500' : 'bg-neutral-300')} />
            <div className={cn('mt-1 h-1 w-6 rounded-sm', dark ? 'bg-neutral-600' : 'bg-neutral-200')} />
          </div>
        </div>
      </div>
    </div>
  )
}

/** Mini aperçu densités (lignes de tableau). */
function DensityPreview({ density }: { density: AppearanceDensity }) {
  const compact = density === 'compact'
  const rows = compact ? 4 : 3
  const rowH = compact ? 'h-2.5' : 'h-4'
  const gap = compact ? 'gap-0.5' : 'gap-1.5'
  return (
    <div className={cn('flex flex-col rounded-lg border border-neutral-200 bg-neutral-50 p-2 dark:border-neutral-700 dark:bg-neutral-900', gap)}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className={cn(
            'flex items-center gap-1.5 rounded-sm bg-white px-1.5 dark:bg-neutral-800',
            rowH,
          )}
        >
          <span className="h-1 w-1 shrink-0 rounded-full bg-primary/70" />
          <span className="h-1 flex-1 rounded-sm bg-neutral-200 dark:bg-neutral-600" />
          <span className="h-1 w-4 rounded-sm bg-neutral-100 dark:bg-neutral-700" />
        </div>
      ))}
    </div>
  )
}

function PrefCards({
  children,
  columns = 2,
}: {
  children: ReactNode
  columns?: 2 | 3
}) {
  return (
    <div
      className={cn(
        'grid gap-2.5',
        columns === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2',
      )}
    >
      {children}
    </div>
  )
}

function InfoRow({ label, value, fixedLabel }: { label: string; value: string; fixedLabel: string }) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 py-2.5 last:border-b-0 dark:border-neutral-700/60">
      <span className={sx.label}>{label}</span>
      <div className="flex items-center gap-2">
        <span className="text-[13px] text-neutral-700 dark:text-neutral-200">{value}</span>
        <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
          {fixedLabel}
        </span>
      </div>
    </div>
  )
}

type TabId = 'personal' | 'team'

export function SettingsAppearancePage() {
  const { t, locale: appliedLocale } = useI18n()
  const { token, user } = useAuth()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const isAdmin =
    user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'

  const [tab, setTab] = useState<TabId>('personal')
  const [loading, setLoading] = useState(true)
  const [savedUser, setSavedUser] = useState<PartialAppearance>({})
  const [savedWorkspace, setSavedWorkspace] = useState<PartialAppearance>({})
  const [userDraft, setUserDraft] = useState<PartialAppearance>({})
  const [wsDraft, setWsDraft] = useState<PartialAppearance>({})
  const [savingWs, setSavingWs] = useState(false)
  const [persisting, setPersisting] = useState(false)

  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const userDraftRef = useRef(userDraft)
  const savedWorkspaceRef = useRef(savedWorkspace)
  userDraftRef.current = userDraft
  savedWorkspaceRef.current = savedWorkspace

  const effective: Appearance = useMemo(
    () => mergeAppearance(savedWorkspace, userDraft),
    [savedWorkspace, userDraft],
  )

  const wsDirty =
    isAdmin && !same(sanitizeAppearance(wsDraft), sanitizeAppearance(savedWorkspace))
  useUnsavedGuard(tab === 'team' && wsDirty)

  const flushPersist = useCallback(
    async (draft: PartialAppearance) => {
      if (!token) return
      setPersisting(true)
      try {
        const clean = sanitizeAppearance(draft)
        clean.locale = normalizeAppLocale(appliedLocale)
        const next = await patchPreferences(token, {
          appearance: clean as Record<string, unknown>,
        })
        const saved = sanitizeAppearance(next.appearance)
        saved.locale = normalizeAppLocale(next.locale)
        setSavedUser(saved)
        setUserDraft(saved)
        persistAppearanceCache({ workspace: savedWorkspaceRef.current, user: saved })
        applyAppearance(mergeAppearance(savedWorkspaceRef.current, saved))
      } catch {
        showError(t('common.error'))
      } finally {
        setPersisting(false)
      }
    },
    [token, appliedLocale, showError, t],
  )

  const schedulePersist = useCallback(
    (draft: PartialAppearance) => {
      if (persistTimer.current) clearTimeout(persistTimer.current)
      persistTimer.current = setTimeout(() => {
        void flushPersist(draft)
      }, 280)
    },
    [flushPersist],
  )

  useEffect(
    () => () => {
      if (persistTimer.current) clearTimeout(persistTimer.current)
    },
    [],
  )

  useEffect(() => {
    if (!token) return
    let cancelled = false
    ;(async () => {
      try {
        const [prefs, workspace] = await Promise.all([
          getPreferences(token),
          getWorkspaceAppearance(token).catch(() => ({ appearance: {} })),
        ])
        if (cancelled) return
        const ws = sanitizeAppearance(workspace.appearance)
        delete ws.locale
        const us = sanitizeAppearance(prefs.appearance)
        const locale = normalizeAppLocale(prefs.locale)
        us.locale = locale
        setAppLocale(locale)
        setSavedWorkspace(ws)
        setWsDraft(ws)
        setSavedUser(us)
        setUserDraft(us)
        persistAppearanceCache({ workspace: ws, user: us })
        applyAppearance(mergeAppearance(ws, us))
      } catch {
        if (!cancelled) showError(t('common.error'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  // Menu langue (topbar) / autre onglet → garder le contrôle aligné.
  useEffect(() => {
    function onPrefsChanged(event: Event) {
      const detail = (event as CustomEvent<UserPreferences>).detail
      if (!detail?.locale) return
      const locale = normalizeAppLocale(detail.locale)
      setUserDraft((prev) => {
        if (prev.locale === locale) return prev
        return { ...prev, locale }
      })
      setSavedUser((prev) => ({ ...prev, locale }))
    }
    window.addEventListener(LOCALE_PREFS_CHANGED, onPrefsChanged)
    return () => window.removeEventListener(LOCALE_PREFS_CHANGED, onPrefsChanged)
  }, [])

  function setUserKey<K extends keyof PartialAppearance>(key: K, value: PartialAppearance[K]) {
    const next = { ...userDraft, [key]: value }
    setUserDraft(next)
    applyAppearance(mergeAppearance(savedWorkspace, next))
    schedulePersist(next)
  }

  function setWsKey<K extends keyof PartialAppearance>(key: K, value: PartialAppearance[K]) {
    setWsDraft((prev) => ({ ...prev, [key]: value }))
  }

  async function selectLocale(locale: AppLocale) {
    if (!token || locale === appliedLocale) return
    const previous = appliedLocale
    setAppLocale(locale)
    setUserDraft((prev) => ({ ...prev, locale }))
    try {
      await persistUserLocale(token, locale)
      const draft = { ...userDraftRef.current, locale }
      setSavedUser(draft)
      setUserDraft(draft)
      persistAppearanceCache({ workspace: savedWorkspaceRef.current, user: draft })
      applyAppearance(mergeAppearance(savedWorkspaceRef.current, draft))
      // Persiste aussi dans appearance JSON (même SSOT).
      void flushPersist(draft)
    } catch {
      setAppLocale(previous)
      setUserDraft((prev) => ({ ...prev, locale: previous }))
      showError(t('common.error'))
    }
  }

  async function saveWorkspace() {
    if (!token) return
    setSavingWs(true)
    try {
      const clean = sanitizeAppearance(wsDraft)
      delete clean.locale
      const res = await patchWorkspaceAppearance(token, clean as Record<string, unknown>)
      const saved = sanitizeAppearance(res.appearance)
      delete saved.locale
      setSavedWorkspace(saved)
      setWsDraft(saved)
      persistAppearanceCache({ workspace: saved, user: savedUser })
      applyAppearance(mergeAppearance(saved, savedUser))
      showSuccess(t('settings.appearance.workspaceSaved'))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setSavingWs(false)
    }
  }

  function resetPersonal() {
    if (!window.confirm(t('settings.appearance.resetConfirm'))) return
    const next: PartialAppearance = { locale: appliedLocale }
    setUserDraft(next)
    applyAppearance(mergeAppearance(savedWorkspace, next))
    schedulePersist(next)
    showSuccess(t('settings.appearance.resetDone'))
  }

  if (loading) return <SettingsPageSkeleton />

  const displayTheme = (userDraft.theme ?? effective.theme) as AppearanceTheme
  const displayTextSize = (userDraft.textSize ?? effective.textSize) as AppearanceTextSize
  const displayDensity = (userDraft.density ?? effective.density) as AppearanceDensity
  const displayMotion = (userDraft.motion ?? effective.motion) as Appearance['motion']
  const displayNumerals = (userDraft.numerals ?? effective.numerals) as Appearance['numerals']

  const wsTheme = (wsDraft.theme ?? 'system') as AppearanceTheme
  const wsTextSize = (wsDraft.textSize ?? 'normal') as AppearanceTextSize
  const wsDensity = (wsDraft.density ?? 'comfortable') as AppearanceDensity
  const wsMotion = (wsDraft.motion ?? 'normal') as Appearance['motion']

  return (
    <div className={sx.page}>
      <SettingsToast message={toast?.message ?? ''} tone={toast?.tone} onDismiss={dismiss} />
      <SettingsPageHeader
        title={t('settings.appearance.title')}
        tip={t('settings.appearance.desc')}
      />

      {isAdmin ? (
        <AnimatedTabs
          variant="underline"
          ariaLabel={t('settings.appearance.title')}
          className="mb-6"
          items={[
            { id: 'personal', label: t('settings.appearance.tabPersonal') },
            { id: 'team', label: t('settings.appearance.tabTeam') },
          ]}
          value={tab}
          onChange={(id) => setTab(id as TabId)}
        />
      ) : null}

      {tab === 'team' && isAdmin ? (
        <div className="space-y-5">
          <SettingsSection
            title={t('settings.appearance.theme')}
            tip={t('settings.appearance.themeHelp')}
          >
            <ThemeCards
              value={wsTheme}
              onChange={(v) => setWsKey('theme', v)}
              t={t}
            />
          </SettingsSection>

          <SettingsSection
            title={t('settings.appearance.textSize')}
            tip={t('settings.appearance.textSizeHelp')}
          >
            <TextSizeCards
              value={wsTextSize === 'large' || wsTextSize === 'xlarge' ? 'large' : 'normal'}
              onChange={(v) => setWsKey('textSize', v)}
              t={t}
            />
          </SettingsSection>

          <SettingsSection
            title={t('settings.appearance.density')}
            tip={t('settings.appearance.densityHelp')}
          >
            <DensityCards
              value={wsDensity === 'compact' ? 'compact' : 'comfortable'}
              onChange={(v) => setWsKey('density', v)}
              t={t}
            />
          </SettingsSection>

          <SettingsSection
            title={t('settings.appearance.motion')}
            tip={t('settings.appearance.motionHelp')}
          >
            <div className="flex min-h-10 items-center justify-between gap-4">
              <span className={sx.label}>{t('settings.appearance.motionReduce')}</span>
              <Switch
                checked={wsMotion === 'reduced'}
                onCheckedChange={(on) => setWsKey('motion', on ? 'reduced' : 'normal')}
              />
            </div>
          </SettingsSection>

          <div className="flex justify-end">
            <Button
              variant="primary"
              type="button"
              disabled={!wsDirty || savingWs}
              onClick={() => void saveWorkspace()}
            >
              {savingWs ? t('common.saving') : t('settings.appearance.workspaceSave')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <SettingsSection
            title={t('settings.appearance.theme')}
            tip={t('settings.appearance.themeHelp')}
          >
            <ThemeCards
              value={displayTheme}
              onChange={(v) => setUserKey('theme', v)}
              t={t}
            />
          </SettingsSection>

          <SettingsSection
            title={t('settings.appearance.textSize')}
            tip={t('settings.appearance.textSizeHelp')}
          >
            <TextSizeCards
              value={displayTextSize === 'large' || displayTextSize === 'xlarge' ? 'large' : 'normal'}
              onChange={(v) => setUserKey('textSize', v)}
              t={t}
            />
          </SettingsSection>

          <SettingsSection
            title={t('settings.appearance.density')}
            tip={t('settings.appearance.densityHelp')}
          >
            <DensityCards
              value={displayDensity === 'compact' ? 'compact' : 'comfortable'}
              onChange={(v) => setUserKey('density', v)}
              t={t}
            />
          </SettingsSection>

          <SettingsSection
            title={t('settings.appearance.motion')}
            tip={t('settings.appearance.motionHelp')}
          >
            <div className="flex min-h-10 items-center justify-between gap-4">
              <span className={sx.label}>{t('settings.appearance.motionReduce')}</span>
              <Switch
                checked={displayMotion === 'reduced'}
                onCheckedChange={(on) => setUserKey('motion', on ? 'reduced' : 'normal')}
              />
            </div>
          </SettingsSection>

          <SettingsSection
            title={t('settings.appearance.groupLanguage')}
            tip={t('settings.appearance.languageHelp')}
          >
            <div className="space-y-1">
              <label className="block py-2.5">
                <span className={sx.label}>{t('settings.appearance.language')}</span>
                <select
                  className={cn(sx.control, 'mt-1.5 min-h-10')}
                  value={appliedLocale}
                  onChange={(e) => void selectLocale(e.target.value as AppLocale)}
                  disabled={persisting}
                >
                  {LOCALE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.flag} {o.label}
                    </option>
                  ))}
                </select>
              </label>

              {appliedLocale === 'ar' ? (
                <>
                  <div className="border-b border-neutral-200 py-2.5 dark:border-neutral-700/60">
                    <span className={sx.label}>{t('settings.appearance.arabicFont')}</span>
                    <p className="mt-0.5 text-body-sm text-muted-foreground">{t('settings.appearance.arabicFontHelp')}</p>
                    <div className="mt-1.5">
                      <SegmentedControl
                        items={[
                          { id: 'noto', label: t('settings.appearance.arabicFontNoto') },
                          { id: 'ibm', label: t('settings.appearance.arabicFontIbm') },
                        ]}
                        value={(userDraft.arabicFont ?? effective.arabicFont ?? 'noto') as AppearanceArabicFont}
                        onChange={(id) => setUserKey('arabicFont', id as AppearanceArabicFont)}
                      />
                    </div>
                  </div>
                  <div className="border-b border-neutral-200 py-2.5 dark:border-neutral-700/60">
                    <span className={sx.label}>{t('settings.appearance.numerals')}</span>
                    <div className="mt-1.5">
                      <SegmentedControl
                        items={[
                          { id: 'latin', label: t('settings.appearance.numeralsLatin') },
                          { id: 'arab', label: t('settings.appearance.numeralsArab') },
                        ]}
                        value={displayNumerals}
                        onChange={(id) => setUserKey('numerals', id as Appearance['numerals'])}
                      />
                    </div>
                  </div>
                </>
              ) : null}

              <InfoRow
                label={t('settings.appearance.dateFormat')}
                value="JJ/MM/AAAA"
                fixedLabel={t('settings.appearance.fixed')}
              />
              <InfoRow
                label={t('settings.appearance.timeFormat')}
                value="24 h"
                fixedLabel={t('settings.appearance.fixed')}
              />
            </div>
          </SettingsSection>

          <div className="flex justify-end pt-2">
            <Button variant="secondary" type="button" onClick={resetPersonal}>
              {t('settings.appearance.reset')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function ThemeCards({
  value,
  onChange,
  t,
}: {
  value: AppearanceTheme
  onChange: (v: AppearanceTheme) => void
  t: (key: Parameters<ReturnType<typeof useI18n>['t']>[0]) => string
}) {
  const options: { value: AppearanceTheme; label: string; preview: 'light' | 'dark' | 'system' }[] = [
    { value: 'light', label: t('settings.appearance.themeLight'), preview: 'light' },
    { value: 'dark', label: t('settings.appearance.themeDark'), preview: 'dark' },
    { value: 'system', label: t('settings.appearance.themeSystem'), preview: 'system' },
  ]
  return (
    <PrefCards columns={3}>
      {options.map((opt) => {
        const selected = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            className={cardSelected(selected)}
            onClick={() => onChange(opt.value)}
          >
            <SelectionCheck selected={selected} />
            <ThemePreview mode={opt.preview} />
            <span className="mt-2.5 text-[13px] font-medium text-neutral-900 dark:text-neutral-50">
              {opt.label}
            </span>
          </button>
        )
      })}
    </PrefCards>
  )
}

function TextSizeCards({
  value,
  onChange,
  t,
}: {
  value: 'normal' | 'large'
  onChange: (v: 'normal' | 'large') => void
  t: (key: Parameters<ReturnType<typeof useI18n>['t']>[0]) => string
}) {
  const options: { value: 'normal' | 'large'; label: string; sizeClass: string }[] = [
    { value: 'normal', label: t('settings.appearance.textNormal'), sizeClass: 'text-[20px]' },
    { value: 'large', label: t('settings.appearance.textLarge'), sizeClass: 'text-[28px]' },
  ]
  return (
    <PrefCards columns={2}>
      {options.map((opt) => {
        const selected = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            className={cn(cardSelected(selected), 'min-h-[88px] items-center justify-center')}
            onClick={() => onChange(opt.value)}
          >
            <SelectionCheck selected={selected} />
            <span
              className={cn(
                'font-semibold leading-none text-neutral-900 dark:text-neutral-50',
                opt.sizeClass,
              )}
            >
              Aa
            </span>
            <span className="mt-2 text-[13px] font-medium text-neutral-700 dark:text-neutral-200">
              {opt.label}
            </span>
          </button>
        )
      })}
    </PrefCards>
  )
}

function DensityCards({
  value,
  onChange,
  t,
}: {
  value: 'compact' | 'comfortable'
  onChange: (v: 'compact' | 'comfortable') => void
  t: (key: Parameters<ReturnType<typeof useI18n>['t']>[0]) => string
}) {
  const options: { value: 'compact' | 'comfortable'; label: string }[] = [
    { value: 'compact', label: t('settings.appearance.densityCompact') },
    { value: 'comfortable', label: t('settings.appearance.densityComfortable') },
  ]
  return (
    <PrefCards columns={2}>
      {options.map((opt) => {
        const selected = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            className={cardSelected(selected)}
            onClick={() => onChange(opt.value)}
          >
            <SelectionCheck selected={selected} />
            <DensityPreview density={opt.value} />
            <span className="mt-2.5 text-[13px] font-medium text-neutral-900 dark:text-neutral-50">
              {opt.label}
            </span>
          </button>
        )
      })}
    </PrefCards>
  )
}
