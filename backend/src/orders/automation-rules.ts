import type { OrderStatus } from '@prisma/client'

export const AUTOMATION_MAX_DEPTH = 3
export const AUTOMATION_RATE_PER_HOUR = 30

export type AutomationTrigger =
  | { type: 'event'; event: string }
  | { type: 'dwell'; status?: OrderStatus; stageId?: string; hours: number }

export type AutomationConditions = {
  statuses?: OrderStatus[]
  stageIds?: string[]
  sources?: string[]
  governorates?: string[]
  minAmount?: number
  maxAmount?: number
  minAttempts?: number
  productIds?: string[]
  tags?: string[]
  maxReturnRate?: number
  fromHour?: number
  toHour?: number
}

export type AutomationAction =
  | { type: 'move_stage'; stageId?: string; stageName?: string }
  | { type: 'transition'; status: OrderStatus; reason?: string }
  | { type: 'assign_team'; teamId?: string; teamName?: string }
  | { type: 'assign_user'; userId: string }
  | { type: 'add_tag'; tag: string }
  | { type: 'remove_tag'; tag: string }
  | { type: 'schedule_callback'; hours: number }
  | { type: 'notify'; title: string; body: string; teamName?: string }

export type AutomationOrderView = {
  status: OrderStatus
  stageId: string | null
  source: string
  connectionId: string | null
  shippingGov: string | null
  total: number
  attemptCount: number
  tags: string[]
  productIds: string[]
  returnRate: number | null
}

export const AUTOMATION_TEMPLATES: Array<{
  templateKey: string
  name: string
  trigger: AutomationTrigger
  conditions: AutomationConditions
  actions: AutomationAction[]
}> = [
  {
    templateKey: 'unreachable_3_recall',
    name: 'Injoignable 3 fois → étape Rappel demain',
    trigger: { type: 'event', event: 'order.unreachable' },
    conditions: { minAttempts: 3 },
    actions: [{ type: 'move_stage', stageName: 'Rappel demain' }],
  },
  {
    templateKey: 'delivered_7d_unpaid',
    name: 'Livrée depuis 7 j sans paiement → alerte',
    trigger: { type: 'dwell', status: 'DELIVERED', hours: 168 },
    conditions: { statuses: ['DELIVERED'] },
    actions: [
      {
        type: 'notify',
        title: 'Livrée sans paiement',
        body: 'Une commande livrée est sans paiement depuis 7 jours.',
      },
    ],
  },
  {
    templateKey: 'vip_over_300',
    name: 'Commande > 300 TND → équipe VIP',
    trigger: { type: 'event', event: 'order.created' },
    conditions: { minAmount: 300 },
    actions: [{ type: 'assign_team', teamName: 'VIP' }],
  },
  {
    templateKey: 'delivery_failed_rescue',
    name: 'Échec livraison → file de relance',
    trigger: { type: 'event', event: 'order.delivery_failed' },
    conditions: {},
    actions: [
      {
        type: 'notify',
        title: 'Échec de livraison',
        body: 'La commande passe dans la file de relance.',
        teamName: 'Livraison',
      },
    ],
  },
]

export function triggerMatches(trigger: AutomationTrigger, eventType: string): boolean {
  return trigger.type === 'event' && trigger.event === eventType
}

export function conditionsMatch(
  conditions: AutomationConditions,
  order: AutomationOrderView,
  now = new Date(),
): boolean {
  if (conditions.statuses?.length && !conditions.statuses.includes(order.status)) return false
  if (conditions.stageIds?.length && (!order.stageId || !conditions.stageIds.includes(order.stageId))) {
    return false
  }
  if (conditions.sources?.length) {
    const store = order.connectionId ?? order.source
    if (!conditions.sources.includes(store) && !conditions.sources.includes(order.source)) return false
  }
  if (conditions.governorates?.length && !conditions.governorates.includes(order.shippingGov ?? '')) {
    return false
  }
  if (conditions.minAmount != null && order.total < conditions.minAmount) return false
  if (conditions.maxAmount != null && order.total > conditions.maxAmount) return false
  if (conditions.minAttempts != null && order.attemptCount < conditions.minAttempts) return false
  if (conditions.productIds?.length && !conditions.productIds.some((id) => order.productIds.includes(id))) {
    return false
  }
  if (conditions.tags?.length && !conditions.tags.every((tag) => order.tags.includes(tag))) return false
  if (conditions.maxReturnRate != null) {
    if (order.returnRate == null || order.returnRate > conditions.maxReturnRate) return false
  }
  const hour = now.getUTCHours()
  if (conditions.fromHour != null && conditions.toHour != null) {
    const from = conditions.fromHour
    const to = conditions.toHour
    const inside = from <= to ? hour >= from && hour < to : hour >= from || hour < to
    if (!inside) return false
  }
  return true
}

export function automationBlocked(input: {
  depth: number
  causedByRuleId?: string | null
  ruleId: string
  recentExecutions: number
}): string | null {
  if (input.depth >= AUTOMATION_MAX_DEPTH) return 'depth'
  if (input.causedByRuleId && input.causedByRuleId === input.ruleId) return 'self'
  if (input.recentExecutions >= AUTOMATION_RATE_PER_HOUR) return 'rate'
  return null
}
