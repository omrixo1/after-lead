// i18n-ignore-file — parameter-set payload (persisted snapshot), not UI chrome.
/** Tenant payroll rates for a civil year. Engine must not hard-code these. */

export type HrIrppBracket = {
  /** Inclusive upper bound of the annual slice (millimes). Null = open-ended. */
  upToAnnualMillimes: number | null
  rateBps: number
}

export type HrPayrollParamStatus = 'PENDING_ACCOUNTANT' | 'VALIDATED'

export type HrPayrollParameterSet = {
  id: string
  year: number
  status: HrPayrollParamStatus
  /** Shown on mock / settings until an accountant validates. */
  disclaimer: string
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
  irppBrackets: HrIrppBracket[]
  smig40Millimes: number
  smig48Millimes: number
}

/**
 * Illustrative 2026 Tunisia-style set for mock review.
 * Marked pending accountant validation — not legal advice.
 */
export const HR_PAYROLL_PARAMS_2026: HrPayrollParameterSet = {
  id: 'hr_params_2026',
  year: 2026,
  status: 'PENDING_ACCOUNTANT',
  disclaimer: 'À valider par votre comptable',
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
  smig40Millimes: 459_264,
  smig48Millimes: 528_320,
}
