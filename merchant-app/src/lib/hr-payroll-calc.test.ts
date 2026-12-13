import { describe, expect, it } from 'vitest'

import { computePayslip, roundBps } from '@/lib/hr-payroll-calc'
import { HR_PAYROLL_PARAMS_2026 } from '@/lib/hr-payroll-params'

const P = HR_PAYROLL_PARAMS_2026

describe('hr payroll calc (2026 parameter set)', () => {
  it('does not hard-code rates in the engine — reads the 2026 set', () => {
    expect(P.status).toBe('PENDING_ACCOUNTANT')
    expect(P.disclaimer).toBe('À valider par votre comptable')
    expect(P.cssBps).toBe(50)
    expect(P.irppBrackets).toHaveLength(8)
  })

  it('SMIG 48h — base only, single, no absences', () => {
    const r = computePayslip(
      {
        items: [{ amountMillimes: P.smig48Millimes, cnssSubject: true, taxable: true }],
        unpaidAbsenceMillimes: 0,
        isHeadOfHousehold: false,
        childrenCount: 0,
        advancesMillimes: 0,
        loanRepayMillimes: 0,
      },
      P,
    )
    expect(r.gross).toBe(528_320)
    expect(r.cnssEmployee).toBe(roundBps(528_320, P.cnssEmployeeBps))
    expect(r.parameterSnapshot).toBe(P)
    expect(r.netToPay).toBe(r.net)
    expect(Number.isInteger(r.irpp)).toBe(true)
    expect(r.css).toBeGreaterThan(0)
    expect(r.employerCharges).toBe(r.cnssEmployer + r.accident + r.tfp + r.foprolos)
  })

  it('1 200 TND, head of family, 2 children', () => {
    const r = computePayslip(
      {
        items: [{ amountMillimes: 1_200_000, cnssSubject: true, taxable: true }],
        unpaidAbsenceMillimes: 0,
        isHeadOfHousehold: true,
        childrenCount: 2,
        advancesMillimes: 0,
        loanRepayMillimes: 0,
      },
      P,
    )
    expect(r.gross).toBe(1_200_000)
    expect(r.cnssEmployee).toBe(110_160)
    expect(r.taxableMonthly).toBe(1_200_000 - 110_160)
    expect(r.annualTaxable).toBeLessThan(r.taxableMonthly * 12)
    expect(r.irpp).toBeGreaterThan(0)
    expect(r.netToPay).toBe(r.net)
    expect(r.parameterSnapshot.id).toBe('hr_params_2026')
  })

  it('3 000 TND, single', () => {
    const r = computePayslip(
      {
        items: [{ amountMillimes: 3_000_000, cnssSubject: true, taxable: true }],
        unpaidAbsenceMillimes: 0,
        isHeadOfHousehold: false,
        childrenCount: 0,
        advancesMillimes: 0,
        loanRepayMillimes: 0,
      },
      P,
    )
    expect(r.gross).toBe(3_000_000)
    expect(r.cnssEmployee).toBe(275_400)
    expect(r.irpp).toBeGreaterThan(80_000)
    expect(r.css).toBe(roundBps(r.taxableMonthly, P.cssBps))
    expect(r.net).toBe(r.gross - r.cnssEmployee - r.irpp - r.css)
  })

  it('CDD with unpaid absence', () => {
    const r = computePayslip(
      {
        items: [{ amountMillimes: 1_500_000, cnssSubject: true, taxable: true }],
        unpaidAbsenceMillimes: 100_000,
        isHeadOfHousehold: false,
        childrenCount: 0,
        advancesMillimes: 50_000,
        loanRepayMillimes: 0,
      },
      P,
    )
    expect(r.gross).toBe(1_400_000)
    expect(r.cnssBase).toBe(1_400_000)
    expect(r.advances).toBe(50_000)
    expect(r.netToPay).toBe(Math.max(0, r.net - 50_000))
    expect(r.parameterSnapshot.year).toBe(2026)
  })
})
