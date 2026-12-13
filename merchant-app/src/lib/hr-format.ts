// i18n-ignore-file — job title presets are persisted catalogue values, not chrome.
import type { MessageKey } from '@/lib/i18n'
import type { HrSalaryPaymentType, HrTaskEventType } from '@/lib/hr-types'

export function formatHrMoney(amount: number) {
  return new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(amount)
}

export function hrPayTypeKey(t: HrSalaryPaymentType): MessageKey {
  return `hr.staff.pay.${t}` as MessageKey
}

export function hrEventKey(e: HrTaskEventType): MessageKey {
  return `hr.event.${e}` as MessageKey
}

export const HR_EVENT_OPTIONS: HrTaskEventType[] = [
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
