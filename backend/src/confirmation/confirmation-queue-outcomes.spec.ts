import { OrderStatus } from '@prisma/client'

import { canTransition } from '../apps/core/order-status'
import { defaultCallOutcomeRules } from './call-outcome-rules'
import {
  isClientRecallOutcome,
  isNoContactOutcome,
  type CallOutcome,
} from './confirmation.types'

/** Plafonds par défaut, lus depuis les lignes de résultats (source unique). */
const DEFAULT_RULES = defaultCallOutcomeRules()
const NO_CONTACT_CAP = DEFAULT_RULES.find((r) => r.outcome === 'no_answer')!
const RECALL_CAP = DEFAULT_RULES.find((r) => r.outcome === 'recall')!

/** Outcomes exposés à la file (hors deprecate postpone → recall). */
const QUEUE_OUTCOMES: CallOutcome[] = [
  'confirmed',
  'recall',
  'hesitant',
  'no_answer',
  'busy',
  'phone_off',
  'cancelled',
  'price_refuse',
  'delivery_refuse',
  'fake_number',
  'wrong_number',
  'duplicate',
  'product_unavailable',
  'out_of_zone',
  'test_order',
  'disqualified',
  'other',
]

const QUEUE_ELIGIBLE: OrderStatus[] = [OrderStatus.PENDING, OrderStatus.POSTPONED]

/**
 * Miroir simplifié de planOutcome pour vérifier que chaque outcome
 * depuis chaque statut file mène à une transition graphe valide.
 */
function plannedNextStatus(args: {
  from: OrderStatus
  outcome: CallOutcome
  attemptCount: number
  recallCount: number
  maxAttempts: number
  maxAttemptsAction: 'cancel' | 'unreachable'
  maxRecalls: number
  maxRecallsAction: 'escalate' | 'cancel'
}): OrderStatus {
  let next: OrderStatus = args.from
  switch (args.outcome) {
    case 'confirmed':
      next = OrderStatus.CONFIRMED
      break
    case 'recall':
    case 'hesitant':
    case 'postpone':
    case 'no_answer':
    case 'busy':
    case 'phone_off':
    case 'other': // default retry behaviour
      next = OrderStatus.POSTPONED
      break
    default:
      next = OrderStatus.CANCELLED
  }
  const nextAttempts = args.attemptCount + (isNoContactOutcome(args.outcome) ? 1 : 0)
  const nextRecalls = args.recallCount + (isClientRecallOutcome(args.outcome) ? 1 : 0)
  if (
    isNoContactOutcome(args.outcome) &&
    next !== OrderStatus.CANCELLED &&
    nextAttempts >= args.maxAttempts
  ) {
    next =
      args.maxAttemptsAction === 'cancel' ? OrderStatus.CANCELLED : OrderStatus.UNREACHABLE
  }
  if (
    isClientRecallOutcome(args.outcome) &&
    next !== OrderStatus.CANCELLED &&
    next !== OrderStatus.UNREACHABLE &&
    nextRecalls >= args.maxRecalls
  ) {
    next =
      args.maxRecallsAction === 'cancel' ? OrderStatus.CANCELLED : OrderStatus.POSTPONED
  }
  return next
}

describe('confirmation queue outcomes × statuses', () => {
  it('every queue outcome from PENDING/POSTPONED yields a legal transition (or same status)', () => {
    for (const from of QUEUE_ELIGIBLE) {
      for (const outcome of QUEUE_OUTCOMES) {
        const to = plannedNextStatus({
          from,
          outcome,
          attemptCount: 0,
          recallCount: 0,
          maxAttempts: NO_CONTACT_CAP.maxAttempts,
          maxAttemptsAction:
            NO_CONTACT_CAP.failureStatus === 'CANCELLED' ? 'cancel' : 'unreachable',
          maxRecalls: RECALL_CAP.maxAttempts,
          maxRecallsAction:
            RECALL_CAP.failureStatus === 'CANCELLED' ? 'cancel' : 'escalate',
        })
        if (to === from) continue
        expect(canTransition(from, to)).toBe(true)
      }
    }
  })

  it('POSTPONED → UNREACHABLE at no-contact ceiling', () => {
    const to = plannedNextStatus({
      from: OrderStatus.POSTPONED,
      outcome: 'no_answer',
      attemptCount: 4,
      recallCount: 0,
      maxAttempts: 5,
      maxAttemptsAction: 'unreachable',
      maxRecalls: 5,
      maxRecallsAction: 'escalate',
    })
    expect(to).toBe(OrderStatus.UNREACHABLE)
    expect(canTransition(OrderStatus.POSTPONED, OrderStatus.UNREACHABLE)).toBe(true)
  })

  it('recall does not count as no-contact; stays POSTPONED under attempt ceiling', () => {
    expect(isNoContactOutcome('recall')).toBe(false)
    expect(isClientRecallOutcome('recall')).toBe(true)
    const to = plannedNextStatus({
      from: OrderStatus.POSTPONED,
      outcome: 'recall',
      attemptCount: 4,
      recallCount: 1,
      maxAttempts: 5,
      maxAttemptsAction: 'unreachable',
      maxRecalls: 5,
      maxRecallsAction: 'escalate',
    })
    expect(to).toBe(OrderStatus.POSTPONED)
  })

  it('UNREACHABLE → PENDING and UNREACHABLE → CANCELLED for managers', () => {
    expect(canTransition(OrderStatus.UNREACHABLE, OrderStatus.PENDING)).toBe(true)
    expect(canTransition(OrderStatus.UNREACHABLE, OrderStatus.CANCELLED)).toBe(true)
    expect(canTransition(OrderStatus.PENDING, OrderStatus.UNREACHABLE)).toBe(true)
  })

  it('DELIVERY_FAILED / RETURN_IN_TRANSIT have inbound edges ; PACKING via fulfillment only', () => {
    expect(canTransition(OrderStatus.CONFIRMED, OrderStatus.PACKING)).toBe(false)
    expect(canTransition(OrderStatus.SHIPPED, OrderStatus.DELIVERY_FAILED)).toBe(true)
    expect(canTransition(OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERY_FAILED)).toBe(true)
    expect(canTransition(OrderStatus.SHIPPED, OrderStatus.RETURN_IN_TRANSIT)).toBe(true)
    expect(canTransition(OrderStatus.DELIVERED, OrderStatus.RETURN_IN_TRANSIT)).toBe(true)
  })
})
