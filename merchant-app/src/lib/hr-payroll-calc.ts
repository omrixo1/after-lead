/**
 * Plausible Tunisia-style payroll millimes for mock / review screens.
 * Not a legal engine — phase 2 will replace this with real rules.
 */

import type {
  HrContractType,
  HrPayrollEmployeeProfile,
  HrPayslipLine,
  HrPayslipLineStatus,
  HrTaskEarning,
} from '@/lib/hr-types'

const CNSS_EMPLOYEE_BPS = 918 // 9.18%
const CNSS_EMPLOYER_BPS = 1657 // 16.57%
const ACCIDENT_BPS = 50 // 0.50%
const TFP_BPS = 100 // 1%
const FOPROLOS_BPS = 100 // 1%
const CSS_BPS = 100 // 1%

function bps(amount: number, rateBps: number) {
  return Math.round((amount * rateBps) / 10_000)
}

/** Simplified IRPP on monthly taxable millimes (illustrative brackets). */
export function mockIrppMillimes(taxableMillimes: number): number {
  const tnd = taxableMillimes / 1000
  const annual = tnd * 12
  let tax = 0
  const bands: Array<[number, number]> = [
    [5_000, 0],
    [10_000, 0.15],
    [20_000, 0.25],
    [30_000, 0.3],
    [50_000, 0.33],
    [Infinity, 0.35],
  ]
  let prev = 0
  for (const [cap, rate] of bands) {
    const slice = Math.min(annual, cap) - prev
    if (slice > 0) tax += slice * rate
    if (annual <= cap) break
    prev = cap
  }
  return Math.max(0, Math.round((tax / 12) * 1000))
}

export function sumVariablePrimesForMonth(
  earnings: HrTaskEarning[],
  employeeId: string,
  periodMonth: string,
): number {
  const [y, m] = periodMonth.split('-').map(Number)
  return earnings
    .filter((e) => {
      if (e.employeeId !== employeeId) return false
      if (e.status === 'VOID') return false
      const d = new Date(e.earnedAt)
      return d.getFullYear() === y && d.getMonth() + 1 === m
    })
    .reduce((s, e) => s + e.amountMillimes, 0)
}

export type BuildPayslipArgs = {
  id: string
  runId: string
  employeeId: string
  employeeName: string
  contractType: HrContractType
  jobTitle: string
  startDate: string
  profile: HrPayrollEmployeeProfile
  baseSalaryMillimes: number
  daysWorked: number
  absenceDays: number
  unpaidAbsenceMillimes: number
  overtimeMillimes: number
  variablePrimesMillimes: number
  exceptionalBonusMillimes: number
  advancesMillimes: number
  loanRepayMillimes: number
  status: HrPayslipLineStatus
}

export function buildPayslipLine(args: BuildPayslipArgs): HrPayslipLine {
  const transport = args.profile.transportIndemnityMillimes
  const presence = args.profile.presenceBonusMillimes
  const grossBeforeAbs =
    args.baseSalaryMillimes +
    transport +
    presence +
    args.overtimeMillimes +
    args.variablePrimesMillimes +
    args.exceptionalBonusMillimes
  const gross = Math.max(0, grossBeforeAbs - args.unpaidAbsenceMillimes)
  const cnssBase = Math.max(0, args.baseSalaryMillimes - args.unpaidAbsenceMillimes)
  const cnssEmployee = bps(cnssBase, CNSS_EMPLOYEE_BPS)
  const taxable = Math.max(0, gross - cnssEmployee)
  const irpp = mockIrppMillimes(taxable)
  const css = bps(taxable, CSS_BPS)
  const cnssEmployer = bps(cnssBase, CNSS_EMPLOYER_BPS)
  const accident = bps(cnssBase, ACCIDENT_BPS)
  const tfp = bps(cnssBase, TFP_BPS)
  const foprolos = bps(cnssBase, FOPROLOS_BPS)
  const employerCharges = cnssEmployer + accident + tfp + foprolos
  const net = Math.max(
    0,
    gross - cnssEmployee - irpp - css - args.advancesMillimes - args.loanRepayMillimes,
  )

  return {
    id: args.id,
    runId: args.runId,
    employeeId: args.employeeId,
    employeeName: args.employeeName,
    contractType: args.contractType,
    jobTitle: args.jobTitle,
    profile: args.profile,
    startDate: args.startDate,
    daysWorked: args.daysWorked,
    absenceDays: args.absenceDays,
    baseSalaryMillimes: args.baseSalaryMillimes,
    transportMillimes: transport,
    presenceMillimes: presence,
    overtimeMillimes: args.overtimeMillimes,
    variablePrimesMillimes: args.variablePrimesMillimes,
    exceptionalBonusMillimes: args.exceptionalBonusMillimes,
    unpaidAbsenceMillimes: args.unpaidAbsenceMillimes,
    advancesMillimes: args.advancesMillimes,
    loanRepayMillimes: args.loanRepayMillimes,
    cnssEmployeeMillimes: cnssEmployee,
    irppMillimes: irpp,
    cssMillimes: css,
    cnssEmployerMillimes: cnssEmployer,
    workplaceAccidentMillimes: accident,
    tfpMillimes: tfp,
    foprolosMillimes: foprolos,
    grossMillimes: gross,
    netMillimes: net,
    employerChargesMillimes: employerCharges,
    status: args.status,
  }
}

export function summarizeLines(lines: HrPayslipLine[]) {
  return {
    grossMillimes: lines.reduce((s, l) => s + l.grossMillimes, 0),
    cnssEmployeeMillimes: lines.reduce((s, l) => s + l.cnssEmployeeMillimes, 0),
    irppCssMillimes: lines.reduce((s, l) => s + l.irppMillimes + l.cssMillimes, 0),
    employerChargesMillimes: lines.reduce((s, l) => s + l.employerChargesMillimes, 0),
    netMillimes: lines.reduce((s, l) => s + l.netMillimes, 0),
  }
}
