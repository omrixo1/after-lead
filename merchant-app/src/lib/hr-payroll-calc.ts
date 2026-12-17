// i18n-ignore-file — engine + persisted payslip linesJson labels (snapshot), not UI chrome.
/**
 * Employee payroll engine (integer millimes).
 *
 * Rounding: every rate is `round(amount * bps / 10_000)` with JavaScript
 * `Math.round` (half away from +∞ for positives). Annual IRPP is rounded
 * per bracket slice, then monthly IRPP = round(annual / 12).
 *
 * Rates always come from the active {@link HrPayrollParameterSet}.
 */

import type { HrPayrollParameterSet } from '@/lib/hr-payroll-params'
import type {
  HrContractType,
  HrPayRegime,
  HrPaymentMode,
  HrPayrollEmployeeProfile,
  HrPayslipJsonLine,
  HrPayslipLine,
  HrPayslipLineStatus,
  HrTaskEarning,
} from '@/lib/hr-types'

export function roundBps(amountMillimes: number, rateBps: number): number {
  return Math.round((amountMillimes * rateBps) / 10_000)
}

export type HrPayItem = {
  amountMillimes: number
  cnssSubject: boolean
  taxable: boolean
}

export type ComputePayslipInput = {
  items: HrPayItem[]
  unpaidAbsenceMillimes: number
  isHeadOfHousehold: boolean
  childrenCount: number
  advancesMillimes: number
  loanRepayMillimes: number
}

export type ComputedPayslip = {
  gross: number
  cnssBase: number
  cnssEmployee: number
  taxableMonthly: number
  annualTaxable: number
  irpp: number
  css: number
  net: number
  advances: number
  netToPay: number
  cnssEmployer: number
  accident: number
  tfp: number
  foprolos: number
  employerCharges: number
  parameterSnapshot: HrPayrollParameterSet
}

function annualIrpp(annualTaxableMillimes: number, params: HrPayrollParameterSet): number {
  const taxable = Math.max(0, annualTaxableMillimes)
  let prev = 0
  let tax = 0
  for (const b of params.irppBrackets) {
    const cap = b.upToAnnualMillimes ?? Number.POSITIVE_INFINITY
    const slice = Math.min(taxable, cap) - prev
    if (slice > 0) tax += roundBps(slice, b.rateBps)
    if (taxable <= cap) break
    prev = cap
  }
  return tax
}

/**
 * Engine order:
 * 1. gross = sum(items) − unpaid absences
 * 2. CNSS base = items flagged cnssSubject (absences reduce that base too)
 * 3. CNSS employee
 * 4. monthly taxable = taxable items − unpaid (if those items were taxable) − CNSS
 * 5. annual taxable = monthly taxable × 12 − professional expenses (% cap) − family deductions
 * 6. IRPP = annual brackets ÷ 12
 * 7. CSS = cssBps of monthly taxable, 0 if annual net (after IRPP) ≤ exemption
 * 8. net = gross − CNSS − IRPP − CSS
 * 9. net to pay = net − advances − loans
 * 10. employer charges from the same CNSS base
 */
