import { apiFetch } from '@/lib/api'

export type TenantCompany = {
  legalName: string | null
  tradeName: string | null
  logo: string | null
  taxId: string | null
  rne: string | null
  phone: string | null
  email: string | null
  website: string | null
  address: string | null
  city: string | null
  governorate: string | null
  postalCode: string | null
  vatRate: number
  senderReady: boolean
  missingSenderFields: string[]
}

export function fetchCompany(token: string) {
  return apiFetch<TenantCompany>('/company', { token })
}

export function patchCompany(token: string, body: Partial<TenantCompany>) {
  return apiFetch<TenantCompany>('/company', {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function companySenderSummary(c: TenantCompany | null | undefined): string {
  if (!c) return '—'
  const name = c.tradeName?.trim() || c.legalName?.trim() || '—'
  const phone = c.phone?.trim() || '—'
  const addr = [c.address, c.city, c.governorate].map((x) => x?.trim()).filter(Boolean).join(', ')
  return `${name} · ${phone} · ${addr || '—'}`
}
