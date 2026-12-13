// i18n-ignore-file — job presets are persisted catalogue values.
import type { MessageKey } from '@/lib/i18n'
import type { HrContractType, HrLeaveRequestStatus, HrTaskPayEventType } from '@/lib/hr-types'

/** 1 TND = 1000 millimes. */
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