export function computePayslip(input: ComputePayslipInput, params: HrPayrollParameterSet): ComputedPayslip {
  const unpaid = Math.max(0, Math.round(input.unpaidAbsenceMillimes))
  const items = input.items.map((i) => ({
    ...i,
    amountMillimes: Math.round(i.amountMillimes),
  }))
  const grossRaw = items.reduce((s, i) => s + i.amountMillimes, 0)
  const gross = Math.max(0, grossRaw - unpaid)

  const cnssRaw = items.filter((i) => i.cnssSubject).reduce((s, i) => s + i.amountMillimes, 0)
  const cnssBase = Math.max(0, cnssRaw - unpaid)
  const cnssEmployee = roundBps(cnssBase, params.cnssEmployeeBps)

  const taxableRaw = items.filter((i) => i.taxable).reduce((s, i) => s + i.amountMillimes, 0)
  const taxableAfterAbsence = Math.max(0, taxableRaw - unpaid)
  const taxableMonthly = Math.max(0, taxableAfterAbsence - cnssEmployee)

  const annualGrossTaxable = taxableMonthly * 12
  const professional = Math.min(
    roundBps(annualGrossTaxable, params.professionalExpensesBps),
    params.professionalExpensesAnnualCapMillimes,
  )
  const family =
    (input.isHeadOfHousehold ? params.headOfFamilyDeductionAnnualMillimes : 0) +
    Math.min(
      Math.max(0, Math.round(input.childrenCount)),
      Math.max(0, params.maxChildrenDeduction ?? 4),
    ) *
      params.perChildDeductionAnnualMillimes
  const annualTaxable = Math.max(0, annualGrossTaxable - professional - family)
  const irppAnnual = annualIrpp(annualTaxable, params)
  const irpp = Math.round(irppAnnual / 12)

  const netAfterIrpp = Math.max(0, gross - cnssEmployee - irpp)
  const annualNetAfterIrpp = netAfterIrpp * 12
  const css =
    annualNetAfterIrpp <= params.cssExemptAnnualNetMillimes
      ? 0
      : roundBps(taxableMonthly, params.cssBps)

  const net = Math.max(0, gross - cnssEmployee - irpp - css)
  const advances = Math.max(0, Math.round(input.advancesMillimes) + Math.round(input.loanRepayMillimes))
  const netToPay = Math.max(0, net - advances)

  const cnssEmployer = roundBps(cnssBase, params.cnssEmployerBps)
  const accident = roundBps(cnssBase, params.accidentBps)
  const tfp = roundBps(cnssBase, params.tfpBps)
  const foprolos = roundBps(cnssBase, params.foprolosBps)

  return {
    gross,
    cnssBase,
    cnssEmployee,
    taxableMonthly,
    annualTaxable,
    irpp,
    css,
    net,
    advances,
    netToPay,
    cnssEmployer,
    accident,
    tfp,
    foprolos,
    employerCharges: cnssEmployer + accident + tfp + foprolos,
    parameterSnapshot: params,
  }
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
  payRegime: HrPayRegime
  paymentMode: HrPaymentMode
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
  params: HrPayrollParameterSet
  isHeadOfHousehold?: boolean
  childrenCount?: number
  allowances?: Array<{
    amountMillimes: number
    cnssSubject: boolean
    taxable: boolean
    kind?: string
    /** Real indemnity label from the contract (e.g. « Transport », « Présence »). */
    label?: string
  }>
  manualLines?: HrPayslipJsonLine[]
  fiscalId?: string | null
  invoiceRef?: string | null
  feeWithholdingBps?: number | null
  version?: number
  previousVersionId?: string | null
  reopenReason?: string | null
  isRegularisation?: boolean
  excluded?: boolean
  paidAt?: string | null
  paidByName?: string | null
  chequeNumber?: string | null
  lastRecalc?: HrPayslipLine['lastRecalc']
}

function emptyModeTotals(): Record<HrPaymentMode, number> {
  return { TRANSFER: 0, CASH: 0, CHEQUE: 0 }
}

