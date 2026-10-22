import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@afterlead/ui'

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
import { Switch } from '@/components/ui/switch'
import {
  SettingsDirtyBar,
  SettingsPageHeader,
  SettingsToast,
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
    <SegmentedControl
      items={options.map((opt) => ({ id: opt.value, label: opt.label }))}
      value={value}
      onChange={(id) => onChange(id as V)}
    />
  )
}

/** Carte de groupe compacte : titre court, lignes denses en dessous. */
function GroupCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={cn(sx.card, 'p-4 sm:p-5')}>
      <h2 className={cn(sx.sectionTitle, 'mb-1.5')}>{title}</h2>
      <div>{children}</div>
    </section>
  )
}

/**
 * Ligne de préférence dense : libellé (et aide courte éventuelle) à
 * gauche, contrôle aligné à droite, séparateur fin. Toute la page tient
 * en trois cartes au lieu d’une longue colonne de champs espacés.
 */
function PrefRow({
  label,
  help,
  inheritedLabel,
  children,
}: {
  label: string
  help?: string
  inheritedLabel?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 border-b border-neutral-200 py-2.5 first:pt-1 last:border-b-0 last:pb-0 dark:border-neutral-700/60">
      <div className="min-w-[140px] flex-1">
        <span className={sx.label}>{label}</span>
        {inheritedLabel ? (
          <span className="ms-2 inline-flex rounded-full bg-neutral-100 px-1.5 py-px align-middle text-[10px] font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
            {inheritedLabel}
          </span>
        ) : null}
        {help ? <p className={sx.help}>{help}</p> : null}
      </div>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  )
}

