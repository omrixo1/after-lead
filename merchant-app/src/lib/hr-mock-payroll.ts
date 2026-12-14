// i18n-ignore-file — demo payroll fixtures.
import {
  buildPayslipLine,
  defaultPayRegime,
  summarizeLines,
  sumVariablePrimesForMonth,
} from '@/lib/hr-payroll-calc'
import { HR_PAYROLL_PARAMS_2026 } from '@/lib/hr-payroll-params'
import type {
  HrAdvance,
  HrEmployee,
  HrPayrollEmployeeProfile,
  HrPayrollRun,
  HrPayrollRunDetail,
  HrPayrollRunStatus,
  HrPayslipLine,
  HrTaskEarning,
} from '@/lib/hr-types'

const PROFILES: Record<string, HrPayrollEmployeeProfile> = {
  emp_sara: {
    cinMasked: '••••• 7841',
    cnssMasked: '•••-••-4412',
    category: 'Non-cadre',
    workRegimeHours: 40,
    transportIndemnityMillimes: 50_000,
    presenceBonusMillimes: 30_000,
  },
  emp_karim: {
    cinMasked: '••••• 2209',
    cnssMasked: '•••-••-1188',
    category: 'Non-cadre',
    workRegimeHours: 40,
    transportIndemnityMillimes: 50_000,
    presenceBonusMillimes: 30_000,
  },
  emp_amine: {
    cinMasked: '••••• 5530',
    cnssMasked: '•••-••-9077',
    category: 'Non-cadre',
    workRegimeHours: 48,
    transportIndemnityMillimes: 80_000,
    presenceBonusMillimes: 0,
  },
  emp_ines: {
    cinMasked: '••••• 0192',
    cnssMasked: '•••-••-3301',
    category: 'Non-cadre',
    workRegimeHours: 40,
    transportIndemnityMillimes: 50_000,
    presenceBonusMillimes: 20_000,
  },
  emp_youssef: {
    cinMasked: '••••• 6610',
    cnssMasked: '—',
    category: 'Prestataire',
    workRegimeHours: 40,
    transportIndemnityMillimes: 0,
    presenceBonusMillimes: 0,
  },
  emp_nour: {
    cinMasked: '••••• 4402',
    cnssMasked: '•••-••-SIVP',
    category: 'SIVP',
    workRegimeHours: 40,
    transportIndemnityMillimes: 0,
    presenceBonusMillimes: 0,
  },
}

function lineId(runId: string, employeeId: string) {
  return `psl_${runId}_${employeeId}`
}

export function payslipFromEmployee(
  e: HrEmployee,
  runId: string,
  periodMonth: string,
  status: HrPayrollRunStatus,
  earnings: HrTaskEarning[],
  extras: Partial<{
    daysWorked: number
    absenceDays: number
    unpaidAbsenceMillimes: number
    overtimeMillimes: number
    exceptionalBonusMillimes: number
    advancesMillimes: number
    loanRepayMillimes: number
    variablePrimesMillimes: number
    invoiceRef: string | null
  }> = {},
): HrPayslipLine {
  const profile = PROFILES[e.id] ?? {
    cinMasked: '•••••',
    cnssMasked: '•••',
    category: e.category,
    workRegimeHours: e.workRegimeHours,
    transportIndemnityMillimes: 0,
    presenceBonusMillimes: 0,
  }
  const payRegime = e.payRegime ?? defaultPayRegime(e.contractType)
  return buildPayslipLine({
    id: lineId(runId, e.id),
    runId,
    employeeId: e.id,
    employeeName: e.fullName,
    contractType: e.contractType,
    payRegime,
    paymentMode: e.paymentMode ?? (payRegime === 'PRESTATAIRE' ? 'CASH' : 'TRANSFER'),
    jobTitle: e.jobTitle,
    startDate: e.startDate,
    profile,
    baseSalaryMillimes: e.baseSalaryMillimes,
    daysWorked: extras.daysWorked ?? 22,
    absenceDays: extras.absenceDays ?? 0,
    unpaidAbsenceMillimes: extras.unpaidAbsenceMillimes ?? 0,
    overtimeMillimes: extras.overtimeMillimes ?? 0,
    variablePrimesMillimes:
      extras.variablePrimesMillimes ?? sumVariablePrimesForMonth(earnings, e.id, periodMonth),
    exceptionalBonusMillimes: extras.exceptionalBonusMillimes ?? 0,
    advancesMillimes: extras.advancesMillimes ?? 0,
    loanRepayMillimes: extras.loanRepayMillimes ?? 0,
    status,
    params: HR_PAYROLL_PARAMS_2026,
    isHeadOfHousehold: e.isHeadOfHousehold,
    childrenCount: e.childrenCount,
    allowances: e.indemnities.map((i) => ({
      label: i.label,
      amountMillimes: i.amountMillimes,
      cnssSubject: i.cnssSubject,
      taxable: i.taxable,
    })),
    fiscalId: e.fiscalId,
    invoiceRef: extras.invoiceRef ?? null,
    feeWithholdingBps: e.feeWithholdingBps,
  })
}

