import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImageIcon, Loader2, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ApiError } from '@/lib/api'
import {
  createCompany,
  deleteCompany,
  listCompanies,
  updateCompany,
  type Company,
  type CompanyInput,
} from '@/lib/companies-api'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

import { settingsInputClass } from '@/pages/settings/settings-shared'

type Props = { token: string }

type CompanyFormState = {
  name: string
  description: string
  phone: string
  email: string
  taxId: string
  addressLine1: string
  addressLine2: string
  city: string
  zip: string
  province: string
  country: string
}

const emptyForm = (): CompanyFormState => ({
  name: '',
  description: '',
  phone: '',
  email: '',
  taxId: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  zip: '',
  province: 'Tunisie',
  country: 'TN',
})

function companyToForm(c: Company): CompanyFormState {
  return {
    name: c.name,
    description: c.description ?? '',
    phone: c.phone ?? '',
    email: c.email ?? '',
    taxId: c.taxId ?? '',
    addressLine1: c.addressLine1 ?? '',
    addressLine2: c.addressLine2 ?? '',
    city: c.city ?? '',
    zip: c.zip ?? '',
    province: c.province ?? '',
    country: c.country ?? '',
  }
}

function formToPayload(form: CompanyFormState): CompanyInput {
  return {
    name: form.name.trim(),
    description: form.description.trim() || undefined,
    phone: form.phone.trim() || undefined,
    email: form.email.trim() || undefined,
    taxId: form.taxId.trim() || undefined,
    addressLine1: form.addressLine1.trim() || undefined,
    addressLine2: form.addressLine2.trim() || undefined,
    city: form.city.trim() || undefined,
    zip: form.zip.trim() || undefined,
    province: form.province.trim() || undefined,
    country: form.country.trim() || undefined,
  }
}

function Field({
  id,
  label,
  children,
  className,
}: {
  id: string
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label className="text-[11px] font-medium text-[#1F2937] dark:text-foreground" htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  )
}

const inputClass = settingsInputClass

