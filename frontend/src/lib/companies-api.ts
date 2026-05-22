import { ApiError, NETWORK_ERROR_STATUS, apiFetch } from '@/lib/api'
import { getApiFetchBase } from '@/lib/api-base'

export type Company = {
  id: string
  name: string
  description: string | null
  logo: string | null
  phone: string | null
  email: string | null
  taxId: string | null
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  zip: string | null
  province: string | null
  country: string | null
  ownerId: string
  createdAt: string
  updatedAt: string
}

export type CompanyInput = {
  name: string
  description?: string
  phone?: string
  email?: string
  taxId?: string
  addressLine1?: string
  addressLine2?: string
  city?: string
  zip?: string
  province?: string
  country?: string
}

function appendCompanyFields(fd: FormData, body: CompanyInput) {
  fd.set('name', body.name.trim())
  if (body.description?.trim()) fd.set('description', body.description.trim())
  if (body.phone?.trim()) fd.set('phone', body.phone.trim())
  if (body.email?.trim()) fd.set('email', body.email.trim())
  if (body.taxId?.trim()) fd.set('taxId', body.taxId.trim())
  if (body.addressLine1?.trim()) fd.set('addressLine1', body.addressLine1.trim())
  if (body.addressLine2?.trim()) fd.set('addressLine2', body.addressLine2.trim())
  if (body.city?.trim()) fd.set('city', body.city.trim())
  if (body.zip?.trim()) fd.set('zip', body.zip.trim())
  if (body.province?.trim()) fd.set('province', body.province.trim())
  if (body.country?.trim()) fd.set('country', body.country.trim())
}

async function companyMultipartFetch(
  token: string,
  method: 'POST' | 'PATCH',
  path: string,
  fd: FormData,
): Promise<Company> {
  const base = getApiFetchBase()
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${token}`)
  const apiKey = import.meta.env.VITE_API_KEY as string | undefined
  if (apiKey?.trim()) headers.set('x-api-key', apiKey.trim())

  let res: Response
  try {
    res = await fetch(`${base}${path}`, { method, headers, body: fd })
  } catch (e) {
    const reason = (e as Error).message || 'Erreur réseau'
    throw new ApiError(NETWORK_ERROR_STATUS, reason, undefined)
  }
  const text = await res.text()
  let body: unknown
  try {
    body = text ? (JSON.parse(text) as unknown) : null
  } catch {
    body = text
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof body === 'object' && body && 'message' in body
        ? String((body as { message?: unknown }).message)
        : res.statusText,
      body,
    )
  }
  return body as Company
}

export function listCompanies(token: string) {
  return apiFetch<Company[]>('/companies', { token })
}

export function getCompany(token: string, id: string) {
  return apiFetch<Company>(`/companies/${id}`, { token })
}

export function createCompany(
  token: string,
  body: CompanyInput,
  options?: { logoFile?: File | null },
) {
  const fd = new FormData()
  appendCompanyFields(fd, body)
  if (options?.logoFile) fd.set('logo', options.logoFile)
  return companyMultipartFetch(token, 'POST', '/companies', fd)
}

export function updateCompany(
  token: string,
  id: string,
  body: Partial<CompanyInput>,
  options?: { logoFile?: File | null; clearLogo?: boolean },
) {
  const fd = new FormData()
  if (body.name !== undefined) fd.set('name', body.name.trim())
  if (body.description !== undefined) fd.set('description', body.description.trim())
  if (body.phone !== undefined) fd.set('phone', body.phone.trim())
  if (body.email !== undefined) fd.set('email', body.email.trim())
  if (body.taxId !== undefined) fd.set('taxId', body.taxId.trim())
  if (body.addressLine1 !== undefined) fd.set('addressLine1', body.addressLine1.trim())
  if (body.addressLine2 !== undefined) fd.set('addressLine2', body.addressLine2.trim())
  if (body.city !== undefined) fd.set('city', body.city.trim())
  if (body.zip !== undefined) fd.set('zip', body.zip.trim())
  if (body.province !== undefined) fd.set('province', body.province.trim())
  if (body.country !== undefined) fd.set('country', body.country.trim())
  if (options?.logoFile) fd.set('logo', options.logoFile)
  if (options?.clearLogo) fd.set('clearLogo', 'true')
  return companyMultipartFetch(token, 'PATCH', `/companies/${encodeURIComponent(id)}`, fd)
}

export function deleteCompany(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/companies/${id}`, { method: 'DELETE', token })
}
