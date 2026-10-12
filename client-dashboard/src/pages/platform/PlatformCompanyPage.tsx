import { ImagePlus, MapPin, Percent, Phone } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import {
  getPlatformCompany,
  patchPlatformCompany,
  type PlatformCompany,
  type PlatformCompanyInput,
} from '@/lib/platform-company-api'
import { cn } from '@/lib/utils'

const CURRENCIES = ['TND', 'EUR', 'USD', 'GBP', 'MAD', 'DZD'] as const

const fieldInput =
  'h-8 rounded-lg border border-[#e3e3e3] bg-[#fafafa] px-2.5 text-[13px] font-medium text-[#1a1a1a] shadow-none focus-visible:border-[#1a1a1a] focus-visible:bg-white focus-visible:ring-0 dark:border-white/15 dark:bg-white/5 dark:text-white dark:focus-visible:border-white'

const emptyCompany = (): PlatformCompanyInput => ({
  legalName: '',
  email: '',
  phone: '',
  phone2: '',
  taxId: '',
  vatRate: '',
  currency: 'TND',
  addressLine: '',
  postalCode: '',
  city: '',
  country: '',
  logo: '',
})

function toInput(company: PlatformCompany): PlatformCompanyInput {
  return {
    legalName: company.legalName,
    email: company.email,
    phone: company.phone,
    phone2: company.phone2,
    taxId: company.taxId,
    vatRate: company.vatRate,
    currency: company.currency || 'TND',
    addressLine: company.addressLine,
    postalCode: company.postalCode,
    city: company.city,
    country: company.country,
    logo: company.logo,
  }
}