function buildRunLines(
  runId: string,
  periodMonth: string,
  status: HrPayrollRunStatus,
  employees: HrEmployee[],
  earnings: HrTaskEarning[],
  extras: Record<string, Parameters<typeof payslipFromEmployee>[5]> = {},
): HrPayslipLine[] {
  const active = employees.filter((e) => e.active)
  return active.map((e) => payslipFromEmployee(e, runId, periodMonth, status, earnings, extras[e.id] ?? {}))
}

function toRun(
  id: string,
  periodMonth: string,
  status: HrPayrollRunStatus,
  lines: HrPayslipLine[],
  paidAt: string | null,
  paymentMode: HrPayrollRun['paymentMode'],
  createdAt: string,
): HrPayrollRun {
  const sum = summarizeLines(lines)
  return {
    id,
    periodMonth,
    status,
    employeeCount: lines.filter((l) => !l.excluded).length,
    grossTotalMillimes: sum.grossMillimes,
    employerChargesMillimes: sum.employerChargesMillimes,
    netTotalMillimes: sum.netMillimes,
    salariedNetMillimes: sum.salariedNetMillimes,
    prestataireNetMillimes: sum.prestataireNetMillimes,
    byPaymentMode: sum.byPaymentMode,
    paidAt,
    paymentMode,
    lockedAt: status === 'VALIDATED' || status === 'PAID' ? createdAt : null,
    lockedByName: status === 'VALIDATED' || status === 'PAID' ? 'Sara Ben Ali' : null,
    createdAt,
    updatedAt: createdAt,
  }
}