/** Champ empilé pour les cartes étroites (colonne latérale). */
function StackedField({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="border-b border-neutral-200 py-2.5 first:pt-1 last:border-b-0 last:pb-0 dark:border-neutral-700/60">
      <span className={sx.label}>{label}</span>
      <div className="mt-1.5">{children}</div>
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

  const isInherited = (key: keyof PartialAppearance) =>
    userDraft[key] === undefined && wsDraft[key] !== undefined
  const inheritedLabel = (key: keyof PartialAppearance) =>
    isInherited(key) ? t('settings.appearance.inherited') : undefined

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

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-5">
          <GroupCard title={t('settings.appearance.groupDisplay')}>
            <PrefRow
              label={t('settings.appearance.theme')}
              inheritedLabel={inheritedLabel('theme')}
            >
              <Segmented
                value={effective.theme}
                onChange={(v) => setUser('theme', v)}
                options={[
                  { value: 'light', label: t('settings.appearance.themeLight') },
                  { value: 'dark', label: t('settings.appearance.themeDark') },
                  { value: 'system', label: t('settings.appearance.themeSystem') },
                ]}
              />
            </PrefRow>

            <div className="border-b border-neutral-200 py-2.5 dark:border-neutral-700/60">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <div className="min-w-[140px] flex-1">
                  <span className={sx.label}>{t('settings.appearance.accent')}</span>
                  {inheritedLabel('accentColor') ? (
                    <span className="ms-2 inline-flex rounded-full bg-neutral-100 px-1.5 py-px align-middle text-[10px] font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                      {inheritedLabel('accentColor')}
                    </span>
                  ) : null}
                  <p className={sx.help}>
                    {accentCheck
                      ? accentCheck.adjusted
                        ? t('settings.appearance.accentAdjusted', { hex: accentCheck.hex })
                        : t('settings.appearance.accentOk', {
                            ratio: accentCheck.ratio.toFixed(1),
                          })
                      : t('settings.appearance.accentHelp')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setUser('accentColor', null)}
                    className={cn(
                      effective.accentColor === null &&
                        'border-neutral-900 font-medium dark:border-neutral-100',
                    )}
                  >
                    {t('settings.appearance.accentBrand')}
                  </Button>
                  {ACCENT_PRESETS.map((hex) => (
                    <Button
                      key={hex}
                      variant="ghost"
                      size="icon-sm"
                      aria-label={hex}
                      onClick={() => {
                        setCustomHex(hex)
                        setUser('accentColor', hex)
                      }}
                      className={cn(
                        'rounded-full border border-black/10 active:scale-100',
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
              </div>
            </div>

            <PrefRow
              label={t('settings.appearance.font')}
              help={t('settings.appearance.fontHelp')}
              inheritedLabel={inheritedLabel('fontFamily')}
            >
              <Segmented
                value={effective.fontFamily}
                onChange={(v) => setUser('fontFamily', v)}
                options={[
                  { value: 'inter', label: t('settings.appearance.fontInter') },
                  { value: 'system', label: t('settings.appearance.fontSystem') },
                ]}
              />
            </PrefRow>

            <PrefRow
              label={t('settings.appearance.textSize')}
              inheritedLabel={inheritedLabel('textSize')}
            >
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
            </PrefRow>

            <PrefRow
              label={t('settings.appearance.weight')}
              inheritedLabel={inheritedLabel('fontWeight')}
            >
              <Segmented
                value={effective.fontWeight}
                onChange={(v) => setUser('fontWeight', v)}
                options={[
                  { value: 'normal', label: t('settings.appearance.weightNormal') },
                  { value: 'strong', label: t('settings.appearance.weightStrong') },
                ]}
              />
            </PrefRow>
          </GroupCard>

          <GroupCard title={t('settings.appearance.groupInterface')}>
            <PrefRow
              label={t('settings.appearance.density')}
              inheritedLabel={inheritedLabel('density')}
            >
              <Segmented
                value={effective.density}
                onChange={(v) => setUser('density', v)}
                options={[
                  { value: 'compact', label: t('settings.appearance.densityCompact') },
                  { value: 'comfortable', label: t('settings.appearance.densityComfortable') },
                  { value: 'spacious', label: t('settings.appearance.densitySpacious') },
                ]}
              />
            </PrefRow>

            <PrefRow
              label={t('settings.appearance.sidebar')}
              inheritedLabel={inheritedLabel('sidebarWidth')}
            >
              <Segmented
                value={effective.sidebarWidth}
                onChange={(v) => setUser('sidebarWidth', v)}
                options={[
                  { value: 'narrow', label: t('settings.appearance.sidebarNarrow') },
                  { value: 'normal', label: t('settings.appearance.sidebarNormal') },
                  { value: 'wide', label: t('settings.appearance.sidebarWide') },
                ]}
              />
            </PrefRow>

            <PrefRow
              label={t('settings.appearance.sidebarCollapsed')}
              help={t('settings.appearance.sidebarCollapsedHelp')}
              inheritedLabel={inheritedLabel('sidebarCollapsedDefault')}
            >
              <Switch
                checked={effective.sidebarCollapsedDefault}
                onCheckedChange={(v) => setUser('sidebarCollapsedDefault', v)}
                aria-label={t('settings.appearance.sidebarCollapsed')}
              />
            </PrefRow>

            <PrefRow
              label={t('settings.appearance.radius')}
              inheritedLabel={inheritedLabel('radius')}
            >
              <Segmented
                value={effective.radius}
                onChange={(v) => setUser('radius', v)}
                options={[
                  { value: 'square', label: t('settings.appearance.radiusSquare') },
                  { value: 'rounded', label: t('settings.appearance.radiusRounded') },
                  { value: 'large', label: t('settings.appearance.radiusLarge') },
                ]}
              />
            </PrefRow>

            <PrefRow
              label={t('settings.appearance.motion')}
              help={t('settings.appearance.motionHelp')}
              inheritedLabel={inheritedLabel('motion')}
            >
              <Segmented
                value={effective.motion}
                onChange={(v) => setUser('motion', v)}
                options={[
                  { value: 'normal', label: t('settings.appearance.motionNormal') },
                  { value: 'reduced', label: t('settings.appearance.motionReduced') },
                ]}
              />
            </PrefRow>
          </GroupCard>

          <GroupCard title={t('settings.appearance.groupLanguage')}>
            <PrefRow label={t('settings.appearance.language')}>
              <Segmented
                value={effective.locale}
                onChange={(v) => void selectLocale(v)}
                options={[
                  { value: 'fr', label: 'Français' },
                  { value: 'en', label: 'English' },
                  { value: 'ar', label: 'العربية' },
                ]}
              />
            </PrefRow>

            <PrefRow
              label={t('settings.appearance.numerals')}
              inheritedLabel={inheritedLabel('numerals')}
            >
              <Segmented
                value={effective.numerals}
                onChange={(v) => setUser('numerals', v)}
                options={[
                  { value: 'latin', label: t('settings.appearance.numeralsLatin') },
                  { value: 'arab', label: t('settings.appearance.numeralsArab') },
                ]}
              />
            </PrefRow>

            <PrefRow
              label={t('settings.appearance.dateFormat')}
              help={t('settings.appearance.calendarNote')}
            >
              <span className="text-[13px] text-neutral-500 dark:text-neutral-400">
                {'JJ/MM/AAAA'}
              </span>
            </PrefRow>

            <PrefRow label={t('settings.appearance.timeFormat')}>
              <span className="text-[13px] text-neutral-500 dark:text-neutral-400">{'24 h'}</span>
            </PrefRow>
          </GroupCard>

          <div className="flex flex-wrap items-center gap-3 px-1">
            <Button variant="secondary" size="sm" type="button" onClick={reset}>
              {t('settings.appearance.reset')}
            </Button>
            <span className={sx.help}>{t('settings.appearance.resetHelp')}</span>
          </div>
        </div>

        <div className="min-w-0 space-y-5 xl:sticky xl:top-0">
          <section className={cn(sx.card, 'p-4 sm:p-5')}>
            <h2 className={cn(sx.sectionTitle, 'mb-3')}>{t('settings.appearance.preview')}</h2>
            <div className="flex overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
              <div className="w-28 shrink-0 space-y-1 bg-neutral-100 p-2 dark:bg-neutral-800">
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
                  <Button variant="primary" type="button">
                    {t('settings.appearance.previewPrimary')}
                  </Button>
                  <Button variant="secondary" type="button">
                    {t('settings.appearance.previewSecondary')}
                  </Button>
                </div>
              </div>
            </div>
          </section>

          {isAdmin ? (
            <section className={cn(sx.card, 'p-4 sm:p-5')}>
              <h2 className={sx.sectionTitle}>{t('settings.appearance.workspaceTitle')}</h2>
              <p className={sx.sectionDesc}>{t('settings.appearance.workspaceDesc')}</p>
              <div className="mt-1">
                <StackedField label={t('settings.appearance.theme')}>
                  <Segmented
                    value={(wsDraft.theme ?? effective.theme) as Appearance['theme']}
                    onChange={(v) => setWs('theme', v)}
                    options={[
                      { value: 'light', label: t('settings.appearance.themeLight') },
                      { value: 'dark', label: t('settings.appearance.themeDark') },
                      { value: 'system', label: t('settings.appearance.themeSystem') },
                    ]}
                  />
                </StackedField>
                <StackedField label={t('settings.appearance.workspaceAccent')}>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setWs('accentColor', null)}
                        className={cn(
                          !wsDraft.accentColor &&
                            'border-neutral-900 font-medium dark:border-neutral-100',
                        )}
                      >
                        {t('settings.appearance.accentBrand')}
                      </Button>
                      {ACCENT_PRESETS.map((hex) => (
                        <Button
                          key={hex}
                          variant="ghost"
                          size="icon-sm"
                          aria-label={hex}
                          onClick={() => setWs('accentColor', hex)}
                          className={cn(
                            'rounded-full border border-black/10 active:scale-100',
                            wsDraft.accentColor === hex &&
                              'ring-2 ring-neutral-900 ring-offset-2 dark:ring-neutral-100 dark:ring-offset-neutral-900',
                          )}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <p className={sx.help}>{t('settings.appearance.logoNote')}</p>
                  </div>
                </StackedField>
                <StackedField label={t('settings.appearance.density')}>
                  <Segmented
                    value={(wsDraft.density ?? effective.density) as Appearance['density']}
                    onChange={(v) => setWs('density', v)}
                    options={[
                      { value: 'compact', label: t('settings.appearance.densityCompact') },
                      { value: 'comfortable', label: t('settings.appearance.densityComfortable') },
                      { value: 'spacious', label: t('settings.appearance.densitySpacious') },
                    ]}
                  />
                </StackedField>
                <StackedField label={t('settings.appearance.textSize')}>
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
                </StackedField>
              </div>
              <div className="pt-3">
                <Button
                  variant="primary"
                  type="button"
                  disabled={!wsDirty || savingWs}
                  onClick={() => void saveWorkspace()}
                >
                  {t('settings.appearance.workspaceSave')}
                </Button>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  )
}