export function buildPayslipLine(args: BuildPayslipArgs): HrPayslipLine {
  const transport = args.profile.transportIndemnityMillimes
  const presence = args.profile.presenceBonusMillimes
  const regime = args.payRegime
  const extra = args.allowances ?? [
    {
      amountMillimes: transport,
      cnssSubject: false,
      taxable: false,
      kind: 'transport',
      label: 'Transport',
    },
    {
      amountMillimes: presence,
      cnssSubject: true,
      taxable: true,
      kind: 'presence',
      label: 'Présence',
    },
  ]
  const manual = args.manualLines ?? []

  // ── Prestataire: honoraires only (no CNSS / IRPP / CSS from the engine) ──
  if (regime === 'PRESTATAIRE') {
    const fee = Math.max(0, Math.round(args.baseSalaryMillimes + args.variablePrimesMillimes + args.exceptionalBonusMillimes))
    const rate =
      args.feeWithholdingBps ?? args.params.feeWithholdingDefaultBps
    const withholding = roundBps(fee, rate)
    const advances = Math.max(0, Math.round(args.advancesMillimes) + Math.round(args.loanRepayMillimes))
    const netToPay = Math.max(0, fee - withholding - advances)
    const linesJson: HrPayslipJsonLine[] = [
      {
        code: 'HON',
        label: 'Paiement d’honoraires',
        base: fee,
        rate: null,
        amount: fee,
        kind: 'GAIN',
        cnssSubject: false,
        taxable: false,
      },
    ]
    if (withholding) {
      linesJson.push({
        code: 'RAS',
        label: 'Retenue à la source',
        base: fee,
        rate,
        amount: -withholding,
        kind: 'RETENUE',
        cnssSubject: false,
        taxable: false,
      })
    }
    for (const m of manual) linesJson.push(m)
    return finish(args, {
      gross: fee,
      cnssEmployee: 0,
      irpp: 0,
      css: 0,
      cnssEmployer: 0,
      accident: 0,
      tfp: 0,
      foprolos: 0,
      employerCharges: 0,
      taxableMonthly: 0,
      net: fee - withholding,
      advances,
      netToPay,
      feeWithholding: withholding,
      linesJson,
      transport: 0,
      presence: 0,
    })
  }

  // ── CIVP / STAGE: stipend from parameter set (pending accountant) ──
  if (regime === 'CIVP' || regime === 'STAGE') {
    const rules = regime === 'CIVP' ? args.params.civpRules : args.params.stageRules
    const stipend = Math.max(0, Math.round(args.baseSalaryMillimes || rules.stipendMillimes))
    const employerCov = roundBps(stipend, rules.employerCoverageBps)
    const advances = Math.max(0, Math.round(args.advancesMillimes) + Math.round(args.loanRepayMillimes))
    const netToPay = Math.max(0, stipend - advances)
    const linesJson: HrPayslipJsonLine[] = [
      {
        code: regime,
        label: regime === 'CIVP' ? 'Allocation CIVP' : 'Gratification de stage',
        base: stipend,
        rate: null,
        amount: stipend,
        kind: 'GAIN',
        cnssSubject: false,
        taxable: false,
      },
    ]
    if (employerCov) {
      linesJson.push({
        code: 'COV',
        label: 'Couverture employeur',
        base: stipend,
        rate: rules.employerCoverageBps,
        amount: employerCov,
        kind: 'PATRONAL',
        cnssSubject: false,
        taxable: false,
      })
    }
    for (const m of manual) linesJson.push(m)
    return finish(args, {
      gross: stipend,
      cnssEmployee: 0,
      irpp: 0,
      css: 0,
      cnssEmployer: 0,
      accident: 0,
      tfp: 0,
      foprolos: 0,
      employerCharges: employerCov,
      taxableMonthly: 0,
      net: stipend,
      advances,
      netToPay,
      feeWithholding: 0,
      linesJson,
      transport: 0,
      presence: 0,
    })
  }

  // ── SALARIE: full engine ──
  const items: HrPayItem[] = [
    { amountMillimes: args.baseSalaryMillimes, cnssSubject: true, taxable: true },
    ...extra.map((a) => ({
      amountMillimes: a.amountMillimes,
      cnssSubject: a.cnssSubject,
      taxable: a.taxable,
    })),
    { amountMillimes: args.overtimeMillimes, cnssSubject: true, taxable: true },
    { amountMillimes: args.variablePrimesMillimes, cnssSubject: true, taxable: true },
    { amountMillimes: args.exceptionalBonusMillimes, cnssSubject: true, taxable: true },
  ]
  for (const m of manual) {
    const signed = m.kind === 'RETENUE' ? -Math.abs(m.amount) : Math.abs(m.amount)
    if (m.kind === 'GAIN' || m.kind === 'RETENUE') {
      items.push({
        amountMillimes: signed,
        cnssSubject: m.cnssSubject,
        taxable: m.taxable,
      })
    }
  }
  const c = computePayslip(
    {
      items,
      unpaidAbsenceMillimes: args.unpaidAbsenceMillimes,
      isHeadOfHousehold: Boolean(args.isHeadOfHousehold),
      childrenCount: args.childrenCount ?? 0,
      advancesMillimes: args.advancesMillimes,
      loanRepayMillimes: args.loanRepayMillimes,
    },
    args.params,
  )

  const linesJson: HrPayslipJsonLine[] = [
    {
      code: 'BASE',
      label: 'Salaire de base',
      base: args.baseSalaryMillimes,
      rate: null,
      amount: args.baseSalaryMillimes,
      kind: 'GAIN',
      cnssSubject: true,
      taxable: true,
    },
  ]
  for (const a of extra) {
    if (!a.amountMillimes) continue
    const label =
      a.label?.trim() ||
      (a.kind === 'transport' ? 'Transport' : a.kind === 'presence' ? 'Présence' : a.kind?.trim() || '—')
    const code = (a.kind ?? label)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 16) || 'ALLW'
    linesJson.push({
      code,
      label,
      base: a.amountMillimes,
      rate: null,
      amount: a.amountMillimes,
      kind: 'GAIN',
      cnssSubject: a.cnssSubject,
      taxable: a.taxable,
    })
  }
  if (args.overtimeMillimes) {
    linesJson.push({
      code: 'HS',
      label: 'Heures supplémentaires',
      base: args.overtimeMillimes,
      rate: null,
      amount: args.overtimeMillimes,
      kind: 'GAIN',
      cnssSubject: true,
      taxable: true,
    })
  }
  if (args.variablePrimesMillimes) {
    linesJson.push({
      code: 'PV',
      label: 'Primes variables',
      base: args.variablePrimesMillimes,
      rate: null,
      amount: args.variablePrimesMillimes,
      kind: 'GAIN',
      cnssSubject: true,
      taxable: true,
    })
  }
  if (args.exceptionalBonusMillimes) {
    linesJson.push({
      code: 'PE',
      label: 'Prime exceptionnelle',
      base: args.exceptionalBonusMillimes,
      rate: null,
      amount: args.exceptionalBonusMillimes,
      kind: 'GAIN',
      cnssSubject: true,
      taxable: true,
    })
  }
  if (args.unpaidAbsenceMillimes) {
    linesJson.push({
      code: 'ABS',
      label: 'Absences non payées',
      base: args.unpaidAbsenceMillimes,
      rate: null,
      amount: -args.unpaidAbsenceMillimes,
      kind: 'RETENUE',
      cnssSubject: true,
      taxable: true,
    })
  }
  for (const m of manual) linesJson.push(m)
  linesJson.push(
    {
      code: 'CNSS_S',
      label: 'CNSS salariale',
      base: c.cnssBase,
      rate: args.params.cnssEmployeeBps,
      amount: -c.cnssEmployee,
      kind: 'RETENUE',
      cnssSubject: false,
      taxable: false,
    },
    {
      code: 'IRPP',
      label: 'IRPP',
      base: c.annualTaxable,
      rate: null,
      amount: -c.irpp,
      kind: 'RETENUE',
      cnssSubject: false,
      taxable: false,
    },
    {
      code: 'CSS',
      label: 'CSS',
      base: c.taxableMonthly,
      rate: args.params.cssBps,
      amount: -c.css,
      kind: 'RETENUE',
      cnssSubject: false,
      taxable: false,
    },
  )
  if (args.advancesMillimes) {
    linesJson.push({
      code: 'AV',
      label: 'Avances',
      base: args.advancesMillimes,
      rate: null,
      amount: -args.advancesMillimes,
      kind: 'RETENUE',
      cnssSubject: false,
      taxable: false,
    })
  }
  if (args.loanRepayMillimes) {
    linesJson.push({
      code: 'PRET',
      label: 'Remboursement prêt',
      base: args.loanRepayMillimes,
      rate: null,
      amount: -args.loanRepayMillimes,
      kind: 'RETENUE',
      cnssSubject: false,
      taxable: false,
    })
  }
  linesJson.push(
    {
      code: 'CNSS_P',
      label: 'CNSS patronale',
      base: c.cnssBase,
      rate: args.params.cnssEmployerBps,
      amount: c.cnssEmployer,
      kind: 'PATRONAL',
      cnssSubject: false,
      taxable: false,
    },
    {
      code: 'AT',
      label: 'Accident du travail',
      base: c.cnssBase,
      rate: args.params.accidentBps,
      amount: c.accident,
      kind: 'PATRONAL',
      cnssSubject: false,
      taxable: false,
    },
    {
      code: 'TFP',
      label: 'TFP',
      base: c.cnssBase,
      rate: args.params.tfpBps,
      amount: c.tfp,
      kind: 'PATRONAL',
      cnssSubject: false,
      taxable: false,
    },
    {
      code: 'FOPROLOS',
      label: 'FOPROLOS',
      base: c.cnssBase,
      rate: args.params.foprolosBps,
      amount: c.foprolos,
      kind: 'PATRONAL',
      cnssSubject: false,
      taxable: false,
    },
  )

  return finish(args, {
    gross: c.gross,
    cnssEmployee: c.cnssEmployee,
    irpp: c.irpp,
    css: c.css,
    cnssEmployer: c.cnssEmployer,
    accident: c.accident,
    tfp: c.tfp,
    foprolos: c.foprolos,
    employerCharges: c.employerCharges,
    taxableMonthly: c.taxableMonthly,
    net: c.net,
    advances: c.advances,
    netToPay: c.netToPay,
    feeWithholding: 0,
    linesJson,
    transport,
    presence,
  })
}

