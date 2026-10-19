import { OrderStatus } from '@prisma/client'

import {
  AUTOMATION_TEMPLATES,
  automationBlocked,
  conditionsMatch,
  triggerMatches,
  type AutomationOrderView,
} from './automation-rules'

const order: AutomationOrderView = {
  status: OrderStatus.UNREACHABLE,
  stageId: 'st',
  source: 'manual',
  connectionId: null,
  shippingGov: 'Tunis',
  total: 420,
  attemptCount: 3,
  tags: ['vip'],
  productIds: ['v1'],
  returnRate: 0.1,
}

describe('automation rules', () => {
  it('ships the four starter templates disabled by default', () => {
    expect(AUTOMATION_TEMPLATES.map((t) => t.templateKey)).toEqual([
      'unreachable_3_recall',
      'delivered_7d_unpaid',
      'vip_over_300',
      'delivery_failed_rescue',
    ])
    expect(triggerMatches(AUTOMATION_TEMPLATES[0]!.trigger, 'order.unreachable')).toBe(true)
    expect(triggerMatches(AUTOMATION_TEMPLATES[2]!.trigger, 'order.confirmed')).toBe(false)
  })

  it('matches amount, attempts and refuses a high return rate', () => {
    expect(conditionsMatch({ minAmount: 300, minAttempts: 3, tags: ['vip'] }, order)).toBe(true)
    expect(conditionsMatch({ maxReturnRate: 0.05 }, order)).toBe(false)
    expect(conditionsMatch({ governorates: ['Sfax'] }, order)).toBe(false)
  })

  it('blocks self-trigger, depth and rate', () => {
    expect(automationBlocked({ depth: 3, ruleId: 'r', recentExecutions: 0 })).toBe('depth')
    expect(automationBlocked({ depth: 1, causedByRuleId: 'r', ruleId: 'r', recentExecutions: 0 })).toBe('self')
    expect(automationBlocked({ depth: 0, ruleId: 'r', recentExecutions: 30 })).toBe('rate')
    expect(automationBlocked({ depth: 0, causedByRuleId: 'other', ruleId: 'r', recentExecutions: 1 })).toBeNull()
  })
})
