// i18n-ignore-file — parameter-set payload (persisted snapshot), not UI chrome.
/** Tenant payroll rates keyed by effectiveFrom. Engine must not hard-code these. */

export type HrIrppBracket = {
  /** Inclusive upper bound of the annual slice (millimes). Null = open-ended. */
  upToAnnualMillimes: number | null
  rateBps: number
}

export type HrOvertimeBand = {
  /** Hours above the regime before this band starts (0 = first overtime hour). */
  fromHours: number
  /** Exclusive upper bound; null = open-ended. */
  toHours: number | null
  /** Majoration on the hourly rate, in bps (e.g. 2500 = +25 %). */
  majorationBps: number
}

export type HrLeaveAccrualAgeBand = {
  /** Inclusive min age in years. */
  fromAgeYears: number
  /** Exclusive max age; null = open. */
  toAgeYears: number | null
  daysPerMonth: number
}

export type HrLeaveAccrualRules = {
  ageBands: HrLeaveAccrualAgeBand[]
  maxDaysPerYear: number
  carryOverCapDays: number
  /** Calendar month (1–12) when unused carry-over expires. */
  expiryMonth: number
}

export type HrWorkingDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

/** CIVP stipend / contribution coverage — pending accountant validation. */
export type HrCivpRules = {
  disclaimer: string
  /** Monthly stipend millimes (illustrative). */
  stipendMillimes: number
  /** Employer contribution coverage bps of stipend (mock). */
  employerCoverageBps: number
  cnssEmployeeApplies: boolean
  irppApplies: boolean
}

export type HrStageRules = {
  disclaimer: string
  stipendMillimes: number
  employerCoverageBps: number
  cnssEmployeeApplies: boolean
  irppApplies: boolean
}

export type HrPayrollParamStatus = 'PENDING_ACCOUNTANT' | 'VALIDATED'

export type HrPayrollParameterSet = {
  id: string
  /** ISO date YYYY-MM-DD — set applies from this day (unique per tenant). */
  effectiveFrom: string
  status: HrPayrollParamStatus
  /** Shown on mock / settings until an accountant validates. */
  disclaimer: string
  /** Display name of who validated (mock / future API). */
  validatedBy: string | null
  /** ISO datetime when validated. */
  validatedAt: string | null
  cnssEmployeeBps: number
  cnssEmployerBps: number
  accidentBps: number
  tfpBps: number
  foprolosBps: number
  cssBps: number
  cssExemptAnnualNetMillimes: number
  professionalExpensesBps: number
  professionalExpensesAnnualCapMillimes: number
  headOfFamilyDeductionAnnualMillimes: number
  perChildDeductionAnnualMillimes: number
  /** Cap on children counted for family deductions (default 4). */
  maxChildrenDeduction: number
  irppBrackets: HrIrppBracket[]
  overtimeRules: HrOvertimeBand[]
  leaveAccrual: HrLeaveAccrualRules
  workingDays: HrWorkingDay[]
  civpRules: HrCivpRules
  stageRules: HrStageRules
  /** Default withholding at source for prestataire fees (bps). */
  feeWithholdingDefaultBps: number
  smig40Millimes: number
  smig48Millimes: number
  /** Decree hourly SMIG (millimes) — stored, never derived from monthly ÷ hours. */
  smig40HourlyMillimes: number
  smig48HourlyMillimes: number
}

/**
 * Illustrative set effective 2026-01-01 (decree n° 67/2026 SMIG).
 * Marked pending accountant validation — not legal advice.
 */
export const HR_PAYROLL_PARAMS_2026: HrPayrollParameterSet = {
  id: 'hr_params_2026',
  effectiveFrom: '2026-01-01',
  status: 'PENDING_ACCOUNTANT',
  disclaimer: 'À valider par votre comptable',
  validatedBy: null,
  validatedAt: null,
  cnssEmployeeBps: 918,
  cnssEmployerBps: 1657,
  accidentBps: 50,
  tfpBps: 100,
  foprolosBps: 100,
  cssBps: 50,
  cssExemptAnnualNetMillimes: 5_000_000,
  professionalExpensesBps: 1_000,
  professionalExpensesAnnualCapMillimes: 2_000_000,
  headOfFamilyDeductionAnnualMillimes: 300_000,
  perChildDeductionAnnualMillimes: 100_000,
  maxChildrenDeduction: 4,
  irppBrackets: [
    { upToAnnualMillimes: 5_000_000, rateBps: 0 },
    { upToAnnualMillimes: 10_000_000, rateBps: 1_500 },
    { upToAnnualMillimes: 20_000_000, rateBps: 2_500 },
    { upToAnnualMillimes: 30_000_000, rateBps: 3_000 },
    { upToAnnualMillimes: 40_000_000, rateBps: 3_300 },
    { upToAnnualMillimes: 50_000_000, rateBps: 3_600 },
    { upToAnnualMillimes: 70_000_000, rateBps: 3_800 },
    { upToAnnualMillimes: null, rateBps: 4_000 },
  ],
  overtimeRules: [
    { fromHours: 0, toHours: 8, majorationBps: 2_500 },
    { fromHours: 8, toHours: null, majorationBps: 5_000 },
  ],
  leaveAccrual: {
    ageBands: [
      { fromAgeYears: 0, toAgeYears: 45, daysPerMonth: 1.5 },
      { fromAgeYears: 45, toAgeYears: null, daysPerMonth: 2 },
    ],
    maxDaysPerYear: 30,
    carryOverCapDays: 12,
    expiryMonth: 3,
  },
  workingDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
  civpRules: {
    disclaimer: 'À valider par votre comptable',
    stipendMillimes: 200_000,
    employerCoverageBps: 0,
    cnssEmployeeApplies: false,
    irppApplies: false,
  },
  stageRules: {
    disclaimer: 'À valider par votre comptable',
    stipendMillimes: 150_000,
    employerCoverageBps: 0,
    cnssEmployeeApplies: false,
    irppApplies: false,
  },
  feeWithholdingDefaultBps: 0,
  /** Decree n° 67/2026 from 1 Jan 2026. */
  smig40Millimes: 470_251,
  smig48Millimes: 554_736,
  /**
   * Decree hourly SMIG (millimes) — stored, never derived.
   * 40 h = 2.713 TND (2_713); not round(monthly/(40×4.33))≈2_715.
   * 48 h = 2.667 TND (2_667).
   */
  smig40HourlyMillimes: 2_713,
  smig48HourlyMillimes: 2_667,
}
