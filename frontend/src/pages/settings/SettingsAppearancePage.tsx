import { useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  ACCENT_PRESETS,
  applyAppearance,
  ensureAccentContrast,
  mergeAppearance,
  persistAppearanceCache,
  sanitizeAppearance,
  type Appearance,
  type PartialAppearance,
} from '@/lib/appearance'
import { useI18n, setAppLocale } from '@/lib/i18n'
import { persistUserLocale, type AppLocale } from '@/lib/locale-preferences'
import {
  getPreferences,
  getWorkspaceAppearance,
  patchPreferences,
  patchWorkspaceAppearance,
} from '@/lib/me-api'
import { cn } from '@/lib/utils'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageHeader,
  SettingsSection,
  SettingsToast,
  SettingsToggleRow,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

type Option<V extends string> = { value: V; label: string }

function Segmented<V extends string>({
  value,
  options,
  onChange,
}: {
  value: V
  options: Option<V>[]
  onChange: (v: V) => void
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={cn(
            'rounded-md px-2.5 py-1.5 text-[13px] leading-4 text-neutral-600 transition-colors dark:text-neutral-300',
            value === opt.value &&
              'bg-white font-medium text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-neutral-50',
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function SettingsAppearancePage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const isAdmin =
    user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'

  const [loading, setLoading] = useState(true)
  const [savedUser, setSavedUser] = useState<PartialAppearance>({})
  const [savedWorkspace, setSavedWorkspace] = useState<PartialAppearance>({})
  const [userDraft, setUserDraft] = useState<PartialAppearance>({})
  const [wsDraft, setWsDraft] = useState<PartialAppearance>({})
  const [customHex, setCustomHex] = useState('')
  const [saving, setSaving] = useState(false)
  const [savingWs, setSavingWs] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const effective: Appearance = useMemo(
    () => mergeAppearance(wsDraft, userDraft),
    [wsDraft, userDraft],
  )
  const accentCheck = effective.accentColor
    ? ensureAccentContrast(effective.accentColor)
    : null
  const dirty = !same(sanitizeAppearance(userDraft), sanitizeAppearance(savedUser))
  const wsDirty =
    isAdmin && !same(sanitizeAppearance(wsDraft), sanitizeAppearance(savedWorkspace))

  useUnsavedGuard(dirty || wsDirty)

  // Quitter sans enregistrer rétablit l’apparence enregistrée.
  const savedRef = useRef({ user: savedUser, workspace: savedWorkspace })
  useEffect(() => {
    savedRef.current = { user: savedUser, workspace: savedWorkspace }
  }, [savedUser, savedWorkspace])
  useEffect(
    () => () => {
      applyAppearance(mergeAppearance(savedRef.current.workspace, savedRef.current.user))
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
        const us = sanitizeAppearance(prefs.appearance)
        if (prefs.locale === 'fr' || prefs.locale === 'en' || prefs.locale === 'ar') {
          us.locale = prefs.locale
        }
        setSavedWorkspace(ws)
        setWsDraft(ws)
        setSavedUser(us)
        setUserDraft(us)
        if (us.accentColor) setCustomHex(us.accentColor)
        persistAppearanceCache({ workspace: ws, user: us })
        applyAppearance(mergeAppearance(ws, us))
      } catch {
        if (!cancelled) setError(t('common.error'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  function setUser<K extends keyof PartialAppearance>(key: K, value: PartialAppearance[K]) {
    const next = { ...userDraft, [key]: value }
    setUserDraft(next)
    applyAppearance(mergeAppearance(wsDraft, next))
  }

  function setWs<K extends keyof PartialAppearance>(key: K, value: PartialAppearance[K]) {
    const next = { ...wsDraft, [key]: value }
    setWsDraft(next)
    applyAppearance(mergeAppearance(next, userDraft))
  }

  async function selectLocale(locale: AppLocale) {
    if (!token || locale === effective.locale) return
    setUser('locale', locale)
    setAppLocale(locale)
    try {
      await persistUserLocale(token, locale)
      const next = { ...userDraft, locale }
      setSavedUser(next)
      setUserDraft(next)
      persistAppearanceCache({ workspace: savedWorkspace, user: next })
      applyAppearance(mergeAppearance(wsDraft, next))
    } catch {
      showError(t('common.error'))
    }
  }

  async function save() {
    if (!token) return
    setSaving(true)
    setError(null)
    try {
      const clean = sanitizeAppearance(userDraft)
      // L’accent enregistré est la version garantie AA.
      if (clean.accentColor) {
        clean.accentColor = ensureAccentContrast(clean.accentColor).hex
      }
      const next = await patchPreferences(token, {
        appearance: clean as Record<string, unknown>,
      })
      const saved = sanitizeAppearance(next.appearance)
      if (next.locale === 'fr' || next.locale === 'en' || next.locale === 'ar') {
        saved.locale = next.locale
      }
      setSavedUser(saved)
      setUserDraft(saved)
      persistAppearanceCache({ workspace: savedWorkspace, user: saved })
      applyAppearance(mergeAppearance(savedWorkspace, saved))
      showSuccess(t('settings.appearance.saved'))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setSaving(false)
    }
  }

  function cancel() {
    setUserDraft(savedUser)
    setError(null)
    applyAppearance(mergeAppearance(wsDraft, savedUser))
  }

  function reset() {
    const next: PartialAppearance = { locale: effective.locale }
    setUserDraft(next)
    applyAppearance(mergeAppearance(wsDraft, next))
  }

  async function saveWorkspace() {
    if (!token) return
    setSavingWs(true)
    try {
      const clean = sanitizeAppearance(wsDraft)
      if (clean.accentColor) {
        clean.accentColor = ensureAccentContrast(clean.accentColor).hex
      }
      const res = await patchWorkspaceAppearance(token, clean as Record<string, unknown>)
      const saved = sanitizeAppearance(res.appearance)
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

  const inherited = (key: keyof PartialAppearance) =>
    userDraft[key] === undefined && wsDraft[key] !== undefined ? (
      <p className={sx.help}>{t('settings.appearance.inherited')}</p>
    ) : null

  if (loading) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader
          title={t('settings.appearance.title')}
          description={t('settings.appearance.desc')}
        />
        <p className={sx.pageDesc}>{t('common.loading')}</p>
      </div>
    )
  }

  return (
    <div className={sx.page}>
      <SettingsToast
        message={toast?.message ?? ''}
        tone={toast?.tone}
        onDismiss={dismiss}
      />
      <SettingsDirtyBar
        dirty={dirty}
        saving={saving}
        onCancel={cancel}
        onSave={() => void save()}
        error={error}
      />
      <SettingsPageHeader
        title={t('settings.appearance.title')}
        description={t('settings.appearance.desc')}
      />

      <div className="space-y-5">
        <SettingsSection
          title={t('settings.appearance.personalTitle')}
          description={t('settings.appearance.personalDesc')}
        >
          <SettingsField label={t('settings.appearance.theme')}>
            <Segmented
              value={effective.theme}
              onChange={(v) => setUser('theme', v)}
              options={[
                { value: 'light', label: t('settings.appearance.themeLight') },
                { value: 'dark', label: t('settings.appearance.themeDark') },
                { value: 'system', label: t('settings.appearance.themeSystem') },
              ]}
            />
            {inherited('theme')}
          </SettingsField>

          <SettingsField
            label={t('settings.appearance.accent')}
            help={t('settings.appearance.accentHelp')}
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUser('accentColor', null)}
                  className={cn(
                    'inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px]',
                    effective.accentColor === null
                      ? 'border-neutral-900 font-medium dark:border-neutral-100'
                      : 'border-neutral-300 dark:border-neutral-600',
                  )}
                >
                  {t('settings.appearance.accentBrand')}
                </button>
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    onClick={() => {
                      setCustomHex(hex)
                      setUser('accentColor', hex)
                    }}
                    className={cn(
                      'size-8 rounded-full border border-black/10',
                      effective.accentColor === hex &&
                        'ring-2 ring-neutral-900 ring-offset-2 dark:ring-neutral-100 dark:ring-offset-neutral-900',
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  type="color"
                  aria-label={t('settings.appearance.accentCustom')}
                  className="h-8 w-10 cursor-pointer rounded-lg border border-neutral-300 bg-white p-0.5 dark:border-neutral-600 dark:bg-neutral-900"
                  value={/^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : '#fc5a31'}
                  onChange={(e) => {
                    setCustomHex(e.target.value)
                    setUser('accentColor', e.target.value)
                  }}
                />
                <input
                  className={cn(sx.control, 'w-28')}
                  value={customHex}
                  placeholder={'#fc5a31'}
                  onChange={(e) => {
                    setCustomHex(e.target.value)
                    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
                      setUser('accentColor', e.target.value.toLowerCase())
                    }
                  }}
                />
              </div>
              {accentCheck ? (
                <p className={sx.help}>
                  {accentCheck.adjusted
                    ? t('settings.appearance.accentAdjusted', { hex: accentCheck.hex })
                    : t('settings.appearance.accentOk', {
                        ratio: accentCheck.ratio.toFixed(1),
                      })}
                </p>
              ) : null}
            </div>
          </SettingsField>

          <SettingsField
            label={t('settings.appearance.font')}
            help={t('settings.appearance.fontHelp')}
          >
            <Segmented
              value={effective.fontFamily}
              onChange={(v) => setUser('fontFamily', v)}
              options={[
                { value: 'inter', label: t('settings.appearance.fontInter') },
                { value: 'system', label: t('settings.appearance.fontSystem') },
              ]}
            />
            {inherited('fontFamily')}
          </SettingsField>

          <SettingsField label={t('settings.appearance.textSize')}>
            <Segmented
              value={effective.textSize}
              onChange={(v) => setUser('textSize', v)}
              options={[
                { value: 'small', label: t('settings.appearance.textSmall') },
                { value: 'normal', label: t('settings.appearance.textNormal') },
                { value: 'large', label: t('settings.appearance.textLarge') },
                { value: 'xlarge', label: t('settings.appearance.textXlarge') },
              ]}
            />
            {inherited('textSize')}
          </SettingsField>

          <SettingsField label={t('settings.appearance.weight')}>
            <Segmented
              value={effective.fontWeight}
              onChange={(v) => setUser('fontWeight', v)}
              options={[
                { value: 'normal', label: t('settings.appearance.weightNormal') },
                { value: 'strong', label: t('settings.appearance.weightStrong') },
              ]}
            />
            {inherited('fontWeight')}
          </SettingsField>

          <SettingsField label={t('settings.appearance.density')}>
            <Segmented
              value={effective.density}
              onChange={(v) => setUser('density', v)}
              options={[
                { value: 'compact', label: t('settings.appearance.densityCompact') },
                { value: 'comfortable', label: t('settings.appearance.densityComfortable') },
                { value: 'spacious', label: t('settings.appearance.densitySpacious') },
              ]}
            />
            {inherited('density')}
          </SettingsField>

          <SettingsField label={t('settings.appearance.sidebar')}>
            <Segmented
              value={effective.sidebarWidth}
              onChange={(v) => setUser('sidebarWidth', v)}
              options={[
                { value: 'narrow', label: t('settings.appearance.sidebarNarrow') },
                { value: 'normal', label: t('settings.appearance.sidebarNormal') },
                { value: 'wide', label: t('settings.appearance.sidebarWide') },
              ]}
            />
            {inherited('sidebarWidth')}
          </SettingsField>

          <SettingsToggleRow
            label={t('settings.appearance.sidebarCollapsed')}
            help={t('settings.appearance.sidebarCollapsedHelp')}
            checked={effective.sidebarCollapsedDefault}
            onCheckedChange={(v) => setUser('sidebarCollapsedDefault', v)}
          />

          <SettingsField label={t('settings.appearance.radius')}>
            <Segmented
              value={effective.radius}
              onChange={(v) => setUser('radius', v)}
              options={[
                { value: 'square', label: t('settings.appearance.radiusSquare') },
                { value: 'rounded', label: t('settings.appearance.radiusRounded') },
                { value: 'large', label: t('settings.appearance.radiusLarge') },
              ]}
            />
            {inherited('radius')}
          </SettingsField>

          <SettingsField
            label={t('settings.appearance.motion')}
            help={t('settings.appearance.motionHelp')}
          >
            <Segmented
              value={effective.motion}
              onChange={(v) => setUser('motion', v)}
              options={[
                { value: 'normal', label: t('settings.appearance.motionNormal') },
                { value: 'reduced', label: t('settings.appearance.motionReduced') },
              ]}
            />
            {inherited('motion')}
          </SettingsField>

          <SettingsField label={t('settings.appearance.language')}>
            <Segmented
              value={effective.locale}
              onChange={(v) => void selectLocale(v)}
              options={[
                { value: 'fr', label: 'Français' },
                { value: 'en', label: 'English' },
                { value: 'ar', label: 'العربية' },
              ]}
            />
          </SettingsField>

          <SettingsField label={t('settings.appearance.numerals')}>
            <Segmented
              value={effective.numerals}
              onChange={(v) => setUser('numerals', v)}
              options={[
                { value: 'latin', label: t('settings.appearance.numeralsLatin') },
                { value: 'arab', label: t('settings.appearance.numeralsArab') },
              ]}
            />
            {inherited('numerals')}
          </SettingsField>

          <SettingsField
            label={t('settings.appearance.dateFormat')}
            help={t('settings.appearance.calendarNote')}
          >
            <div className="text-sm text-neutral-700 dark:text-neutral-200">{'JJ/MM/AAAA'}</div>
          </SettingsField>

          <SettingsField label={t('settings.appearance.timeFormat')}>
            <div className="text-sm text-neutral-700 dark:text-neutral-200">{'24 h'}</div>
          </SettingsField>

          <div className="flex items-center gap-3 pt-2">
            <button type="button" className={sx.btnSecondary} onClick={reset}>
              {t('settings.appearance.reset')}
            </button>
            <span className={sx.help}>{t('settings.appearance.resetHelp')}</span>
          </div>
        </SettingsSection>

        <SettingsSection
          title={t('settings.appearance.preview')}
          description={t('settings.appearance.previewDesc')}
        >
          <div className="flex overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
            <div className="w-32 shrink-0 space-y-1 bg-neutral-100 p-2 dark:bg-neutral-800">
              <p className="px-2 py-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                {t('settings.appearance.previewSidebar')}
              </p>
              <p className="rounded-md px-2 py-1.5 text-sm text-neutral-600 dark:text-neutral-300">
                {t('settings.appearance.previewHome')}
              </p>
              <p className="rounded-md bg-primary px-2 py-1.5 text-sm font-medium text-primary-foreground">
                {t('settings.appearance.previewOrders')}
              </p>
              <p className="rounded-md px-2 py-1.5 text-sm text-neutral-600 dark:text-neutral-300">
                {t('settings.appearance.previewProducts')}
              </p>
            </div>
            <div className="min-w-0 flex-1 space-y-3 p-3">
              <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-2 dark:border-neutral-700">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{t('settings.appearance.previewOrder')}</p>
                  <p className="truncate text-xs text-neutral-500">{t('settings.appearance.previewCustomer')}</p>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                  {t('settings.appearance.previewConfirmed')}
                </span>
              </div>
              <input
                className={sx.control}
                placeholder={t('settings.appearance.previewField')}
                readOnly
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={sx.btnPrimary}>
                  {t('settings.appearance.previewPrimary')}
                </button>
                <button type="button" className={sx.btnSecondary}>
                  {t('settings.appearance.previewSecondary')}
                </button>
              </div>
            </div>
          </div>
        </SettingsSection>

        {isAdmin ? (
          <SettingsSection
            title={t('settings.appearance.workspaceTitle')}
            description={t('settings.appearance.workspaceDesc')}
          >
            <SettingsField label={t('settings.appearance.theme')}>
              <Segmented
                value={(wsDraft.theme ?? effective.theme) as Appearance['theme']}
                onChange={(v) => setWs('theme', v)}
                options={[
                  { value: 'light', label: t('settings.appearance.themeLight') },
                  { value: 'dark', label: t('settings.appearance.themeDark') },
                  { value: 'system', label: t('settings.appearance.themeSystem') },
                ]}
              />
            </SettingsField>
            <SettingsField label={t('settings.appearance.accent')}>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWs('accentColor', null)}
                  className={cn(
                    'inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px]',
                    !wsDraft.accentColor
                      ? 'border-neutral-900 font-medium dark:border-neutral-100'
                      : 'border-neutral-300 dark:border-neutral-600',
                  )}
                >
                  {t('settings.appearance.accentBrand')}
                </button>
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    onClick={() => setWs('accentColor', hex)}
                    className={cn(
                      'size-8 rounded-full border border-black/10',
                      wsDraft.accentColor === hex &&
                        'ring-2 ring-neutral-900 ring-offset-2 dark:ring-neutral-100 dark:ring-offset-neutral-900',
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <p className={sx.help}>{t('settings.appearance.logoNote')}</p>
            </SettingsField>
            <SettingsField label={t('settings.appearance.density')}>
              <Segmented
                value={(wsDraft.density ?? effective.density) as Appearance['density']}
                onChange={(v) => setWs('density', v)}
                options={[
                  { value: 'compact', label: t('settings.appearance.densityCompact') },
                  { value: 'comfortable', label: t('settings.appearance.densityComfortable') },
                  { value: 'spacious', label: t('settings.appearance.densitySpacious') },
                ]}
              />
            </SettingsField>
            <SettingsField label={t('settings.appearance.textSize')}>
              <Segmented
                value={(wsDraft.textSize ?? effective.textSize) as Appearance['textSize']}
                onChange={(v) => setWs('textSize', v)}
                options={[
                  { value: 'small', label: t('settings.appearance.textSmall') },
                  { value: 'normal', label: t('settings.appearance.textNormal') },
                  { value: 'large', label: t('settings.appearance.textLarge') },
                  { value: 'xlarge', label: t('settings.appearance.textXlarge') },
                ]}
              />
            </SettingsField>
            <div className="pt-2">
              <button
                type="button"
                className={sx.btnPrimary}
                disabled={!wsDirty || savingWs}
                onClick={() => void saveWorkspace()}
              >
                {t('settings.appearance.workspaceSave')}
              </button>
            </div>
          </SettingsSection>
        ) : null}
      </div>
    </div>
  )
}