export function CompanySettingsBlock({ token }: Props) {
  const qc = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState<CompanyFormState>(emptyForm)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [clearLogo, setClearLogo] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)

  const companiesQ = useQuery({
    queryKey: ['settings', 'companies'],
    queryFn: () => listCompanies(token),
    enabled: Boolean(token),
  })

  const companies = companiesQ.data ?? []
  const selected = companies.find((c) => c.id === selectedId) ?? companies[0] ?? null

  const logoPreview = useMemo(() => {
    if (logoFile) return URL.createObjectURL(logoFile)
    if (!clearLogo && selected?.logo) return selected.logo
    return null
  }, [logoFile, clearLogo, selected?.logo])

  useEffect(() => {
    if (!logoFile || !logoPreview?.startsWith('blob:')) return
    return () => URL.revokeObjectURL(logoPreview)
  }, [logoFile, logoPreview])

  useEffect(() => {
    if (companies.length === 0) {
      setSelectedId(null)
      setForm(emptyForm())
      return
    }
    if (!selectedId || !companies.some((c) => c.id === selectedId)) {
      setSelectedId(companies[0].id)
    }
  }, [companies, selectedId])

  useEffect(() => {
    if (selected) {
      setForm(companyToForm(selected))
      setLogoFile(null)
      setClearLogo(false)
    }
  }, [selected?.id, selected?.updatedAt])

  const invalidate = () => void qc.invalidateQueries({ queryKey: ['settings', 'companies'] })

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload = formToPayload(form)
      if (!payload.name) throw new Error('Le nom de la société est obligatoire.')
      if (selected) {
        return updateCompany(token, selected.id, payload, {
          logoFile,
          clearLogo,
        })
      }
      return createCompany(token, payload, { logoFile })
    },
    onSuccess: (saved) => {
      setErr(null)
      setOk('Société enregistrée.')
      setSelectedId(saved.id)
      setLogoFile(null)
      setClearLogo(false)
      invalidate()
      window.setTimeout(() => setOk(null), 3000)
    },
    onError: (e) => {
      setOk(null)
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Enregistrement impossible.')
    },
  })

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!selected) return
      await deleteCompany(token, selected.id)
    },
    onSuccess: () => {
      setErr(null)
      setOk('Société supprimée.')
      setSelectedId(null)
      setForm(emptyForm())
      invalidate()
      window.setTimeout(() => setOk(null), 3000)
    },
    onError: (e) => {
      setOk(null)
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Suppression impossible.')
    },
  })

  const patch = (key: keyof CompanyFormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  if (companiesQ.isPending) {
    return <PageLogoLoader variant="inline" className="min-h-[min(28vh,220px)]" />
  }

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">Fiche société</p>
        <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
          Coordonnées utilisées sur les documents (bons de commande, etc.).
        </p>
      </div>

      {err ? (
        <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#7F1D1D]/20 dark:text-[#FCA5A5]">
          {err}
        </p>
      ) : null}
      {ok ? (
        <p className="rounded-lg border border-[#86EFAC] bg-[#F0FDF4] px-3 py-2 text-xs text-[#166534] dark:border-[#166534] dark:bg-[#14532D]/30 dark:text-[#86EFAC]">
          {ok}
        </p>
      ) : null}

      <form
        className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-4 dark:border-border dark:bg-card"
        onSubmit={(e) => {
          e.preventDefault()
          saveMut.mutate()
        }}
      >
        {companies.length > 1 ? (
          <Field id="company-pick" label="Société">
            <Select
              value={selectedId ?? companies[0]?.id ?? ''}
              onValueChange={setSelectedId}
              disabled={saveMut.isPending || deleteMut.isPending}
            >
              <SelectTrigger id="company-pick" className={inputClass}>
                <SelectValue placeholder="Choisir une société" />
              </SelectTrigger>
              <SelectContent>
                {companies.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="company-name" label="Raison sociale *" className="sm:col-span-2">
            <Input
              id="company-name"
              required
              value={form.name}
              onChange={(e) => patch('name', e.target.value)}
              className={inputClass}
              placeholder="Ex. After Lead SARL"
            />
          </Field>
          <Field id="company-tax" label="Matricule fiscal">
            <Input
              id="company-tax"
              value={form.taxId}
              onChange={(e) => patch('taxId', e.target.value)}
              className={cn(inputClass, 'font-mono')}
              placeholder="Ex. 1234567/A/M/000"
            />
          </Field>
          <Field id="company-phone" label="Téléphone">
            <Input
              id="company-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => patch('phone', e.target.value)}
              className={inputClass}
              placeholder="+216 …"
            />
          </Field>
          <Field id="company-email" label="E-mail">
            <Input
              id="company-email"
              type="email"
              value={form.email}
              onChange={(e) => patch('email', e.target.value)}
              className={inputClass}
              placeholder="contact@exemple.tn"
            />
          </Field>
          <Field id="company-logo" label="Logo" className="sm:col-span-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E5E7EB] bg-muted/40 dark:border-border">
                {logoPreview ? (
                  <img
                    src={logoPreview}
                    alt=""
                    className="size-full object-contain"
                  />
                ) : (
                  <ImageIcon className="size-8 text-muted-foreground/60" aria-hidden />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <Input
                  id="company-logo"
                  type="file"
                  accept="image/*"
                  disabled={saveMut.isPending}
                  className="h-10 cursor-pointer rounded-lg text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null
                    setLogoFile(file)
                    if (file) setClearLogo(false)
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  Même principe que les reçus achats. JPEG, PNG ou WebP, 4 Mo max.
                </p>
                {logoPreview && !logoFile ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={saveMut.isPending}
                    onClick={() => setClearLogo(true)}
                  >
                    <X className="size-3.5" aria-hidden />
                    Supprimer le logo
                  </Button>
                ) : null}
                {clearLogo && !logoFile ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    Le logo sera retiré à l&apos;enregistrement.
                  </p>
                ) : null}
              </div>
            </div>
          </Field>
        </div>

        <div>
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">
            Adresse
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="company-addr1" label="Ligne 1" className="sm:col-span-2">
              <Input
                id="company-addr1"
                value={form.addressLine1}
                onChange={(e) => patch('addressLine1', e.target.value)}
                className={inputClass}
                placeholder="Rue, immeuble, étage…"
              />
            </Field>
            <Field id="company-addr2" label="Ligne 2" className="sm:col-span-2">
              <Input
                id="company-addr2"
                value={form.addressLine2}
                onChange={(e) => patch('addressLine2', e.target.value)}
                className={inputClass}
                placeholder="Complément (facultatif)"
              />
            </Field>
            <Field id="company-zip" label="Code postal">
              <Input
                id="company-zip"
                value={form.zip}
                onChange={(e) => patch('zip', e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field id="company-city" label="Ville">
              <Input
                id="company-city"
                value={form.city}
                onChange={(e) => patch('city', e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field id="company-province" label="Gouvernorat / région">
              <Input
                id="company-province"
                value={form.province}
                onChange={(e) => patch('province', e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field id="company-country" label="Pays">
              <Input
                id="company-country"
                value={form.country}
                onChange={(e) => patch('country', e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        <Field id="company-desc" label="Notes / description">
          <textarea
            id="company-desc"
            rows={3}
            value={form.description}
            onChange={(e) => patch('description', e.target.value)}
            className={cn(
              inputClass,
              'min-h-[80px] w-full resize-y bg-card px-2.5 py-2 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30',
            )}
            placeholder="Informations complémentaires (facultatif)"
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-4 dark:border-border">
          {selected ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={deleteMut.isPending || saveMut.isPending}
              onClick={() => {
                if (!window.confirm(`Supprimer la société « ${selected.name} » ?`)) return
                deleteMut.mutate()
              }}
            >
              {deleteMut.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
              Supprimer
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" className={cn(academyPrimarySolidButtonClass)} disabled={saveMut.isPending}>
            {saveMut.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Enregistrement…
              </>
            ) : selected ? (
              'Enregistrer'
            ) : (
              'Créer la société'
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
