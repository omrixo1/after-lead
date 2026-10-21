import type { OrderStatus } from '@prisma/client'

export type CallOutcomeRule = {
  outcome: string
  label: string
  /** null = rester sur l’étape actuelle. */
  targetStageId: string | null
  targetStatus: OrderStatus | null
  retryable: boolean
  maxAttempts: number
  delayMinutes: number
  failureStageId: string | null
  failureStatus: OrderStatus | null
  countsAsNoContact: boolean
  requiresReason: boolean
}

export type PlannedCall = {
  nextStatus: OrderStatus
  callbackAt: Date | null
  contactMade: boolean
  nextAttemptCount: number
  stageId: string | null
  failure: boolean
  reason: string | null
}

const ROW = (
  outcome: string,
  label: string,
  patch: Partial<CallOutcomeRule>,
): CallOutcomeRule => ({
  outcome,
  label,
  targetStageId: null,
  targetStatus: null,
  retryable: false,
  maxAttempts: 5,
  delayMinutes: 60,
  failureStageId: null,
  failureStatus: 'UNREACHABLE',
  countsAsNoContact: false,
  requiresReason: false,
  ...patch,
})

/**
 * Règles par défaut — seule source de vérité des relances (tentatives,
 * délais, étape d’échec). Anciennes valeurs des réglages globaux supprimés,
 * conservées comme défauts par ligne.
 */
export function defaultCallOutcomeRules(): CallOutcomeRule[] {
  const delays = {
    delayNoAnswerMin: 60,
    delayBusyMin: 30,
    delayHesitantMin: 120,
    delayPhoneOffMin: 180,
    maxAttempts: 5,
    maxRecalls: 5,
  }
  const retry = (outcome: string, label: string, delayMinutes: number, noContact: boolean) =>
    ROW(outcome, label, {
      targetStatus: 'POSTPONED',
      retryable: true,
      maxAttempts: noContact ? delays.maxAttempts : delays.maxRecalls,
      delayMinutes,
      failureStatus: noContact ? 'UNREACHABLE' : 'POSTPONED',
      countsAsNoContact: noContact,
    })
  const cancel = (outcome: string, label: string, requiresReason = false) =>
    ROW(outcome, label, {
      targetStatus: 'CANCELLED',
      failureStatus: null,
      requiresReason,
    })
  return [
    ROW('confirmed', 'Confirmée', { targetStatus: 'CONFIRMED', failureStatus: null }),
    cancel('cancelled', 'Annulée', true),
    retry('busy', 'Occupé', delays.delayBusyMin, true),
    retry('no_answer', 'Ne répond pas', delays.delayNoAnswerMin, true),
    retry('phone_off', 'Tél. éteint', delays.delayPhoneOffMin, true),
    retry('rejected', 'Appel rejeté', delays.delayNoAnswerMin, true),
    cancel('fake_number', 'Faux numéro'),
    retry('recall', 'Rappeler (demandé par le client)', 60, false),
    retry('hesitant', 'Hésitant', delays.delayHesitantMin, false),
    cancel('do_not_call', 'Ne pas appeler'),
    cancel('duplicate', 'Doublon'),
    cancel('out_of_zone', 'Hors zone'),
    cancel('product_unavailable', 'Rupture de stock'),
    cancel('price_refuse', 'Refus prix'),
  ]
}

export function planCallOutcome(args: {
  rule: CallOutcomeRule
  orderStatus: OrderStatus
  attemptCount: number
  now: Date
  reason?: string | null
  stageStatus?: OrderStatus | null
  failureStageStatus?: OrderStatus | null
}): PlannedCall {
  const contactMade = !args.rule.countsAsNoContact
  const nextAttemptCount = args.attemptCount + (args.rule.countsAsNoContact ? 1 : 0)
  let nextStatus = args.stageStatus ?? args.rule.targetStatus ?? args.orderStatus
  let stageId = args.rule.targetStageId
  let callbackAt: Date | null = null
  let failure = false
  if (args.rule.retryable && nextAttemptCount >= Math.max(1, args.rule.maxAttempts)) {
    nextStatus = args.failureStageStatus ?? args.rule.failureStatus ?? nextStatus
    stageId = args.rule.failureStageId
    failure = true
    callbackAt = null
  } else if (args.rule.retryable) {
    callbackAt = new Date(args.now.getTime() + args.rule.delayMinutes * 60_000)
    if (!args.rule.targetStatus && !args.stageStatus) nextStatus = 'POSTPONED'
  }
  return {
    nextStatus,
    callbackAt,
    contactMade,
    nextAttemptCount,
    stageId,
    failure,
    reason: args.reason?.trim() || null,
  }
}
