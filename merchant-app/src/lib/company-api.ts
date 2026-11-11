import { apiFetch } from '@/lib/api'
import type { MessageKey } from '@/lib/i18n'
import type { DocLocale } from '@afterlead/shared'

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
  /** Language of printed documents (absent on older API = fr). */
  documentLocale?: DocLocale
  senderReady: boolean
  /** FR labels sent for older clients — display `missingSenderFieldKeys` instead. */
  missingSenderFields: string[]
  missingSenderFieldKeys?: SenderField[]
}

export type SenderField = 'tradeName' | 'phone' | 'address'

const SENDER_FIELD_KEYS: Record<SenderField, MessageKey> = {
  tradeName: 'settings.companyPage.field.tradeName',
  phone: 'settings.companyPage.field.phone',
  address: 'settings.companyPage.field.address',
}

/** Translated names of the sender fields still missing for printing (`allWhenEmpty`: every field when none is listed). */
export function missingSenderFieldLabels(
  c: Pick<TenantCompany, 'missingSenderFields' | 'missingSenderFieldKeys'>,
  t: (key: MessageKey) => string,
  opts?: { allWhenEmpty?: boolean },
): string[] {
  const keys = c.missingSenderFieldKeys
  const listed = keys ? keys.map((k) => t(SENDER_FIELD_KEYS[k])) : c.missingSenderFields
  if (listed.length || !opts?.allWhenEmpty) return listed
  return (Object.keys(SENDER_FIELD_KEYS) as SenderField[]).map((k) => t(SENDER_FIELD_KEYS[k]))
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
