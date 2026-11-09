import { apiFetch } from '@/lib/api'

export type PlatformCompany = {
  id: string
  legalName: string
  email: string
  phone: string
  phone2: string
  taxId: string
  vatRate: string
  currency: string
  addressLine: string
  postalCode: string
  city: string
  country: string
  logo: string
  updatedAt: string
}

export type PlatformCompanyInput = Omit<PlatformCompany, 'id' | 'updatedAt'>

export function getPlatformCompany(token: string) {
  return apiFetch<PlatformCompany>('/platform/company', { token })
}

export function patchPlatformCompany(token: string, body: PlatformCompanyInput) {
  return apiFetch<PlatformCompany>('/platform/company', {
    method: 'PATCH',
    body: JSON.stringify(body),
    token,
  })
}
