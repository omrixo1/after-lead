import { DEFAULT_CONFIRMATION_SETTINGS } from './confirmation.types'
import {
  applyOutcomeMinimumDelay,
  applyRelancePlanToRules,
  defaultRelancePlan,
  normalizeRelancePlan,
  planClientReportCap,
  planNoContactFromRelance,
  previewRelancePlan,
  resolveRelanceDelayAt,
  unpackCallOutcomeStorage,
  packCallOutcomeStorage,
} from './relance-plan'
import { defaultCallOutcomeRules } from './call-outcome-rules'

const settings = {
  ...DEFAULT_CONFIRMATION_SETTINGS,
  workdayStart: '09:00',
  workdayEnd: '18:00',
  timezone: 'Africa/Tunis',
}

describe('relance plan', () => {
  it('defaults: 5 attempts, shared shape, reportsMax 3', () => {
    const plan = defaultRelancePlan()
    expect(plan.maxAttempts).toBe(5)
    expect(plan.attempts).toHaveLength(5)
    expect(plan.attempts[0]!.delayPreset).toBe('30m')
    expect(plan.attempts[1]!.delayPreset).toBe('2h')
    expect(plan.attempts[2]!.delayPreset).toBe('tomorrow_open')
    expect(plan.attempts[3]!.action).toBe('whatsapp_suggest')
    expect(plan.attempts[3]!.who).toBe('any_agent')
    expect(plan.reportsMax).toBe(3)
    expect(plan.afterLast).toBe('UNREACHABLE')
  })

  it('applies per-attempt delay from the plan (shared max across outcomes)', () => {
    const plan = defaultRelancePlan()
    const now = new Date('2026-03-10T10:00:00+01:00') // Tuesday in Tunis winter ≈ +1
    const after1 = planNoContactFromRelance({
      plan,
      attemptCount: 0,
      now,
      settings,
      outcomeMinMinutes: 0,
      outcomeLabelFr: 'Ne répond pas',
    })
    expect(after1.failure).toBe(false)
    expect(after1.nextAttemptCount).toBe(1)
    expect(after1.callbackAt).not.toBeNull()
    // 30 min later within call hours
    expect(after1.callbackAt!.getTime()).toBe(
      resolveRelanceDelayAt(plan.attempts[0]!, now, settings).getTime(),
    )
    expect(after1.journalFr).toMatch(/Tentative 1\/5/)
    expect(after1.journalFr).toMatch(/\(plan\)/)

    const after2 = planNoContactFromRelance({
      plan,
      attemptCount: 1,
      now: after1.callbackAt!,
      settings,
      outcomeMinMinutes: 0,
      outcomeLabelFr: 'Occupé',
    })
    expect(after2.nextAttemptCount).toBe(2)
    expect(after2.callbackAt!.getTime()).toBeGreaterThan(after1.callbackAt!.getTime())
  })

  it('outcome minimum delay overrides a shorter plan step', () => {
    const plan = normalizeRelancePlan({
      ...defaultRelancePlan(),
      attempts: [{ attempt: 1, delayPreset: '30m', who: 'same_agent', action: 'none', customMinutes: 60 }],
    })
    const now = new Date('2026-03-10T10:00:00+01:00')
    const planAt = resolveRelanceDelayAt(plan.attempts[0]!, now, settings)
    const withMin = applyOutcomeMinimumDelay(planAt, 180, now, settings) // phone_off 3h
    expect(withMin.getTime()).toBeGreaterThanOrEqual(planAt.getTime())
    expect(withMin.getTime()).toBe(
      applyOutcomeMinimumDelay(planAt, 180, now, settings).getTime(),
    )

    const planned = planNoContactFromRelance({
      plan,
      attemptCount: 0,
      now,
      settings,
      outcomeMinMinutes: 180,
      outcomeLabelFr: 'Tél. éteint',
    })
    expect(planned.callbackAt!.getTime()).toBe(withMin.getTime())
  })

  it('last attempt → Injoignable (shared max)', () => {
    const plan = defaultRelancePlan()
    const now = new Date('2026-03-10T11:00:00+01:00')
    const last = planNoContactFromRelance({
      plan,
      attemptCount: 4,
      now,
      settings,
      outcomeMinMinutes: 0,
      outcomeLabelFr: 'Ne répond pas',
    })
    expect(last.failure).toBe(true)
    expect(last.nextStatus).toBe('UNREACHABLE')
    expect(last.callbackAt).toBeNull()
    expect(last.unreachableAt).not.toBeNull()
    expect(last.journalFr).toMatch(/Injoignable/)
  })

  it('shrinking max below current count closes on next no-contact', () => {
    const plan = normalizeRelancePlan({ ...defaultRelancePlan(), maxAttempts: 2 })
    const closed = planNoContactFromRelance({
      plan,
      attemptCount: 3,
      now: new Date('2026-03-10T11:00:00+01:00'),
      settings,
      outcomeMinMinutes: 0,
      outcomeLabelFr: 'Occupé',
    })
    expect(closed.failure).toBe(true)
    expect(closed.nextStatus).toBe('UNREACHABLE')
  })

  it('reports cap → Annulée (trop de reports)', () => {
    const plan = normalizeRelancePlan({
      ...defaultRelancePlan(),
      reportsMax: 3,
      reportsAfter: 'CANCELLED',
    })
    const mid = planClientReportCap({ plan, recallCount: 1, recallBump: 1 })
    expect(mid.capped).toBe(false)
    expect(mid.nextRecallCount).toBe(2)

    const capped = planClientReportCap({ plan, recallCount: 2, recallBump: 1 })
    expect(capped.capped).toBe(true)
    expect(capped.nextStatus).toBe('CANCELLED')
    expect(capped.reason).toBe('trop_de_reports')
    expect(capped.callbackAt).toBeNull()
  })

  it('respects call hours (evening → next morning)', () => {
    const plan = normalizeRelancePlan({
      ...defaultRelancePlan(),
      attempts: [{ attempt: 1, delayPreset: '2h', who: 'same_agent', action: 'none', customMinutes: 60 }],
      maxAttempts: 3,
    })
    // 17:30 Tunis → +2h = 19:30 after close → next morning
    const now = new Date('2026-03-10T17:30:00+01:00')
    const planned = planNoContactFromRelance({
      plan,
      attemptCount: 0,
      now,
      settings,
      outcomeMinMinutes: 0,
      outcomeLabelFr: 'Ne répond pas',
    })
    expect(planned.callbackAt).not.toBeNull()
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Tunis',
        hour: '2-digit',
        hour12: false,
      }).format(planned.callbackAt!),
    )
    expect(hour).toBeGreaterThanOrEqual(9)
    expect(hour).toBeLessThan(12)
  })

  it('syncs shared max onto no-contact rules and reportsMax onto recall/hesitant', () => {
    const plan = normalizeRelancePlan({
      ...defaultRelancePlan(),
      maxAttempts: 4,
      reportsMax: 2,
      afterLast: 'CANCELLED',
    })
    const rules = applyRelancePlanToRules(defaultCallOutcomeRules(), plan)
    for (const outcome of ['busy', 'no_answer', 'phone_off', 'rejected']) {
      const row = rules.find((r) => r.outcome === outcome)!
      expect(row.maxAttempts).toBe(4)
      expect(row.failureStatus).toBe('CANCELLED')
    }
    expect(rules.find((r) => r.outcome === 'recall')!.maxAttempts).toBe(2)
    expect(rules.find((r) => r.outcome === 'hesitant')!.maxAttempts).toBe(2)
  })

  it('packs/unpacks without a new DB column (v2 envelope in callOutcomeRules)', () => {
    const plan = defaultRelancePlan()
    const packed = packCallOutcomeStorage(defaultCallOutcomeRules(), plan)
    expect(packed.v).toBe(2)
    const unpacked = unpackCallOutcomeStorage(packed)
    expect(unpacked.relancePlan.maxAttempts).toBe(5)
    expect(unpacked.rules.find((r) => r.outcome === 'no_answer')!.maxAttempts).toBe(5)

    const legacy = unpackCallOutcomeStorage(defaultCallOutcomeRules())
    expect(legacy.relancePlan.maxAttempts).toBe(5)
  })

  it('preview lists successive calls then finale', () => {
    const receivedAt = new Date('2026-03-10T10:00:00+01:00')
    const { points, finale } = previewRelancePlan({
      plan: defaultRelancePlan(),
      settings,
      receivedAt,
    })
    expect(points.length).toBe(5)
    expect(finale).toMatch(/Injoignable|Annulée|priorité/i)
  })
})
