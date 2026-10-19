import { defaultCallOutcomeRules, planCallOutcome } from './call-outcome-rules'

const rules = defaultCallOutcomeRules({
  delayNoAnswerMin: 60,
  delayBusyMin: 30,
  delayHesitantMin: 120,
  delayPhoneOffMin: 180,
  maxAttempts: 3,
  maxRecalls: 5,
})

describe('call outcome rules', () => {
  it('retries no-answer with the configured delay and counts no-contact', () => {
    const rule = rules.find((row) => row.outcome === 'no_answer')!
    const now = new Date('2026-10-19T10:00:00Z')
    const planned = planCallOutcome({
      rule,
      orderStatus: 'PENDING',
      attemptCount: 0,
      now,
    })
    expect(planned.contactMade).toBe(false)
    expect(planned.nextAttemptCount).toBe(1)
    expect(planned.nextStatus).toBe('POSTPONED')
    expect(planned.callbackAt?.toISOString()).toBe('2026-10-19T11:00:00.000Z')
    expect(rule.countsAsNoContact).toBe(true)
    expect(rules.find((row) => row.outcome === 'recall')?.countsAsNoContact).toBe(false)
  })

  it('moves to the failure status after the last retry', () => {
    const rule = {
      ...rules.find((row) => row.outcome === 'busy')!,
      maxAttempts: 2,
      failureStatus: 'CANCELLED' as const,
      failureStageId: 'stage-fail',
    }
    const planned = planCallOutcome({
      rule,
      orderStatus: 'POSTPONED',
      attemptCount: 1,
      now: new Date(),
      failureStageStatus: 'CANCELLED',
    })
    expect(planned.failure).toBe(true)
    expect(planned.nextStatus).toBe('CANCELLED')
    expect(planned.stageId).toBe('stage-fail')
    expect(planned.callbackAt).toBeNull()
  })

  it('keeps the current status when the target stage is current', () => {
    const rule = rules.find((row) => row.outcome === 'hesitant')!
    const planned = planCallOutcome({
      rule: { ...rule, targetStatus: null, targetStageId: null },
      orderStatus: 'PENDING',
      attemptCount: 0,
      now: new Date('2026-10-19T10:00:00Z'),
    })
    expect(planned.nextStatus).toBe('POSTPONED')
    expect(planned.callbackAt).not.toBeNull()
  })
})