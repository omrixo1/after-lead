// i18n-ignore-file — in-memory demo seed fixtures, not UI chrome.
import type { HrAdapter } from '@/lib/hr-adapter'
import type {
  CreateHrLeaveRequestInput,
  HrEmployee,
  HrLeaveBalance,
  HrLeaveRequest,
  HrLeaveType,
  HrSettings,
  HrTaskEarning,
  HrTaskPayRule,
  PatchHrSettingsInput,
  UpsertHrEmployeeInput,
  UpsertHrTaskPayRuleInput,
} from '@/lib/hr-types'

const delay = (ms = 100) => new Promise((r) => setTimeout(r, ms))
const id = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`
const yearNow = () => new Date().getFullYear()

export function createHrMockAdapter(): HrAdapter {
  let settings: HrSettings = {
    leaveYearStartMonth: 1,
    defaultAnnualLeaveDays: 18,
    taskPayEnabled: true,
    payrollVisibleToAdmins: false,
  }

  const leaveTypes: HrLeaveType[] = [
    {
      id: 'lt_annual',
      key: 'annual',
      nameFr: 'Congé annuel',
      nameEn: 'Annual leave',
      nameAr: 'إجازة سنوية',
      paid: true,
      requiresApproval: true,
      sortOrder: 1,
      active: true,
    },
    {
      id: 'lt_sick',
      key: 'sick',
      nameFr: 'Maladie',
      nameEn: 'Sick leave',
      nameAr: 'مرض',
      paid: true,
      requiresApproval: true,
      sortOrder: 2,
      active: true,
    },
    {
      id: 'lt_unpaid',
      key: 'unpaid',
      nameFr: 'Sans solde',
      nameEn: 'Unpaid leave',
      nameAr: 'بدون أجر',
      paid: false,
      requiresApproval: true,
      sortOrder: 3,
      active: true,
    },
  ]

  const employees: HrEmployee[] = [
    {
      id: 'emp_sara',
      userId: 'user_sara',
      fullName: 'Sara Ben Ali',
      email: 'sara@vea.test',
      phone: '+21620111111',
      jobTitle: 'Agent confirmation',
      roleLabel: 'Agent',
      contractType: 'CDI',
      startDate: '2024-03-01',
      endDate: null,
      baseSalaryMillimes: 1_200_000,
      currency: 'TND',
      active: true,
      notes: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'emp_karim',
      userId: 'user_karim',
      fullName: 'Karim Trabelsi',
      email: 'karim@vea.test',
      phone: '+21620222222',
      jobTitle: 'Agent confirmation',
      roleLabel: 'Agent',
      contractType: 'CDI',
      startDate: '2024-06-15',
      endDate: null,
      baseSalaryMillimes: 1_100_000,
      currency: 'TND',
      active: true,
      notes: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'emp_amine',
      userId: 'user_amine',
      fullName: 'Amine Gharbi',
      email: 'amine@vea.test',
      phone: '+21620333333',
      jobTitle: 'Livreur',
      roleLabel: 'Livreur',
      contractType: 'CDD',
      startDate: '2025-01-10',
      endDate: '2026-01-09',
      baseSalaryMillimes: 900_000,
      currency: 'TND',
      active: true,
      notes: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'emp_ines',
      userId: null,
      fullName: 'Inès Mansouri',
      email: 'ines@vea.test',
      phone: null,
      jobTitle: 'Préparateur',
      roleLabel: 'Préparateur',
      contractType: 'CDI',
      startDate: '2023-09-01',
      endDate: null,
      baseSalaryMillimes: 950_000,
      currency: 'TND',
      active: false,
      notes: null,
      createdAt: new Date().toISOString(),
    },
  ]

  const balances: HrLeaveBalance[] = employees
    .filter((e) => e.active)
    .map((e) => ({
      id: id('bal'),
      employeeId: e.id,
      leaveTypeId: 'lt_annual',
      year: yearNow(),
      entitledDays: settings.defaultAnnualLeaveDays,
      usedDays: e.id === 'emp_sara' ? 4 : e.id === 'emp_karim' ? 2 : 0,
      remainingDays: 0,
      leaveTypeKey: 'annual',
      employeeName: e.fullName,
    }))
    .map((b) => ({ ...b, remainingDays: Math.round((b.entitledDays - b.usedDays) * 100) / 100 }))

  const requests: HrLeaveRequest[] = [
    {
      id: 'lr_1',
      employeeId: 'emp_sara',
      employeeName: 'Sara Ben Ali',
      leaveTypeId: 'lt_annual',
      leaveTypeKey: 'annual',
      startDate: '2026-12-20',
      endDate: '2026-12-24',
      days: 3,
      status: 'PENDING',
      reason: 'Vacances de fin d’année',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'lr_2',
      employeeId: 'emp_karim',
      employeeName: 'Karim Trabelsi',
      leaveTypeId: 'lt_sick',
      leaveTypeKey: 'sick',
      startDate: '2026-11-10',
      endDate: '2026-11-11',
      days: 2,
      status: 'APPROVED',
      reason: null,
      createdAt: new Date().toISOString(),
    },
  ]

  const rules: HrTaskPayRule[] = [
    {
      id: 'rule_agent_confirm',
      name: 'Confirmation (agents)',
      eventType: 'ORDER_CONFIRMED',
      amountMillimes: 350,
      roleLabel: 'Agent',
      employeeId: null,
      employeeName: null,
      active: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'rule_amine_deliver',
      name: 'Livraison Amine',
      eventType: 'ORDER_DELIVERED',
      amountMillimes: 3500,
      roleLabel: null,
      employeeId: 'emp_amine',
      employeeName: 'Amine Gharbi',
      active: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'rule_pack',
      name: 'Emballage',
      eventType: 'ORDER_PACKED',
      amountMillimes: 250,
      roleLabel: 'Préparateur',
      employeeId: null,
      employeeName: null,
      active: false,
      createdAt: new Date().toISOString(),
    },
  ]

  const earnings: HrTaskEarning[] = []
  const day = (d: number) => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), Math.min(d, 28), 11, 0, 0).toISOString()
  }
  for (let i = 1; i <= 14; i++) {
    earnings.push({
      id: id('earn'),
      employeeId: 'emp_karim',
      employeeName: 'Karim Trabelsi',
      ruleId: 'rule_agent_confirm',
      eventType: 'ORDER_CONFIRMED',
      amountMillimes: 350,
      status: i <= 9 ? 'PENDING' : 'PAID',
      orderId: `ord_k_${i}`,
      orderLabel: `#10${120 + i}`,
      earnedAt: day(i),
      payslipId: null,
    })
  }
  for (let i = 1; i <= 6; i++) {
    earnings.push({
      id: id('earn'),
      employeeId: 'emp_amine',
      employeeName: 'Amine Gharbi',
      ruleId: 'rule_amine_deliver',
      eventType: 'ORDER_DELIVERED',
      amountMillimes: 3500,
      status: i <= 4 ? 'PENDING' : 'INCLUDED',
      orderId: `ord_a_${i}`,
      orderLabel: `#20${210 + i}`,
      earnedAt: day(i + 3),
      payslipId: null,
    })
  }

  const empName = (employeeId: string) =>
    employees.find((e) => e.id === employeeId)?.fullName ?? '—'

  return {
    mode: 'mock',

    async getSettings() {
      await delay()
      return { ...settings }
    },

    async patchSettings(input: PatchHrSettingsInput) {
      await delay()
      settings = { ...settings, ...input }
      return { ...settings }
    },

    async listEmployees() {
      await delay()
      return employees.map((e) => ({ ...e }))
    },

    async upsertEmployee(existingId, input: UpsertHrEmployeeInput) {
      await delay()
      if (existingId) {
        const i = employees.findIndex((e) => e.id === existingId)
        if (i < 0) throw new Error('Employee not found')
        const next: HrEmployee = {
          ...employees[i]!,
          fullName: input.fullName.trim(),
          email: input.email?.trim() || null,
          phone: input.phone?.trim() || null,
          jobTitle: input.jobTitle.trim(),
          roleLabel: input.roleLabel?.trim() || null,
          contractType: input.contractType,
          startDate: input.startDate,
          endDate: input.endDate || null,
          baseSalaryMillimes: input.baseSalaryMillimes,
          active: input.active ?? employees[i]!.active,
          notes: input.notes ?? employees[i]!.notes,
        }
        employees[i] = next
        return { ...next }
      }
      const row: HrEmployee = {
        id: id('emp'),
        userId: null,
        fullName: input.fullName.trim(),
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        jobTitle: input.jobTitle.trim(),
        roleLabel: input.roleLabel?.trim() || null,
        contractType: input.contractType,
        startDate: input.startDate,
        endDate: input.endDate || null,
        baseSalaryMillimes: input.baseSalaryMillimes,
        currency: 'TND',
        active: input.active ?? true,
        notes: input.notes ?? null,
        createdAt: new Date().toISOString(),
      }
      employees.push(row)
      balances.push({
        id: id('bal'),
        employeeId: row.id,
        leaveTypeId: 'lt_annual',
        year: yearNow(),
        entitledDays: settings.defaultAnnualLeaveDays,
        usedDays: 0,
        remainingDays: settings.defaultAnnualLeaveDays,
        leaveTypeKey: 'annual',
        employeeName: row.fullName,
      })
      return { ...row }
    },

    async setEmployeeActive(employeeId, active) {
      await delay()
      const row = employees.find((e) => e.id === employeeId)
      if (!row) throw new Error('Employee not found')
      row.active = active
      return { ...row }
    },

    async listLeaveTypes() {
      await delay()
      return leaveTypes.filter((t) => t.active).map((t) => ({ ...t }))
    },

    async listLeaveBalances(year = yearNow()) {
      await delay()
      return balances
        .filter((b) => b.year === year)
        .map((b) => ({
          ...b,
          employeeName: empName(b.employeeId),
          remainingDays: Math.round((b.entitledDays - b.usedDays) * 100) / 100,
        }))
    },

    async listLeaveRequests() {
      await delay()
      return requests.map((r) => ({ ...r, employeeName: empName(r.employeeId) }))
    },

    async createLeaveRequest(input: CreateHrLeaveRequestInput) {
      await delay()
      const lt = leaveTypes.find((t) => t.id === input.leaveTypeId)
      if (!lt) throw new Error('Leave type not found')
      const row: HrLeaveRequest = {
        id: id('lr'),
        employeeId: input.employeeId,
        employeeName: empName(input.employeeId),
        leaveTypeId: input.leaveTypeId,
        leaveTypeKey: lt.key,
        startDate: input.startDate,
        endDate: input.endDate,
        days: input.days,
        status: 'PENDING',
        reason: input.reason ?? null,
        createdAt: new Date().toISOString(),
      }
      requests.unshift(row)
      return { ...row }
    },

    async decideLeaveRequest(requestId, status, _note) {
      await delay()
      const row = requests.find((r) => r.id === requestId)
      if (!row) throw new Error('Request not found')
      if (row.status !== 'PENDING') throw new Error('Already decided')
      row.status = status
      if (status === 'APPROVED') {
        const bal = balances.find(
          (b) =>
            b.employeeId === row.employeeId &&
            b.leaveTypeId === row.leaveTypeId &&
            b.year === yearNow(),
        )
        if (bal) bal.usedDays = Math.round((bal.usedDays + row.days) * 100) / 100
      }
      return { ...row, employeeName: empName(row.employeeId) }
    },

    async listTaskPayRules() {
      await delay()
      return rules.map((r) => ({
        ...r,
        employeeName: r.employeeId ? empName(r.employeeId) : null,
      }))
    },

    async upsertTaskPayRule(existingId, input: UpsertHrTaskPayRuleInput) {
      await delay()
      if (existingId) {
        const i = rules.findIndex((r) => r.id === existingId)
        if (i < 0) throw new Error('Rule not found')
        const next: HrTaskPayRule = {
          ...rules[i]!,
          name: input.name.trim(),
          eventType: input.eventType,
          amountMillimes: input.amountMillimes,
          roleLabel: input.roleLabel?.trim() || null,
          employeeId: input.employeeId || null,
          employeeName: input.employeeId ? empName(input.employeeId) : null,
          active: input.active ?? rules[i]!.active,
        }
        rules[i] = next
        return { ...next }
      }
      const row: HrTaskPayRule = {
        id: id('rule'),
        name: input.name.trim(),
        eventType: input.eventType,
        amountMillimes: input.amountMillimes,
        roleLabel: input.roleLabel?.trim() || null,
        employeeId: input.employeeId || null,
        employeeName: input.employeeId ? empName(input.employeeId) : null,
        active: input.active ?? true,
        createdAt: new Date().toISOString(),
      }
      rules.push(row)
      return { ...row }
    },

    async setTaskPayRuleActive(ruleId, active) {
      await delay()
      const row = rules.find((r) => r.id === ruleId)
      if (!row) throw new Error('Rule not found')
      row.active = active
      return { ...row, employeeName: row.employeeId ? empName(row.employeeId) : null }
    },

    async listTaskEarnings() {
      await delay()
      return earnings
        .map((e) => ({ ...e, employeeName: empName(e.employeeId) }))
        .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt))
    },
  }
}
