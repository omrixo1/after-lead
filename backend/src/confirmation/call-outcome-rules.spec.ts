import {
  defaultCallOutcomeRules,
  isCallOutcomeEnabled,
  isFinalOutcome,
  isRetryOutcome,
  normalizeCallOutcomeRules,
  planCallOutcome,
  validateOutcomeRules,
} from './call-outcome-rules'

const rules = defaultCallOutcomeRules()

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

  it('final outcomes have no retry; retries always carry a failure stage', () => {
    for (const rule of rules) {
      if (isFinalOutcome(rule.outcome)) {
        expect(rule.retryable).toBe(false)
        expect(rule.targetStatus).not.toBeNull()
      }
      if (isRetryOutcome(rule.outcome)) {
        expect(rule.retryable).toBe(true)
        expect(rule.failureStatus).not.toBeNull()
      }
    }
    expect(rules.find((r) => r.outcome === 'confirmed')?.targetStatus).toBe('CONFIRMED')
    expect(rules.find((r) => r.outcome === 'price_refuse')?.targetStatus).toBe('CANCELLED')
    // Sans contact : étape actuelle + échec Injoignable.
    const noAnswer = rules.find((r) => r.outcome === 'no_answer')!
    expect(noAnswer.targetStatus).toBeNull()
    expect(noAnswer.failureStatus).toBe('UNREACHABLE')
    // Reports client : Reportée, puis Annulée (trop de reports).
    const recall = rules.find((r) => r.outcome === 'recall')!
    expect(recall.targetStatus).toBe('POSTPONED')
    expect(recall.failureStatus).toBe('CANCELLED')
    expect(rules.find((r) => r.outcome === 'hesitant')?.failureStatus).toBe('CANCELLED')
  })

  it('normalizes legacy rules: empty failure stages are migrated to defaults', () => {
    const legacy = [
      { outcome: 'no_answer', retryable: true, failureStageId: null, failureStatus: null, maxAttempts: 3 },
      { outcome: 'recall', retryable: false, failureStageId: null, failureStatus: null },
      { outcome: 'confirmed', retryable: true, targetStageId: null, targetStatus: null },
    ]
    const out = normalizeCallOutcomeRules(legacy)
    expect(out.find((r) => r.outcome === 'no_answer')?.failureStatus).toBe('UNREACHABLE')
    const recall = out.find((r) => r.outcome === 'recall')!
    expect(recall.retryable).toBe(true)
    expect(recall.failureStatus).toBe('CANCELLED')
    const confirmed = out.find((r) => r.outcome === 'confirmed')!
    expect(confirmed.retryable).toBe(false)
    expect(confirmed.targetStatus).toBe('CONFIRMED')
    // Idempotent.
    expect(normalizeCallOutcomeRules(out)).toEqual(out)
  })

  it('validation refuses a retry without failure stage', () => {
    expect(
      validateOutcomeRules([
        { outcome: 'busy', retryable: true, failureStageId: null, failureStatus: null },
      ]).length,
    ).toBeGreaterThan(0)
    expect(
      validateOutcomeRules([
        { outcome: 'busy', retryable: true, failureStageId: null, failureStatus: 'UNREACHABLE' },
        { outcome: 'confirmed', retryable: false, failureStageId: null, failureStatus: null },
      ]),
    ).toEqual([])
    expect(validateOutcomeRules(defaultCallOutcomeRules())).toEqual([])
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

  it('disqualified is final, requires a reason, and cancels', () => {
    const rule = rules.find((row) => row.outcome === 'disqualified')!
    expect(isFinalOutcome('disqualified')).toBe(true)
    expect(rule.retryable).toBe(false)
    expect(rule.requiresReason).toBe(true)
    expect(rule.targetStatus).toBe('CANCELLED')
    expect(rule.label).toBe('Disqualifié')
  })

  it('other defaults to retry (like Rappeler) with a required note', () => {
    const rule = rules.find((row) => row.outcome === 'other')!
    expect(isFinalOutcome('other')).toBe(false)
    expect(isRetryOutcome('other')).toBe(false) // tenant-configurable — not forced
    expect(rule.retryable).toBe(true)
    expect(rule.requiresReason).toBe(true)
    expect(rule.targetStatus).toBe('POSTPONED')
    const planned = planCallOutcome({
      rule,
      orderStatus: 'PENDING',
      attemptCount: 0,
      now: new Date('2026-10-19T10:00:00Z'),
      reason: 'appel ambigu',
    })
    expect(planned.nextStatus).toBe('POSTPONED')
    expect(planned.callbackAt?.toISOString()).toBe('2026-10-19T11:00:00.000Z')
  })

  it('other retry hits the recall ceiling then cancels', () => {
    const rule = {
      ...rules.find((row) => row.outcome === 'other')!,
      maxAttempts: 2,
      failureStatus: 'CANCELLED' as const,
    }
    const planned = planCallOutcome({
      rule,
      orderStatus: 'POSTPONED',
      attemptCount: 0,
      recallCount: 1,
      now: new Date(),
      reason: 'encore ambigu',
      failureStageStatus: 'CANCELLED',
    })
    expect(planned.failure).toBe(true)
    expect(planned.nextStatus).toBe('CANCELLED')
    expect(planned.callbackAt).toBeNull()
  })

  it('renames fake_number to Mauvais numéro and keeps wrong_number as a final alias', () => {
    expect(rules.find((r) => r.outcome === 'fake_number')?.label).toBe('Mauvais numéro')
    expect(isFinalOutcome('fake_number')).toBe(true)
    expect(isFinalOutcome('wrong_number')).toBe(true)
  })

  it('disables rejected / out_of_zone / product_unavailable / delivery_refuse by default', () => {
    for (const outcome of ['rejected', 'out_of_zone', 'product_unavailable', 'delivery_refuse']) {
      expect(rules.find((r) => r.outcome === outcome)?.enabled).toBe(false)
    }
    expect(rules.find((r) => r.outcome === 'no_answer')?.enabled).toBe(true)
    expect(rules.find((r) => r.outcome === 'confirmed')?.enabled).toBe(true)
  })

  it('treats a missing enabled flag as disabled for the four legacy outcomes', () => {
    const out = normalizeCallOutcomeRules([
      { outcome: 'rejected', retryable: true, failureStatus: 'UNREACHABLE' },
      { outcome: 'no_answer', retryable: true, failureStatus: 'UNREACHABLE' },
    ])
    expect(out.find((r) => r.outcome === 'rejected')?.enabled).toBe(false)
    expect(out.find((r) => r.outcome === 'no_answer')?.enabled).toBe(true)
    const reenabled = normalizeCallOutcomeRules([{ outcome: 'rejected', enabled: true }])
    expect(reenabled.find((r) => r.outcome === 'rejected')?.enabled).toBe(true)
    expect(isCallOutcomeEnabled('rejected', out)).toBe(false)
    expect(isCallOutcomeEnabled('no_answer', out)).toBe(true)
  })
})