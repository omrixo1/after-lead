import { describe, expect, it } from 'vitest'

import { millimesToLabel } from '@/lib/hr-format'
import { buildPayslipLine, computePayslip } from '@/lib/hr-payroll-calc'
import { HR_PAYROLL_PARAMS_2026 } from '@/lib/hr-payroll-params'

const P = HR_PAYROLL_PARAMS_2026

describe('hr payroll calc (2026 parameter set)', () => {
  it('reads the pending 2026 set (decree SMIG, no hard-coded rates in engine)', () => {
    expect(P.status).toBe('PENDING_ACCOUNTANT')
    expect(P.disclaimer).toBe('À valider par votre comptable')
    expect(P.effectiveFrom).toBe('2026-01-01')
    expect(P.smig40Millimes).toBe(470_251)
    expect(P.smig48Millimes).toBe(554_736)
    expect(P.workingDays).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat'])
  })

  it('stores decree SMIG hourly rates 2.713 / 2.667 (not monthly ÷ hours)', () => {
    // Naive 470_251 / (40 × 4.33) ≈ 2_715 — must NOT be used.
    expect(Math.round(P.smig40Millimes / (40 * 4.33))).toBe(2_715)
    expect(P.smig40HourlyMillimes).toBe(2_713)
    expect(P.smig48HourlyMillimes).toBe(2_667)
    expect(millimesToLabel(P.smig40HourlyMillimes)).toBe('2,713')
    expect(millimesToLabel(P.smig48HourlyMillimes)).toBe('2,667')
  })

  /*
   * Case 1 — SMIG 48h, single, no absences / advances
   * Base = 554_736 (decree n° 67/2026)
   * CNSS emp = round(554_736 × 918 / 10_000) = 50_925
   * Taxable monthly = 554_736 − 50_925 = 503_811
   * Annual gross taxable = 503_811 × 12 = 6_045_732
   * Professional expenses = min(round(6_045_732 × 10 %), 2_000_000) = 604_573
   * Family = 0 → annual taxable = 6_045_732 − 604_573 = 5_441_159
   * IRPP annual: 0–5M @0 %; 441_159 @15 % → round(441_159 × 0.15) = 66_174
   * IRPP monthly = round(66_174 / 12) = 5_515
   * Annual net after IRPP = (554_736 − 50_925 − 5_515) × 12 = 5_979_552 > 5M → CSS
   * CSS = round(503_811 × 0.5 %) = 2_519
   * Net = netToPay = 554_736 − 50_925 − 5_515 − 2_519 = 495_777
   * Employer: CNSS round(554_736×16.57%)=91_920; AT=2_774; TFP=FOPROLOS=5_547 → 105_788
   */
  it('SMIG 48h single — exact millimes', () => {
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
    expect(r.gross).toBe(554_736)
    expect(r.cnssBase).toBe(554_736)
    expect(r.cnssEmployee).toBe(50_925)
    expect(r.taxableMonthly).toBe(503_811)
    expect(r.annualTaxable).toBe(5_441_159)
    expect(r.irpp).toBe(5_515)
    expect(r.css).toBe(2_519)
    expect(r.net).toBe(495_777)
    expect(r.netToPay).toBe(495_777)
    expect(r.cnssEmployer).toBe(91_920)
    expect(r.accident).toBe(2_774)
    expect(r.tfp).toBe(5_547)
    expect(r.foprolos).toBe(5_547)
    expect(r.employerCharges).toBe(105_788)
    expect(r.parameterSnapshot).toBe(P)
  })

  /*
   * Case 2 — 1 200 TND, head of family, 2 children
   * Base = 1_200_000
   * CNSS emp = round(1_200_000 × 918 / 10_000) = 110_160
   * Taxable monthly = 1_200_000 − 110_160 = 1_089_840
   * Annual gross taxable = 1_089_840 × 12 = 13_078_080
   * Professional = min(round(13_078_080 × 10 %), 2_000_000) = 1_307_808
   * Family = 300_000 + 2 × 100_000 = 500_000
   * Annual taxable = 13_078_080 − 1_307_808 − 500_000 = 11_270_272
   * IRPP annual:
   *   0–5M @0; 5–10M @15 % → 750_000; 10–11_270_272 @25 % → round(1_270_272 × 0.25) = 317_568
   *   total = 1_067_568
   * IRPP monthly = round(1_067_568 / 12) = 88_964
   * Annual net after IRPP = (1_200_000 − 110_160 − 88_964) × 12 = 12_010_512 > 5M → CSS
   * CSS = round(1_089_840 × 0.5 %) = 5_449
   * Net = netToPay = 1_200_000 − 110_160 − 88_964 − 5_449 = 995_427
   * Employer: CNSS 198_840; AT 6_000; TFP 12_000; FOPROLOS 12_000 → 228_840
   */
  it('1 200 TND head of family + 2 children — exact millimes', () => {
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
    expect(r.taxableMonthly).toBe(1_089_840)
    expect(r.annualTaxable).toBe(11_270_272)
    expect(r.irpp).toBe(88_964)
    expect(r.css).toBe(5_449)
    expect(r.net).toBe(995_427)
    expect(r.netToPay).toBe(995_427)
    expect(r.cnssEmployer).toBe(198_840)
    expect(r.accident).toBe(6_000)
    expect(r.tfp).toBe(12_000)
    expect(r.foprolos).toBe(12_000)
    expect(r.employerCharges).toBe(228_840)
  })

  /*
   * Case 3 — 3 000 TND, single
   * Base = 3_000_000
   * CNSS emp = round(3_000_000 × 918 / 10_000) = 275_400
   * Taxable monthly = 3_000_000 − 275_400 = 2_724_600
   * Annual gross taxable = 2_724_600 × 12 = 32_695_200
   * Professional = min(round(32_695_200 × 10 %), 2_000_000) = 2_000_000 (cap)
   * Family = 0 → annual taxable = 30_695_200
   * IRPP annual (brackets):
   *   0–5M @0
   *   5–10M @15 % → 750_000
   *   10–20M @25 % → 2_500_000
   *   20–30M @30 % → 3_000_000
   *   30–30_695_200 @33 % → round(695_200 × 0.33) = 229_416
   *   total = 6_479_416
   * IRPP monthly = round(6_479_416 / 12) = 539_951
   * Annual net after IRPP = (3_000_000 − 275_400 − 539_951) × 12 = 26_215_788 > 5M → CSS
   * CSS = round(2_724_600 × 0.5 %) = 13_623
   * Net = netToPay = 3_000_000 − 275_400 − 539_951 − 13_623 = 2_171_026
   * Employer: CNSS 497_100; AT 15_000; TFP 30_000; FOPROLOS 30_000 → 572_100
   */
  it('3 000 TND single — exact millimes', () => {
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
    expect(r.taxableMonthly).toBe(2_724_600)
    expect(r.annualTaxable).toBe(30_695_200)
    expect(r.irpp).toBe(539_951)
    expect(r.css).toBe(13_623)
    expect(r.net).toBe(2_171_026)
    expect(r.netToPay).toBe(2_171_026)
    expect(r.cnssEmployer).toBe(497_100)
    expect(r.accident).toBe(15_000)
    expect(r.tfp).toBe(30_000)
    expect(r.foprolos).toBe(30_000)
    expect(r.employerCharges).toBe(572_100)
  })

  /*
   * Case 4 — CDD 900 TND, 2 unpaid days (Mon–Sat month = 26 working days)
   * unpaid = round(900_000 × 2 / 26) = 69_231
   * Gross = CNSS base = 900_000 − 69_231 = 830_769
   * CNSS emp = round(830_769 × 918 / 10_000) = 76_265
   * Taxable monthly = 830_769 − 76_265 = 754_504
   * Annual gross taxable = 754_504 × 12 = 9_054_048
   * Professional = min(round(9_054_048 × 10 %), 2_000_000) = 905_405
   * Family = 0 → annual taxable = 9_054_048 − 905_405 = 8_148_643
   * IRPP annual: 0–5M @0; 3_148_643 @15 % → round(3_148_643 × 0.15) = 472_296
   * IRPP monthly = round(472_296 / 12) = 39_358
   * Annual net after IRPP = (830_769 − 76_265 − 39_358) × 12 = 8_581_752 > 5M → CSS
   * CSS = round(754_504 × 0.5 %) = 3_773
   * Net = netToPay = 830_769 − 76_265 − 39_358 − 3_773 = 711_373
   * Employer: CNSS 137_658; AT 4_154; TFP 8_308; FOPROLOS 8_308 → 158_428
   */
  it('CDD 900 TND with 2 unpaid days (Mon–Sat /26) — exact millimes', () => {
    const unpaid = Math.round((900_000 * 2) / 26)
    expect(unpaid).toBe(69_231)
    const r = computePayslip(
      {
        items: [{ amountMillimes: 900_000, cnssSubject: true, taxable: true }],
        unpaidAbsenceMillimes: unpaid,
        isHeadOfHousehold: false,
        childrenCount: 0,
        advancesMillimes: 0,
        loanRepayMillimes: 0,
      },
      P,
    )
    expect(r.gross).toBe(830_769)
    expect(r.cnssBase).toBe(830_769)
    expect(r.cnssEmployee).toBe(76_265)
    expect(r.taxableMonthly).toBe(754_504)
    expect(r.annualTaxable).toBe(8_148_643)
    expect(r.irpp).toBe(39_358)
    expect(r.css).toBe(3_773)
    expect(r.net).toBe(711_373)
    expect(r.netToPay).toBe(711_373)
    expect(r.cnssEmployer).toBe(137_658)
    expect(r.accident).toBe(4_154)
    expect(r.tfp).toBe(8_308)
    expect(r.foprolos).toBe(8_308)
    expect(r.employerCharges).toBe(158_428)
    expect(r.parameterSnapshot.effectiveFrom).toBe('2026-01-01')
  })

  it('linesJson uses unique codes and real indemnity labels (no generic Indemnité)', () => {
    const line = buildPayslipLine({
      id: 'psl_test',
      runId: 'run_test',
      employeeId: 'emp_test',
      employeeName: 'Test',
      contractType: 'CDI',
      payRegime: 'SALARIE',
      paymentMode: 'TRANSFER',
      jobTitle: 'Agent',
      startDate: '2024-01-01',
      profile: {
        cinMasked: '••••',
        cnssMasked: '•••',
        category: 'Non-cadre',
        workRegimeHours: 40,
        transportIndemnityMillimes: 50_000,
        presenceBonusMillimes: 30_000,
      },
      baseSalaryMillimes: 1_200_000,
      daysWorked: 22,
      absenceDays: 0,
      unpaidAbsenceMillimes: 0,
      overtimeMillimes: 0,
      variablePrimesMillimes: 0,
      exceptionalBonusMillimes: 0,
      advancesMillimes: 0,
      loanRepayMillimes: 0,
      status: 'CALCULATED',
      params: P,
      isHeadOfHousehold: true,
      childrenCount: 2,
      allowances: [
        {
          label: 'Transport',
          amountMillimes: 50_000,
          cnssSubject: false,
          taxable: false,
          kind: 'transport',
        },
        {
          label: 'Présence',
          amountMillimes: 30_000,
          cnssSubject: true,
          taxable: true,
          kind: 'presence',
        },
      ],
    })
    const codes = line.linesJson.map((l) => l.code)
    expect(new Set(codes).size).toBe(codes.length)
    expect(line.linesJson.some((l) => /indemnité/i.test(l.label))).toBe(false)
    expect(line.linesJson.some((l) => l.label === 'Transport')).toBe(true)
    expect(line.linesJson.some((l) => l.label === 'Présence')).toBe(true)
    const retenueCodes = line.linesJson.filter((l) => l.kind === 'RETENUE').map((l) => l.code)
    expect(retenueCodes).toEqual(expect.arrayContaining(['CNSS_S', 'IRPP', 'CSS']))
    expect(new Set(retenueCodes).size).toBe(retenueCodes.length)
  })
})
