// i18n-ignore-file — job presets are persisted catalogue values.
import { currentAppDateLocale } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'
import type { HrContractType, HrLeaveRequestStatus, HrTaskPayEventType } from '@/lib/hr-types'

/** 1 TND = 1000 millimes. */
/** HR dates always include the year (« 15 juin 2024 », « 3 nov. 1995 »). */
export function formatHrDate(value: string | number | Date | null | undefined): string {
  if (value == null || value === '') return '—'
  let d: Date
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    d = new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)))
  } else {
    d = value instanceof Date ? value : new Date(value)
  }
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(currentAppDateLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** Tunisia mobile: « +216 20 222 222 ». */
export function formatHrPhone(phone: string | null | undefined): string {
  if (!phone) return '—'
  const digits = phone.replace(/\D/g, '')
  const local = digits.startsWith('216') ? digits.slice(3) : digits
  if (local.length === 8) {
    return `+216 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`
  }
  return phone.trim() || '—'
}

export function hrSeniorityMonths(startDate: string, now = new Date()): number {
  const start = /^\d{4}-\d{2}-\d{2}/.test(startDate)
    ? new Date(
        Number(startDate.slice(0, 4)),
        Number(startDate.slice(5, 7)) - 1,
        Number(startDate.slice(8, 10)),
      )
    : new Date(startDate)
  if (Number.isNaN(start.getTime())) return 0
  return Math.max(
    0,
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()),
  )
}

/** « 1 an 11 mois », « 2 ans », « 3 mois » — grammar-aware via i18n keys. */
export function formatHrSeniority(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  startDate: string,
  now = new Date(),
): string {
  const months = hrSeniorityMonths(startDate, now)
  const years = Math.floor(months / 12)
  const rem = months % 12
  if (years <= 0) {
    return t(rem === 1 ? 'hr.employees.seniorityMonthOne' : 'hr.employees.seniorityMonths', {
      months: rem,
    })
  }
  if (rem === 0) {
    return t(years === 1 ? 'hr.employees.seniorityYearOnlyOne' : 'hr.employees.seniorityYearOnly', {
      years,
    })
  }
  return t(
    years === 1 ? 'hr.employees.seniorityYearsOne' : 'hr.employees.seniorityYears',
    { years, months: rem },
  )
}

/** Short badge label for list rows (CIVP not the long legal name). */
export function hrContractShortKey(c: HrContractType): MessageKey {
  if (c === 'CIVP') return 'hr.contract.short.CIVP'
  if (c === 'INTERNSHIP') return 'hr.contract.short.INTERNSHIP'
  return hrContractKey(c)
}

/** Days until endDate; null if open-ended / invalid. */
export function hrDaysUntil(endDate: string | null | undefined, now = new Date()): number | null {
  if (!endDate) return null
  const end = /^\d{4}-\d{2}-\d{2}/.test(endDate)
    ? new Date(
        Number(endDate.slice(0, 4)),
        Number(endDate.slice(5, 7)) - 1,
        Number(endDate.slice(8, 10)),
      )
    : new Date(endDate)
  if (Number.isNaN(end.getTime())) return null
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.ceil((end.getTime() - startOfToday.getTime()) / 86_400_000)
}

export function millimesToLabel(millimes: number) {
  const n = (Number(millimes) || 0) / 1000
  return new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(n)
}

export function parseMillimesInput(raw: string): number | null {
  const t = raw.replace(/\s/g, '').replace(',', '.').replace(/[^\d.-]/g, '')
  if (!t) return null
  const n = Number(t)
  if (!Number.isFinite(n) || n < 0) return null
  return Math.round(n * 1000)
}

export function hrContractKey(c: HrContractType): MessageKey {
  return `hr.contract.${c}` as MessageKey
}

export function hrPayRegimeKey(r: import('@/lib/hr-types').HrPayRegime): MessageKey {
  return `hr.payRegime.${r}` as MessageKey
}

export function hrPaymentModeKey(m: import('@/lib/hr-types').HrPaymentMode): MessageKey {
  return `hr.payroll.mode.${m}` as MessageKey
}

export function hrLeaveStatusKey(s: HrLeaveRequestStatus): MessageKey {
  return `hr.leave.status.${s}` as MessageKey
}

export function hrEventKey(e: HrTaskPayEventType): MessageKey {
  return `hr.event.${e}` as MessageKey
}

export const HR_CONTRACT_OPTIONS: HrContractType[] = [
  'CDI',
  'CDD',
  'INTERNSHIP',
  'FREELANCE',
  'CIVP',
  'KARAMA',
  'OTHER',
]

export const HR_EVENT_OPTIONS: HrTaskPayEventType[] = [
  'ORDER_CREATED',
  'ORDER_CONFIRMED',
  'ORDER_PACKED',
  'ORDER_SHIPPED',
  'ORDER_DELIVERED',
  'ORDER_CANCELLED',
  'DELIVERY_ATTEMPT_FAILED',
  'RETURN_HANDLED',
]

export const HR_JOB_PRESETS = [
  'Agent confirmation',
  'Chef d’équipe confirmation',
  'Préparateur',
  'Livreur',
  'Responsable entrepôt',
  'Comptable e-commerce',
] as const
