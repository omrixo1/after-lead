// i18n-ignore-file — demo payroll fixtures.
import { buildPayslipLine, summarizeLines, sumVariablePrimesForMonth } from '@/lib/hr-payroll-calc'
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
}

function lineId(runId: string, employeeId: string) {
  return `psl_${runId}_${employeeId}`
}

function buildRunLines(
  runId: string,
  periodMonth: string,
  status: HrPayrollRunStatus,
  employees: HrEmployee[],
  earnings: HrTaskEarning[],
  extras: Record<
    string,
    Partial<{
      daysWorked: number
      absenceDays: number
      unpaidAbsenceMillimes: number
      overtimeMillimes: number
      exceptionalBonusMillimes: number
      advancesMillimes: number
      loanRepayMillimes: number
    }>
  >,
): HrPayslipLine[] {
  const active = employees.filter((e) => e.active)
  return active.map((e) => {
    const x = extras[e.id] ?? {}
    const profile = PROFILES[e.id] ?? PROFILES.emp_sara!
    return buildPayslipLine({
      id: lineId(runId, e.id),
      runId,
      employeeId: e.id,
      employeeName: e.fullName,
      contractType: e.contractType,
      jobTitle: e.jobTitle,
      startDate: e.startDate,
      profile,
      baseSalaryMillimes: e.baseSalaryMillimes,
      daysWorked: x.daysWorked ?? 22,
      absenceDays: x.absenceDays ?? 0,
      unpaidAbsenceMillimes: x.unpaidAbsenceMillimes ?? 0,
      overtimeMillimes: x.overtimeMillimes ?? 0,
      variablePrimesMillimes: sumVariablePrimesForMonth(earnings, e.id, periodMonth),
      exceptionalBonusMillimes: x.exceptionalBonusMillimes ?? 0,
      advancesMillimes: x.advancesMillimes ?? 0,
      loanRepayMillimes: x.loanRepayMillimes ?? 0,
      status,
      params: HR_PAYROLL_PARAMS_2026,
      isHeadOfHousehold: e.isHeadOfHousehold,
      childrenCount: e.childrenCount,
      allowances: e.indemnities.map((i) => ({
        amountMillimes: i.amountMillimes,
        cnssSubject: i.cnssSubject,
        taxable: i.taxable,
      })),
    })
  })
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
    employeeCount: lines.length,
    grossTotalMillimes: sum.grossMillimes,
    employerChargesMillimes: sum.employerChargesMillimes,
    netTotalMillimes: sum.netMillimes,
    paidAt,
    paymentMode,
    createdAt,
    updatedAt: createdAt,
  }
}

export function seedMockPayroll(employees: HrEmployee[], earnings: HrTaskEarning[]) {
  const linesByRun = new Map<string, HrPayslipLine[]>()
  const runs: HrPayrollRun[] = []

  const octLines = buildRunLines('run_2026_10', '2026-10', 'PAID', employees, earnings, {
    emp_karim: { daysWorked: 21, absenceDays: 1, loanRepayMillimes: 50_000 },
    emp_amine: { overtimeMillimes: 40_000, advancesMillimes: 100_000 },
    emp_sara: { exceptionalBonusMillimes: 50_000 },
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
  })
  linesByRun.set('run_2026_11', novLines)
  runs.push(
    toRun('run_2026_11', '2026-11', 'VALIDATED', novLines, null, null, '2026-11-27T09:00:00.000Z'),
  )

  const decLines = buildRunLines('run_2026_12', '2026-12', 'DRAFT', employees, earnings, {
    emp_sara: { daysWorked: 10, absenceDays: 0 },
    emp_karim: { daysWorked: 10, loanRepayMillimes: 50_000 },
    emp_amine: { daysWorked: 10 },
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

  return { runs, linesByRun, advances }
}

export function detailFromRun(
  run: HrPayrollRun,
  lines: HrPayslipLine[],
): HrPayrollRunDetail {
  return {
    ...run,
    lines: lines.map((l) => ({ ...l })),
    summary: summarizeLines(lines),
  }
}

export function recomputeRunTotals(run: HrPayrollRun, lines: HrPayslipLine[]): HrPayrollRun {
  const sum = summarizeLines(lines)
  return {
    ...run,
    employeeCount: lines.length,
    grossTotalMillimes: sum.grossMillimes,
    employerChargesMillimes: sum.employerChargesMillimes,
    netTotalMillimes: sum.netMillimes,
    updatedAt: new Date().toISOString(),
  }
}
