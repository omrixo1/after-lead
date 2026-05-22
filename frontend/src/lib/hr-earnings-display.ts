import type { HrTaskEventType } from '@/lib/hr-earnings-api'

export const HR_TASK_EVENT_OPTIONS: { value: HrTaskEventType; label: string }[] = [
  { value: 'ORDER_CREATED', label: 'Commande créée' },
  { value: 'ORDER_CONFIRMED', label: 'Commande confirmée' },
  { value: 'ORDER_PACKED', label: 'Commande emballée' },
  { value: 'ORDER_DELIVERED', label: 'Commande livrée' },
  { value: 'ORDER_SHIPPED', label: 'Commande expédiée' },
  { value: 'ORDER_CANCELLED', label: 'Commande annulée' },
  { value: 'DELIVERY_ATTEMPT_FAILED', label: 'Tentative livraison échouée' },
  { value: 'RETURN_HANDLED', label: 'Retour traité' },
]

export function formatSalaryTnd(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—'
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'TND',
      minimumFractionDigits: 0,
      maximumFractionDigits: 3,
    }).format(value)
  } catch {
    return `${value} TND`
  }
}

export function hrTaskEventLabel(value: HrTaskEventType): string {
  return HR_TASK_EVENT_OPTIONS.find((option) => option.value === value)?.label ?? value
}
