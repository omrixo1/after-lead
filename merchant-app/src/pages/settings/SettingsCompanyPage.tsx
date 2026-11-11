import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { Input } from '@/components/ui/input'
import {
  companySenderSummary,
  fetchCompany,
  missingSenderFieldLabels,
  patchCompany,
  type TenantCompany,
} from '@/lib/company-api'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { useI18n } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { APP_LOCALE_OPTIONS } from '@/lib/locale-preferences'
import { docLocale } from '@afterlead/shared'
import { PREPARE_RESUME_KEY, type PrepareResumeState } from '@/pages/orders/prepare-dialog-logic'
import { cn } from '@/lib/utils'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsDirty,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

function emptyCompany(): TenantCompany {
  return {
    legalName: null,
    tradeName: null,
    logo: null,
    taxId: null,
    rne: null,
    phone: null,
    email: null,
    website: null,
    address: null,
    city: null,
    governorate: null,
    postalCode: null,
    vatRate: 19,
    documentLocale: 'fr',
    senderReady: false,
    missingSenderFields: [],
    missingSenderFieldKeys: [],
  }
}

export function SettingsCompanyPage() {
  const { t } = useI18n()
  const govLabel = useGovernorateLabel()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const returnPrepare = searchParams.get('returnPrepare') === '1'
  const { token, user } = useAuth()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const dirtyCtx = useSettingsDirty()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const fileRef = useRef<HTMLInputElement>(null)

  const [draft, setDraft] = useState<TenantCompany | null>(null)
  const [baseline, setBaseline] = useState<TenantCompany | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const dirty = useMemo(() => {
    if (!draft || !baseline) return false
    const keys: Array<keyof TenantCompany> = [
      'legalName',
      'tradeName',
      'logo',
      'taxId',
      'rne',
      'phone',
      'email',
      'website',
      'address',
      'city',
      'governorate',
      'postalCode',
      'vatRate',
      'documentLocale',
    ]
    return keys.some((k) => (draft[k] ?? null) !== (baseline[k] ?? null))
  }, [draft, baseline])

  useUnsavedGuard(dirty && canManage)
  useEffect(() => {
    dirtyCtx?.setDirty(dirty && canManage)
    return () => dirtyCtx?.setDirty(false)
  }, [dirty, canManage, dirtyCtx])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    ;(async () => {
      try {
        setLoading(true)
        const c = await fetchCompany(token)
        if (cancelled) return
        setDraft(c)
        setBaseline(c)
      } catch (e) {
        if (!cancelled) {
          showError(e instanceof Error ? e.message : t('settings.companyPage.loadFail'))
          setDraft(emptyCompany())
          setBaseline(emptyCompany())
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  function resumePreparePath(): string {
    try {
      const raw = sessionStorage.getItem(PREPARE_RESUME_KEY)
      if (!raw) return '/app/orders?status=confirmed&reopenPrepare=1'
      const resume = JSON.parse(raw) as PrepareResumeState
      const base = resume.returnPath?.startsWith('/app/')
        ? resume.returnPath
        : '/app/orders?status=confirmed'
      const url = new URL(base, window.location.origin)
      url.searchParams.set('reopenPrepare', '1')
      return `${url.pathname}${url.search}`
    } catch {
      return '/app/orders?status=confirmed&reopenPrepare=1'
    }
  }

  async function save() {
    if (!token || !draft || !canManage) return
    setSaving(true)
    try {
      const next = await patchCompany(token, {
        legalName: draft.legalName,
        tradeName: draft.tradeName,
        logo: draft.logo,
        taxId: draft.taxId,
        rne: draft.rne,
        phone: draft.phone,
        email: draft.email,
        website: draft.website,
        address: draft.address,
        city: draft.city,
        governorate: draft.governorate,
        postalCode: draft.postalCode,
        vatRate: draft.vatRate,
        documentLocale: draft.documentLocale ?? 'fr',
      })
      setDraft(next)
      setBaseline(next)
      showSuccess(t('settings.company.updated'))
      if (returnPrepare && next.senderReady) {
        navigate(resumePreparePath(), { replace: true })
      }
    } catch (e) {
      showError(e instanceof Error ? e.message : t('settings.company.saveFail'))
    } finally {
      setSaving(false)
    }
  }

  function onLogoFile(file: File | null) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      showError(t('settings.company.logoInvalid'))
      return
    }
    if (file.size > 1_500_000) {
      showError(t('settings.companyPage.logoTooLarge'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null
      setDraft((d) => (d ? { ...d, logo: result } : d))
    }
    reader.readAsDataURL(file)
  }

  if (loading || !draft) return <SettingsPageSkeleton variant="form" sections={5} />

  return (
    <div className={cn(sx.page, 'mx-auto')}>
      {canManage ? (
        <SettingsDirtyBar
          dirty={dirty}
          saving={saving}
          onSave={() => void save()}
          onCancel={() => setDraft(baseline)}
        />
      ) : null}
      <SettingsPageHeader
        title={t('settings.nav.company')}
        description={t('settings.companyPage.desc')}
      />
      {!canManage ? <SettingsReadonlyBanner /> : null}

      {returnPrepare ? (
        <div
          role="status"
          className="mb-5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-[13px] text-sky-950 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100"
        >
          {t('settings.companyPage.returnPrepare')}
        </div>
      ) : null}

      {!draft.senderReady ? (
        <div
          role="status"
          className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
        >
          {t('settings.companyPage.missingForPrint', {
            fields: missingSenderFieldLabels(draft, t, { allWhenEmpty: true }).join(', '),
          })}
        </div>
      ) : null}

      <div className="space-y-5">
        <SettingsSection title={t('settings.companyPage.identity')} description={t('settings.companyPage.identityDesc')}>
          <div className="grid gap-x-3 md:grid-cols-2 xl:grid-cols-3">
            <SettingsField label={t('settings.companyPage.legalName')}>
              <Input
                className={sx.control}
                disabled={!canManage}
                value={draft.legalName ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, legalName: e.target.value || null } : d))
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.companyPage.tradeNameRequired')}>
              <Input
                className={sx.control}
                disabled={!canManage}
                value={draft.tradeName ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, tradeName: e.target.value || null } : d))
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.companyPage.taxId')} className="md:col-span-2 xl:col-span-3">
              <Input
                className={sx.control}
                disabled={!canManage}
                placeholder={t('settings.companyPage.taxIdPlaceholder')}
                value={draft.taxId ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, taxId: e.target.value || null } : d))
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.companyPage.rne')} className="md:col-span-2 xl:col-span-3">
              <Input
                className={sx.control}
                disabled={!canManage}
                value={draft.rne ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, rne: e.target.value || null } : d))
                }
              />
            </SettingsField>
          </div>
          <SettingsField label={t('settings.companyPage.logoOptional')}>
            <div className="flex flex-wrap items-center gap-3">
              {draft.logo ? (
                <img
                  src={draft.logo}
                  alt={t('settings.company.logo')}
                  className="size-14 rounded-lg border border-neutral-200 object-contain dark:border-neutral-700"
                />
              ) : (
                <div className="flex size-14 items-center justify-center rounded-lg border border-dashed border-neutral-300 text-[11px] text-neutral-400 dark:border-neutral-600">
                  {t('settings.companyPage.noLogo')}
                </div>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onLogoFile(e.target.files?.[0] ?? null)}
              />
              {canManage ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={sx.btnSecondary}
                    onClick={() => fileRef.current?.click()}
                  >
                    {t('settings.companyPage.upload')}
                  </button>
                  {draft.logo ? (
                    <button
                      type="button"
                      className={sx.btnSecondary}
                      onClick={() => setDraft((d) => (d ? { ...d, logo: null } : d))}
                    >
                      {t('settings.company.removeLogo')}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </SettingsField>
        </SettingsSection>

        <SettingsSection title={t('settings.company.section.contact')} description={t('settings.companyPage.contactDesc')}>
          <div className="grid gap-x-3 md:grid-cols-2 xl:grid-cols-3">
            <SettingsField label={t('settings.companyPage.phoneRequired')}>
              <Input
                className={sx.control}
                disabled={!canManage}
                inputMode="tel"
                value={draft.phone ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, phone: e.target.value || null } : d))
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.company.email')}>
              <Input
                type="email"
                className={sx.control}
                disabled={!canManage}
                value={draft.email ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, email: e.target.value || null } : d))
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.companyPage.website')} className="md:col-span-2 xl:col-span-3">
              <Input
                className={sx.control}
                disabled={!canManage}
                placeholder="https://"
                value={draft.website ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, website: e.target.value || null } : d))
                }
              />
            </SettingsField>
          </div>
        </SettingsSection>

        <SettingsSection title={t('settings.company.address')} description={t('settings.companyPage.addressDesc')}>
          <div className="grid gap-x-3 md:grid-cols-2 xl:grid-cols-3">
            <SettingsField label={t('settings.companyPage.addressRequired')} className="md:col-span-2 xl:col-span-3">
              <Input
                className={sx.control}
                disabled={!canManage}
                value={draft.address ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, address: e.target.value || null } : d))
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.company.city')}>
              <Input
                className={sx.control}
                disabled={!canManage}
                value={draft.city ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, city: e.target.value || null } : d))
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.company.postalCode')}>
              <Input
                className={sx.control}
                disabled={!canManage}
                value={draft.postalCode ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, postalCode: e.target.value || null } : d))
                }
              />
            </SettingsField>
            <SettingsField label={t('settings.companyPage.governorate')} className="md:col-span-2 xl:col-span-3">
              <select
                className={sx.control}
                disabled={!canManage}
                value={draft.governorate ?? ''}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, governorate: e.target.value || null } : d))
                }
              >
                <option value="">—</option>
                {draft.governorate &&
                !(TN_GOVERNORATES as readonly string[]).includes(draft.governorate) ? (
                  <option value={draft.governorate}>{govLabel(draft.governorate)}</option>
                ) : null}
                {TN_GOVERNORATES.map((g) => (
                  <option key={g} value={g}>
                    {govLabel(g)}
                  </option>
                ))}
              </select>
            </SettingsField>
          </div>
        </SettingsSection>

        <SettingsSection title={t('settings.company.section.tax')} description={t('settings.companyPage.taxDesc')}>
          <div className="grid gap-x-3 md:grid-cols-2 xl:grid-cols-3">
          <SettingsField label={t('settings.companyPage.defaultVat')}>
            <Input
              type="number"
              min={0}
              max={100}
              step={0.01}
              className={sx.control}
              disabled={!canManage}
              value={draft.vatRate ?? 19}
              onChange={(e) =>
                setDraft((d) => (d ? { ...d, vatRate: Number(e.target.value) || 0 } : d))
              }
            />
          </SettingsField>
          </div>
          <p className={sx.help}>
            {t('settings.companyPage.senderPreview', { summary: companySenderSummary(draft) })}
          </p>
        </SettingsSection>

        <SettingsSection title={t('settings.companyPage.documents')} description={t('settings.companyPage.documentsDesc')}>
          <div className="grid gap-x-3 md:grid-cols-2 xl:grid-cols-3">
            <SettingsField label={t('settings.companyPage.documentLocale')}>
              <select
                className={sx.control}
                disabled={!canManage}
                value={draft.documentLocale ?? 'fr'}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, documentLocale: docLocale(e.target.value) } : d))
                }
              >
                {APP_LOCALE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </SettingsField>
          </div>
          <p className={sx.help}>{t('settings.companyPage.documentLocaleHelp')}</p>
        </SettingsSection>
      </div>

      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </div>
  )
}
