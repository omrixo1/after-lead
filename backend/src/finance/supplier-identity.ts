import {
  FinancePaymentMethod,
  FinanceSupplierStatus,
  FinanceSupplierType,
} from '@prisma/client'

/** Loose Tunisian matricule fiscal: 1234567/A/M/000 (separators optional). */
const MF_LOOSE =
  /^(\d{7})\s*[\/\-]?\s*([A-Za-z])\s*[\/\-]?\s*([A-Za-z])\s*[\/\-]?\s*(\d{3})$/

export function normalizeMf(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim()
  if (!s) return null
  const m = MF_LOOSE.exec(s.replace(/\s+/g, ''))
  if (!m) {
    // Store uppercase trimmed even if loose format fails — UI warns; API may reject on create.
    return s.toUpperCase()
  }
  return `${m[1]}/${m[2].toUpperCase()}/${m[3].toUpperCase()}/${m[4]}`
}

export function isValidMf(raw: string | null | undefined): boolean {
  const s = (raw ?? '').trim()
  if (!s) return true
  return MF_LOOSE.test(s.replace(/\s+/g, ''))
}

export function maskRib(rib: string | null | undefined): string | null {
  const s = (rib ?? '').replace(/\s+/g, '')
  if (!s) return null
  if (s.length <= 4) return '••••'
  return `${'•'.repeat(Math.max(4, s.length - 4))}${s.slice(-4)}`
}

export function canSeeFullRib(role: string | null | undefined): boolean {
  return role === 'OWNER' || role === 'TENANT_ADMIN'
}

export type SupplierIdentityInput = {
  type?: FinanceSupplierType | string
  name?: string
  raisonSociale?: string | null
  firstName?: string | null
  lastName?: string | null
  nomCommercial?: string | null
}

export function resolveSupplierDisplayName(input: SupplierIdentityInput): string {
  const commercial = input.nomCommercial?.trim()
  if (commercial) return commercial
  const type = (input.type as FinanceSupplierType) || FinanceSupplierType.SOCIETE
  if (type === FinanceSupplierType.PERSONNE) {
    const person = [input.firstName?.trim(), input.lastName?.trim()].filter(Boolean).join(' ')
    if (person) return person
  } else {
    const rs = input.raisonSociale?.trim()
    if (rs) return rs
  }
  return (input.name ?? '').trim()
}

export const SUPPLIER_ACTIVITIES = [
  'Textile',
  'Cosmétiques',
  'Alimentaire',
  'Électronique',
  'Emballage',
  'Logistique',
  'Services',
  'Autre',
] as const

export const SUPPLIER_PAYMENT_TERMS = [
  'Comptant',
  '15 j',
  '30 j',
  '60 j',
  'custom',
] as const

export function parseSupplierType(v: unknown): FinanceSupplierType {
  if (v === 'PERSONNE') return FinanceSupplierType.PERSONNE
  return FinanceSupplierType.SOCIETE
}

export function parseSupplierStatus(v: unknown): FinanceSupplierStatus | undefined {
  if (v === 'ARCHIVED') return FinanceSupplierStatus.ARCHIVED
  if (v === 'ACTIVE') return FinanceSupplierStatus.ACTIVE
  return undefined
}

export function parsePreferredPaymentMethod(v: unknown): FinancePaymentMethod | null | undefined {
  if (v === undefined) return undefined
  if (v === null || v === '') return null
  const allowed = Object.values(FinancePaymentMethod) as string[]
  if (typeof v === 'string' && allowed.includes(v)) return v as FinancePaymentMethod
  return undefined
}