export function seedMockPayroll(employees: HrEmployee[], earnings: HrTaskEarning[]) {
  const linesByRun = new Map<string, HrPayslipLine[]>()
  const versionHistory = new Map<string, HrPayslipLine[]>()
  const activityByRun = new Map<string, HrPayrollRunDetail['activityLog']>()
  const runs: HrPayrollRun[] = []

  const octLines = buildRunLines('run_2026_10', '2026-10', 'PAID', employees, earnings, {
    emp_karim: { daysWorked: 21, absenceDays: 1, loanRepayMillimes: 50_000 },
    emp_amine: { overtimeMillimes: 40_000, advancesMillimes: 100_000 },
    emp_sara: { exceptionalBonusMillimes: 50_000 },
    emp_youssef: { variablePrimesMillimes: 420_000, invoiceRef: 'FAC-Y-10' },
  })
  linesByRun.set('run_2026_10', octLines)
  runs.push(
    toRun(
      'run_2026_10',
      '2026-10',
      'PAID',
      octLines,
      '2026-11-05T10:00:00.000Z',
      'TRANSFER',
      '2026-10-28T09:00:00.000Z',
    ),
  )

  const novLines = buildRunLines('run_2026_11', '2026-11', 'VALIDATED', employees, earnings, {
    emp_karim: { daysWorked: 20, absenceDays: 2, unpaidAbsenceMillimes: 50_000, loanRepayMillimes: 50_000 },
    emp_amine: { overtimeMillimes: 20_000 },
    emp_youssef: { variablePrimesMillimes: 380_000, invoiceRef: 'FAC-Y-11' },
  })
  linesByRun.set('run_2026_11', novLines)
  runs.push(
    toRun('run_2026_11', '2026-11', 'VALIDATED', novLines, null, null, '2026-11-27T09:00:00.000Z'),
  )

  const decLines = buildRunLines('run_2026_12', '2026-12', 'DRAFT', employees, earnings, {
    emp_sara: { daysWorked: 10, absenceDays: 0 },
    emp_karim: { daysWorked: 10, loanRepayMillimes: 50_000 },
    emp_amine: { daysWorked: 10 },
    emp_youssef: { variablePrimesMillimes: 350_000, invoiceRef: 'FAC-Y-12' },
    emp_nour: { daysWorked: 10 },
  })
  linesByRun.set('run_2026_12', decLines)
  runs.push(toRun('run_2026_12', '2026-12', 'DRAFT', decLines, null, null, '2026-12-01T09:00:00.000Z'))

  const advances: HrAdvance[] = [
    {
      id: 'adv_amine_1',
      employeeId: 'emp_amine',
      employeeName: 'Amine Gharbi',
      kind: 'ADVANCE',
      status: 'CLOSED',
      principalMillimes: 100_000,
      remainingMillimes: 0,
      monthlyRepayMillimes: 100_000,
      approvedAt: '2026-10-02T12:00:00.000Z',
      note: 'Avance octobre',
      createdAt: '2026-10-01T09:00:00.000Z',
      schedule: [{ month: '2026-10', amountMillimes: 100_000, paid: true }],
    },
    {
      id: 'loan_karim_1',
      employeeId: 'emp_karim',
      employeeName: 'Karim Trabelsi',
      kind: 'LOAN',
      status: 'ACTIVE',
      principalMillimes: 600_000,
      remainingMillimes: 450_000,
      monthlyRepayMillimes: 50_000,
      approvedAt: '2026-09-15T12:00:00.000Z',
      note: 'Prêt matériel',
      createdAt: '2026-09-10T09:00:00.000Z',
      schedule: [
        { month: '2026-10', amountMillimes: 50_000, paid: true },
        { month: '2026-11', amountMillimes: 50_000, paid: true },
        { month: '2026-12', amountMillimes: 50_000, paid: false },
        { month: '2027-01', amountMillimes: 50_000, paid: false },
        { month: '2027-02', amountMillimes: 50_000, paid: false },
        { month: '2027-03', amountMillimes: 50_000, paid: false },
        { month: '2027-04', amountMillimes: 50_000, paid: false },
        { month: '2027-05', amountMillimes: 50_000, paid: false },
        { month: '2027-06', amountMillimes: 50_000, paid: false },
      ],
    },
    {
      id: 'adv_sara_pending',
      employeeId: 'emp_sara',
      employeeName: 'Sara Ben Ali',
      kind: 'ADVANCE',
      status: 'PENDING',
      principalMillimes: 200_000,
      remainingMillimes: 200_000,
      monthlyRepayMillimes: 200_000,
      approvedAt: null,
      note: 'Avance décembre',
      createdAt: '2026-12-08T09:00:00.000Z',
      schedule: [],
    },
  ]

  return { runs, linesByRun, advances, versionHistory, activityByRun }
}

export function detailFromRun(
  run: HrPayrollRun,
  lines: HrPayslipLine[],
  versionHistory: Map<string, HrPayslipLine[]> = new Map(),
  activity: HrPayrollRunDetail['activityLog'] = [],
): HrPayrollRunDetail {
  const hist: Record<string, HrPayslipLine[]> = {}
  for (const [k, v] of versionHistory) {
    if (v.some((l) => l.runId === run.id) || lines.some((l) => l.id === k)) {
      hist[k] = v.map((l) => ({ ...l }))
    }
  }
  return {
    ...run,
    lines: lines.map((l) => ({ ...l })),
    versionHistory: hist,
    activityLog: activity.map((a) => ({ ...a })),
    summary: summarizeLines(lines),
  }
}

export function recomputeRunTotals(run: HrPayrollRun, lines: HrPayslipLine[]): HrPayrollRun {
  const sum = summarizeLines(lines)
  return {
    ...run,
    employeeCount: lines.filter((l) => !l.excluded).length,
    grossTotalMillimes: sum.grossMillimes,
    employerChargesMillimes: sum.employerChargesMillimes,
    netTotalMillimes: sum.netMillimes,
    salariedNetMillimes: sum.salariedNetMillimes,
    prestataireNetMillimes: sum.prestataireNetMillimes,
    byPaymentMode: sum.byPaymentMode,
    updatedAt: new Date().toISOString(),
  }
}

export { payslipFromEmployee as rebuildPayslipFromEmployee }