function finish(
  args: BuildPayslipArgs,
  c: {
    gross: number
    cnssEmployee: number
    irpp: number
    css: number
    cnssEmployer: number
    accident: number
    tfp: number
    foprolos: number
    employerCharges: number
    taxableMonthly: number
    net: number
    advances: number
    netToPay: number
    feeWithholding: number
    linesJson: HrPayslipJsonLine[]
    transport: number
    presence: number
  },
): HrPayslipLine {
  return {
    id: args.id,
    runId: args.runId,
    employeeId: args.employeeId,
    employeeName: args.employeeName,
    contractType: args.contractType,
    payRegime: args.payRegime,
    paymentMode: args.paymentMode,
    jobTitle: args.jobTitle,
    profile: args.profile,
    startDate: args.startDate,
    daysWorked: args.daysWorked,
    absenceDays: args.absenceDays,
    baseSalaryMillimes: args.baseSalaryMillimes,
    transportMillimes: c.transport,
    presenceMillimes: c.presence,
    overtimeMillimes: args.overtimeMillimes,
    variablePrimesMillimes: args.variablePrimesMillimes,
    exceptionalBonusMillimes: args.exceptionalBonusMillimes,
    unpaidAbsenceMillimes: args.unpaidAbsenceMillimes,
    advancesMillimes: args.advancesMillimes,
    loanRepayMillimes: args.loanRepayMillimes,
    cnssEmployeeMillimes: c.cnssEmployee,
    irppMillimes: c.irpp,
    cssMillimes: c.css,
    cnssEmployerMillimes: c.cnssEmployer,
    workplaceAccidentMillimes: c.accident,
    tfpMillimes: c.tfp,
    foprolosMillimes: c.foprolos,
    feeWithholdingMillimes: c.feeWithholding,
    fiscalId: args.fiscalId ?? null,
    invoiceRef: args.invoiceRef ?? null,
    grossMillimes: c.gross,
    taxableMillimes: c.taxableMonthly,
    statutoryNetMillimes: c.net,
    netMillimes: args.excluded ? 0 : c.netToPay,
    employerChargesMillimes: c.employerCharges,
    excluded: Boolean(args.excluded),
    version: args.version ?? 1,
    previousVersionId: args.previousVersionId ?? null,
    reopenReason: args.reopenReason ?? null,
    isRegularisation: Boolean(args.isRegularisation),
    paidAt: args.paidAt ?? null,
    paidByName: args.paidByName ?? null,
    chequeNumber: args.chequeNumber ?? null,
    lastRecalc: args.lastRecalc ?? null,
    linesJson: c.linesJson,
    parameterSnapshot: args.params,
    status: args.status,
  }
}