function readLogo(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('image'))
      return
    }
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read'))
    reader.onload = () => {
      const image = new Image()
      image.onerror = () => reject(new Error('image'))
      image.onload = () => {
        const max = 256
        const scale = Math.min(1, max / Math.max(image.width, image.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) {
          reject(new Error('canvas'))
          return
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/png'))
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

function Card({
  icon,
  title,
  hint,
  children,
}: {
  icon: ReactNode
  title: string
  hint: string
  children: ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#e3e3e3] bg-white dark:border-white/10 dark:bg-transparent">
      <header className="flex items-center gap-3 px-5 py-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#f6f6f7] text-[#303030] dark:bg-white/10 dark:text-white">
          {icon}
        </span>
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold leading-5 text-[#1a1a1a] dark:text-white">{title}</h3>
          <p className="text-[12px] leading-4 text-[#616161] dark:text-white/60">{hint}</p>
        </div>
      </header>
      <div className="border-t border-[#f1f1f1] dark:border-white/10">{children}</div>
    </section>
  )
}

function Row({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-center gap-1 border-t border-[#f6f6f7] px-5 py-3 first:border-t-0 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-6 dark:border-white/5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-[13px] leading-5 text-[#616161] dark:text-white/60">
          {label}
        </label>
      ) : (
        <p className="text-[13px] leading-5 text-[#616161] dark:text-white/60">{label}</p>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function Readout({ value, emptyLabel }: { value: string; emptyLabel: string }) {
  const filled = value.trim().length > 0
  return (
    <p className={cn('truncate text-[13px] leading-5', filled ? 'font-medium text-[#1a1a1a] dark:text-white' : 'text-[#8a8a8a]')}>
      {filled ? value : emptyLabel}
    </p>
  )
}

export function PlatformCompanyPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const fileRef = useRef<HTMLInputElement>(null)
  const [saved, setSaved] = useState<PlatformCompanyInput>(emptyCompany)
  const [draft, setDraft] = useState<PlatformCompanyInput>(emptyCompany)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void getPlatformCompany(token)
      .then((company) => {
        if (cancelled) return
        const next = toInput(company)
        setSaved(next)
        setDraft(next)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : t('settings.company.saveFail'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, t])

  const dirty = (Object.keys(saved) as Array<keyof PlatformCompanyInput>).some((key) => draft[key].trim() !== saved[key].trim())
  const shown = editing ? draft : saved
  const place = [shown.city.trim(), shown.country.trim()].filter(Boolean).join(', ')

  function patch(key: keyof PlatformCompanyInput, value: string) {
    setNotice(null)
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function cancel() {
    setDraft(saved)
    setError(null)
    setNotice(null)
    setEditing(false)
  }

  const blank = loading ? '…' : t('settings.company.empty')
  const addressLines = [saved.addressLine.trim(), [saved.postalCode.trim(), saved.city.trim()].filter(Boolean).join(' '), saved.country.trim()].filter(Boolean)

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col px-8 pb-16 pt-6">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!token || !editing || !dirty) return
          setPending(true)
          setError(null)
          void patchPlatformCompany(token, {
            legalName: draft.legalName.trim(),
            email: draft.email.trim(),
            phone: draft.phone.trim(),
            phone2: draft.phone2.trim(),
            taxId: draft.taxId.trim(),
            vatRate: draft.vatRate.trim().replace(',', '.'),
            currency: draft.currency.trim().toUpperCase() || 'TND',
            addressLine: draft.addressLine.trim(),
            postalCode: draft.postalCode.trim(),
            city: draft.city.trim(),
            country: draft.country.trim(),
            logo: draft.logo.trim(),
          })
            .then((company) => {
              const next = toInput(company)
              setSaved(next)
              setDraft(next)
              setEditing(false)
              setNotice(t('settings.company.updated'))
            })
            .catch((err: unknown) => {
              setError(err instanceof ApiError ? err.message : t('settings.company.saveFail'))
            })
            .finally(() => setPending(false))
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <div className="shrink-0">
              <button
                type="button"
                aria-label={t('settings.company.logo')}
                onClick={() => {
                  if (!editing) {
                    setNotice(null)
                    setEditing(true)
                  }
                  fileRef.current?.click()
                }}
                className="relative flex size-16 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#c9c9c9] bg-[#fafafa] hover:border-[#1a1a1a] dark:border-white/20 dark:bg-white/5 dark:hover:border-white"
              >
                {shown.logo ? (
                  <img src={shown.logo} alt="" className="size-full object-cover" />
                ) : (
                  <span className="flex flex-col items-center gap-0.5 text-[#8a8a8a]">
                    <ImagePlus className="size-4" />
                    <span className="text-[10px] font-semibold leading-3">{t('settings.company.logo')}</span>
                  </span>
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) return
                  void readLogo(file)
                    .then((logo) => patch('logo', logo))
                    .catch(() => setError(t('settings.company.logoInvalid')))
                }}
              />
              {editing && draft.logo ? (
                <button
                  type="button"
                  className="mt-1.5 block w-full text-center text-[12px] font-medium text-[#616161] underline-offset-2 hover:underline"
                  onClick={() => patch('logo', '')}
                >
                  {t('settings.company.removeLogo')}
                </button>
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              {editing ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="company-legalName" className="text-[12px] font-medium leading-4 text-[#616161]">
                      {t('settings.company.legalName')}
                    </label>
                    <Input
                      id="company-legalName"
                      autoComplete="organization"
                      value={draft.legalName}
                      className={cn(fieldInput, 'mt-1.5')}
                      onChange={(event) => patch('legalName', event.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="company-taxId" className="text-[12px] font-medium leading-4 text-[#616161]">
                      {t('settings.company.taxId')}
                    </label>
                    <Input
                      id="company-taxId"
                      value={draft.taxId}
                      placeholder={t('settings.company.placeholder.taxId')}
                      className={cn(fieldInput, 'mt-1.5')}
                      onChange={(event) => patch('taxId', event.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-[15px] font-semibold leading-5 text-[#1a1a1a] dark:text-white">
                      {saved.legalName.trim() || t('settings.nav.company')}
                    </h2>
                    <span className="shrink-0 rounded-md bg-[#f1f1f1] px-1.5 py-0.5 text-[12px] font-semibold leading-4 text-[#303030] dark:bg-white/10 dark:text-white">
                      {saved.currency || 'TND'}
                    </span>
                  </div>
                  {saved.taxId.trim() || place ? (
                    <p className="mt-1 truncate text-[13px] leading-5 text-[#616161] dark:text-white/60">
                      {saved.taxId.trim() || place}
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {notice && !editing ? <p className="text-[13px] text-[#616161] dark:text-white/60">{notice}</p> : null}
            {editing ? (
              <>
                <Button type="button" variant="outline" onClick={cancel} disabled={pending}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={!dirty || pending}>
                  {pending ? t('common.saving') : t('common.save')}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => {
                  setNotice(null)
                  setEditing(true)
                }}
              >
                {t('common.edit')}
              </Button>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3">
          <Card icon={<MapPin className="size-4" />} title={t('settings.company.address')} hint={t('settings.company.hint.address')}>
            {editing ? (
              <>
                <Row label={t('settings.company.address')} htmlFor="company-addressLine">
                  <Input
                    id="company-addressLine"
                    autoComplete="street-address"
                    value={draft.addressLine}
                    placeholder={t('settings.company.addressPlaceholder')}
                    className={fieldInput}
                    onChange={(event) => patch('addressLine', event.target.value)}
                  />
                </Row>
                <Row label={t('settings.company.postalCode')} htmlFor="company-postalCode">
                  <Input
                    id="company-postalCode"
                    autoComplete="postal-code"
                    value={draft.postalCode}
                    placeholder={t('settings.company.placeholder.postal')}
                    className={fieldInput}
                    onChange={(event) => patch('postalCode', event.target.value)}
                  />
                </Row>
                <Row label={t('settings.company.city')} htmlFor="company-city">
                  <Input
                    id="company-city"
                    autoComplete="address-level2"
                    value={draft.city}
                    placeholder={t('settings.company.placeholder.city')}
                    className={fieldInput}
                    onChange={(event) => patch('city', event.target.value)}
                  />
                </Row>
                <Row label={t('settings.company.country')} htmlFor="company-country">
                  <Input
                    id="company-country"
                    autoComplete="country-name"
                    value={draft.country}
                    placeholder={t('settings.company.placeholder.country')}
                    className={fieldInput}
                    onChange={(event) => patch('country', event.target.value)}
                  />
                </Row>
              </>
            ) : (
              <div className="px-5 py-3">
                {addressLines.length > 0 ? (
                  <p className="text-[13px] leading-5 font-medium whitespace-pre-line text-[#1a1a1a] dark:text-white">
                    {addressLines.join('\n')}
                  </p>
                ) : (
                  <p className="text-[13px] leading-5 text-[#8a8a8a]">{blank}</p>
                )}
              </div>
            )}
          </Card>

          <Card icon={<Phone className="size-4" />} title={t('settings.company.section.contact')} hint={t('settings.company.hint.contact')}>
            <Row label={t('settings.company.phone')} htmlFor={editing ? 'company-phone' : undefined}>
              {editing ? (
                <Input
                  id="company-phone"
                  autoComplete="tel"
                  value={draft.phone}
                  placeholder={t('settings.company.placeholder.phone')}
                  className={fieldInput}
                  onChange={(event) => patch('phone', event.target.value)}
                />
              ) : (
                <Readout value={saved.phone} emptyLabel={blank} />
              )}
            </Row>
            <Row label={t('settings.company.phone2')} htmlFor={editing ? 'company-phone2' : undefined}>
              {editing ? (
                <Input
                  id="company-phone2"
                  autoComplete="tel"
                  value={draft.phone2}
                  placeholder={t('settings.company.placeholder.phone')}
                  className={fieldInput}
                  onChange={(event) => patch('phone2', event.target.value)}
                />
              ) : (
                <Readout value={saved.phone2} emptyLabel={blank} />
              )}
            </Row>
            <Row label={t('settings.company.email')} htmlFor={editing ? 'company-email' : undefined}>
              {editing ? (
                <Input
                  id="company-email"
                  type="email"
                  autoComplete="email"
                  value={draft.email}
                  placeholder={t('settings.company.placeholder.email')}
                  className={fieldInput}
                  onChange={(event) => patch('email', event.target.value)}
                />
              ) : (
                <Readout value={saved.email} emptyLabel={blank} />
              )}
            </Row>
          </Card>

          <Card icon={<Percent className="size-4" />} title={t('settings.company.section.tax')} hint={t('settings.company.hint.tax')}>
            <Row label={t('settings.company.vatRate')} htmlFor={editing ? 'company-vatRate' : undefined}>
              {editing ? (
                <div className="relative max-w-[160px]">
                  <Input
                    id="company-vatRate"
                    inputMode="decimal"
                    value={draft.vatRate}
                    placeholder={t('settings.company.placeholder.vat')}
                    className={cn(fieldInput, 'pe-8')}
                    onChange={(event) => patch('vatRate', event.target.value)}
                  />
                  <span className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center text-[13px] font-medium text-[#616161]">%</span>
                </div>
              ) : (
                <Readout value={saved.vatRate.trim() ? `${saved.vatRate.trim()} %` : ''} emptyLabel={blank} />
              )}
            </Row>
            <Row label={t('settings.company.currency')}>
              {editing ? (
                <div className="flex flex-wrap items-center gap-1">
                  {CURRENCIES.map((code) => (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={draft.currency === code}
                      className={cn(
                        'h-8 rounded-lg px-3 text-[13px] leading-5 font-medium transition-colors',
                        draft.currency === code
                          ? 'bg-[#1a1a1a] text-white dark:bg-white dark:text-[#1a1a1a]'
                          : 'bg-[#f6f6f7] text-[#303030] hover:bg-[#ededed] dark:bg-white/10 dark:text-white dark:hover:bg-white/15',
                      )}
                      onClick={() => patch('currency', code)}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="inline-flex h-6 items-center rounded-md bg-[#f1f1f1] px-1.5 text-[12px] font-semibold leading-4 text-[#303030] dark:bg-white/10 dark:text-white">
                  {saved.currency || 'TND'}
                </span>
              )}
            </Row>
          </Card>
        </div>
        {error ? <p className="mt-3 text-[13px] text-destructive">{error}</p> : null}
      </form>
    </section>
  )
}
