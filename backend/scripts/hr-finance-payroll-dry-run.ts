/**
 * Finance → HR payroll mapping (read-only). Default and only mode: --dry-run.
 *
 * Usage:
 *   cd backend && npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/hr-finance-payroll-dry-run.ts
 *
 * Never writes. Local API may point at prod Supabase: this script only SELECTs.
 * --apply is refused until an explicit product migration is scheduled.
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

function ym(d: Date) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function mapRunStatus(status: string): string {
  const s = status.toUpperCase()
  if (s === 'PAID') return 'PAID'
  if (s === 'VALIDATED' || s === 'APPROVED') return 'VALIDATED'
  if (s === 'REVIEWED' || s === 'VERIFIED') return 'VERIFIED'
  if (s === 'CALCULATED') return 'CALCULATED'
  return 'DRAFT'
}

async function main() {
  if (process.argv.includes('--apply')) {
    console.error('Refusing --apply. This script is dry-run only.')
    process.exit(1)
  }

  const tenantSlug = process.argv.find((a) => a.startsWith('--tenant='))?.slice('--tenant='.length)

  const tenants = tenantSlug
    ? await prisma.tenant.findMany({ where: { slug: tenantSlug }, select: { id: true, slug: true } })
    : await prisma.tenant.findMany({ select: { id: true, slug: true } })

  console.log('=== Finance → HR payroll dry-run (no writes) ===')
  console.log('Tenants:', tenants.length, tenantSlug ? `(filter ${tenantSlug})` : '(all)')

  let emp = 0
  let runs = 0
  let lines = 0
  let advances = 0

  for (const t of tenants) {
    const employees = await prisma.financeEmployee.findMany({
      where: { tenantId: t.id, deletedAt: null },
      select: {
        id: true,
        fullName: true,
        monthlySalaryMillimes: true,
        startDate: true,
        active: true,
        userId: true,
      },
    })
    const payrollRuns = await prisma.financePayrollRun.findMany({
      where: { tenantId: t.id, deletedAt: null },
      select: { id: true, periodMonth: true, status: true, paidAt: true },
      orderBy: { periodMonth: 'asc' },
    })
    const payrollLines = await prisma.financePayrollLine.findMany({
      where: { payrollRun: { tenantId: t.id, deletedAt: null } },
      select: {
        id: true,
        payrollRunId: true,
        employeeId: true,
        baseMillimes: true,
        commissionsMillimes: true,
        bonusMillimes: true,
        advancesMillimes: true,
        netMillimes: true,
      },
    })
    const salaryAdvances = await prisma.financeSalaryAdvance.findMany({
      where: { tenantId: t.id, deletedAt: null },
      select: {
        id: true,
        employeeId: true,
        amountMillimes: true,
        date: true,
        repaidInRunId: true,
      },
    })

    emp += employees.length
    runs += payrollRuns.length
    lines += payrollLines.length
    advances += salaryAdvances.length

    if (!employees.length && !payrollRuns.length) continue

    console.log(`\n— ${t.slug} (${t.id})`)
    console.log(`  FinanceEmployee → HrEmployee + current HrEmploymentContract: ${employees.length}`)
    for (const e of employees.slice(0, 5)) {
      console.log(
        `    ${e.fullName}: salary ${e.monthlySalaryMillimes} millimes, start ${e.startDate.toISOString().slice(0, 10)}, active=${e.active}`,
      )
    }
    if (employees.length > 5) console.log(`    … ${employees.length - 5} more`)

    console.log(`  FinancePayrollRun → HrPayrollRun: ${payrollRuns.length}`)
    for (const r of payrollRuns.slice(0, 8)) {
      console.log(
        `    ${ym(r.periodMonth)} status ${r.status} → ${mapRunStatus(r.status)} paidAt=${r.paidAt ? 'yes' : 'no'}`,
      )
    }

    console.log(`  FinancePayrollLine → HrPayslip (gross≈base+commissions+bonus; advances; net→netToPay): ${payrollLines.length}`)
    console.log(`  FinanceSalaryAdvance → HrAdvance (kind=ADVANCE): ${salaryAdvances.length}`)
  }

  console.log('\n=== Totals ===')
  console.log('Employees:', emp)
  console.log('Runs:', runs)
  console.log('Lines:', lines)
  console.log('Advances:', advances)
  console.log('Mapping is printed only. No INSERT/UPDATE was issued.')
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