export function summarizeLines(lines: HrPayslipLine[]) {
  const active = lines.filter((l) => !l.excluded)
  const byPaymentMode = emptyModeTotals()
  for (const l of active) byPaymentMode[l.paymentMode] += l.netMillimes
  const salaried = active.filter((l) => l.payRegime !== 'PRESTATAIRE')
  const prest = active.filter((l) => l.payRegime === 'PRESTATAIRE')
  return {
    grossMillimes: active.reduce((s, l) => s + l.grossMillimes, 0),
    cnssEmployeeMillimes: active.reduce((s, l) => s + l.cnssEmployeeMillimes, 0),
    irppCssMillimes: active.reduce((s, l) => s + l.irppMillimes + l.cssMillimes, 0),
    employerChargesMillimes: active.reduce((s, l) => s + l.employerChargesMillimes, 0),
    netMillimes: active.reduce((s, l) => s + l.netMillimes, 0),
    salariedNetMillimes: salaried.reduce((s, l) => s + l.netMillimes, 0),
    prestataireNetMillimes: prest.reduce((s, l) => s + l.netMillimes, 0),
    byPaymentMode,
  }
}

export function defaultPayRegime(contractType: HrContractType): HrPayRegime {
  if (contractType === 'CIVP') return 'CIVP'
  if (contractType === 'INTERNSHIP') return 'STAGE'
  if (contractType === 'FREELANCE') return 'PRESTATAIRE'
  return 'SALARIE'
}
